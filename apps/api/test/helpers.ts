import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import nodemailer from 'nodemailer';
import Stripe from 'stripe';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { AppContext } from '../src/context.js';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrator.js';
import { uuidv7 } from '../src/lib/crypto.js';
import { createLogger } from '../src/lib/logger.js';
import { hashPassword } from '../src/lib/password.js';
import { createAudioProcessor } from '../src/services/audio.js';
import { createMailer } from '../src/services/mailer.js';
import { mapStripeEvent, type CreateSessionInput, type PaymentGateway } from '../src/services/payments.js';
import type { BucketScope, Storage } from '../src/services/storage.js';

export const ORIGIN = 'http://localhost:5173';

export function testEnv(overrides: Record<string, string> = {}) {
  return {
    NODE_ENV: 'test',
    APP_URL: ORIGIN,
    API_URL: 'http://localhost:4000',
    LOG_LEVEL: 'silent',
    RATE_LIMIT: 'off',
    TURSO_DATABASE_URL: 'file::memory:',
    APP_SECRET: 'test-secret-test-secret-test-secret-123',
    S3_ENDPOINT: 'http://s3.test',
    S3_ACCESS_KEY_ID: 'x',
    S3_SECRET_ACCESS_KEY: 'x',
    S3_BUCKET_PUBLIC: 'pub',
    S3_BUCKET_PRIVATE: 'priv',
    PUBLIC_ASSETS_URL: 'http://cdn.test',
    SMTP_HOST: 'localhost',
    MAIL_FROM: 'Beats <no-reply@test.dev>',
    ADMIN_NOTIFICATION_EMAIL: 'admin-inbox@test.dev',
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: 'whsec_testsecret',
    ...overrides,
  };
}

/** Doble del almacenamiento S3 en memoria. `clientPut` simula la subida que haría el navegador con la URL firmada. */
export function createMemoryStorage() {
  const objects = new Map<string, { body: Buffer; contentType: string }>();
  const id = (scope: BucketScope, key: string) => `${scope}:${key}`;
  const storage: Storage & {
    objects: typeof objects;
    clientPut(scope: BucketScope, key: string, body: Buffer, contentType: string): void;
  } = {
    objects,
    clientPut: (scope, key, body, contentType) => void objects.set(id(scope, key), { body, contentType }),
    presignUpload: async ({ scope, key }) => `http://s3.test/${scope}/${key}?signature=upload`,
    presignDownload: async ({ scope, key, filename }) =>
      `http://s3.test/${scope}/${key}?signature=download&filename=${encodeURIComponent(filename ?? '')}`,
    presignView: async ({ scope, key, signingDate }) => `http://s3.test/${scope}/${key}?signature=view&date=${signingDate.toISOString()}`,
    head: async (scope, key) => {
      const o = objects.get(id(scope, key));
      return o ? { size: o.body.length, contentType: o.contentType } : null;
    },
    download: async (scope, key, toPath) => {
      const o = objects.get(id(scope, key));
      if (!o) throw new Error(`No existe ${key}`);
      await writeFile(toPath, o.body);
    },
    upload: async (scope, key, fromPath, contentType) =>
      void objects.set(id(scope, key), { body: await readFile(fromPath), contentType }),
    delete: async (scope, key) => void objects.delete(id(scope, key)),
    publicUrl: (key) => `http://cdn.test/${key}`,
  };
  return storage;
}

/**
 * Doble de la pasarela: no llama a Stripe, pero los webhooks se firman y verifican con la librería real
 * (`generateTestHeaderString` + `constructEvent`) y se traducen con el mismo `mapStripeEvent` de producción.
 */
export function createFakeGateway(webhookSecret: string) {
  const stripe = new Stripe('sk_test_fake');
  const sessions = new Map<string, CreateSessionInput & { status: 'open' | 'expired' | 'complete' }>();
  const refunds: { paymentId: string; reason: string }[] = [];
  const state = { failNextSession: false, failNextRefund: false };
  let n = 0;
  const gateway: PaymentGateway & {
    sessions: typeof sessions;
    refunds: typeof refunds;
    state: typeof state;
    sign(event: object): { body: string; signature: string };
  } = {
    sessions,
    refunds,
    state,
    async createCheckoutSession(input) {
      if (state.failNextSession) {
        state.failNextSession = false;
        throw new Error('Stripe caído');
      }
      const id = `cs_test_${++n}`;
      sessions.set(id, { ...input, status: 'open' });
      return { id, url: `https://checkout.stripe.test/c/pay/${id}` };
    },
    async expireCheckoutSession(id) {
      const s = sessions.get(id);
      if (s?.status === 'open') s.status = 'expired';
    },
    async refund(paymentId, reason) {
      if (state.failNextRefund) {
        state.failNextRefund = false;
        throw new Error('Stripe caído');
      }
      refunds.push({ paymentId, reason });
    },
    parseWebhook(rawBody, signature) {
      return mapStripeEvent(stripe.webhooks.constructEvent(rawBody, signature, webhookSecret));
    },
    sign(event) {
      const body = JSON.stringify(event);
      return { body, signature: stripe.webhooks.generateTestHeaderString({ payload: body, secret: webhookSecret }) };
    },
  };
  return gateway;
}

export interface SentMail {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

/** Transporte SMTP de prueba: captura los mensajes; `failNext` simula caídas del servidor. */
export function createCaptureTransport() {
  const sent: SentMail[] = [];
  const state = { failNext: 0 };
  const transport = nodemailer.createTransport({
    name: 'capture',
    version: '1',
    send(mail: { data: Record<string, unknown> }, cb: (err: Error | null, info?: unknown) => void) {
      if (state.failNext > 0) {
        state.failNext--;
        return cb(new Error('SMTP caído'));
      }
      sent.push(mail.data as unknown as SentMail);
      cb(null, { messageId: uuidv7() });
    },
  } as never);
  return { transport, sent, state };
}

export async function setupTestApp(envOverrides: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'beats-test-'));
  const config = loadConfig(testEnv({ TURSO_DATABASE_URL: `file:${join(dir, 'test.db')}`, ...envOverrides }));
  const db = createDb(config.db);
  await runMigrations(db.client);
  const logger = createLogger('silent');
  const storage = createMemoryStorage();
  const mail = createCaptureTransport();
  const payments = createFakeGateway(config.stripe.webhookSecret);
  const ctx: AppContext = {
    config,
    db,
    logger,
    storage,
    audio: createAudioProcessor(config.ffmpegPath),
    payments,
    mailer: createMailer({
      db,
      transport: mail.transport,
      from: config.mail.from,
      logger,
      getBrand: async () => ({ name: 'Test Beats', appUrl: config.appUrl }),
    }),
  };
  const { app, services } = createApp(ctx);
  return {
    ctx,
    app,
    services,
    storage,
    mail,
    payments,
    db,
    async settle() {
      await ctx.mailer.idle();
      await services.beats.idle();
    },
    async close() {
      await ctx.mailer.idle();
      await services.beats.idle();
      db.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof setupTestApp>>;

/** Cliente con cookies persistentes y las cabeceras que envía el frontend real (CSRF). */
export function client(app: Express) {
  const agent = request.agent(app);
  const h = (r: request.Test) => r.set('X-Requested-With', 'fetch').set('Origin', ORIGIN);
  return {
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) => h(agent.post(url)).send(body),
    put: (url: string, body?: object) => h(agent.put(url)).send(body),
    patch: (url: string, body?: object) => h(agent.patch(url)).send(body),
    delete: (url: string) => h(agent.delete(url)),
  };
}

export async function createUser(t: TestApp, role: 'admin' | 'customer', email = `${role}-${uuidv7()}@test.dev`) {
  const password = 'Una-clave-segura-2026';
  await t.db.execute({
    sql: 'INSERT INTO users (id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)',
    args: [uuidv7(), email, await hashPassword(password), role === 'admin' ? 'Admin Test' : 'Cliente Test', role],
  });
  const c = client(t.app);
  const res = await c.post('/api/v1/auth/login', { email, password });
  if (res.status !== 200) throw new Error(`Login fallido: ${res.status} ${JSON.stringify(res.body)}`);
  return { client: c, email, password };
}

export const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

/** Genera audio real con ffmpeg (tono senoidal) para probar el pipeline de previews. */
export async function synthAudio(format: 'wav' | 'mp3', seconds: number, freq = 220): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'beats-synth-'));
  const out = join(dir, `a.${format}`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${seconds}`, '-ac', '2', out]);
  const buf = await readFile(out);
  await rm(dir, { recursive: true, force: true });
  return buf;
}

/** PNG de prueba (degradado de colores), para portadas que ffmpeg tenga que procesar de verdad. */
export async function synthImage(width = 320, height = 320): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'beats-synth-'));
  const out = join(dir, 'cover.png');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}`, '-frames:v', '1', out]);
  const buf = await readFile(out);
  await rm(dir, { recursive: true, force: true });
  return buf;
}

export const extractToken = (text: string, param = 'token') => {
  const m = text.match(new RegExp(`[?&]${param}=([A-Za-z0-9_\\-%]+)`));
  if (!m?.[1]) throw new Error('Token no encontrado en el correo');
  return decodeURIComponent(m[1]);
};

/** Ancho y alto de un PNG (cabecera IHDR) o un JPEG (marcador SOF). */
export function imageSize(img: Buffer): [number, number] {
  if (img.subarray(1, 4).toString() === 'PNG') return [img.readUInt32BE(16), img.readUInt32BE(20)];
  if (img[0] !== 0xff || img[1] !== 0xd8) throw new Error('Ni PNG ni JPEG');
  for (let i = 2; i < img.length; ) {
    const marker = img[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xc3) return [img.readUInt16BE(i + 7), img.readUInt16BE(i + 5)];
    i += 2 + img.readUInt16BE(i + 2);
  }
  throw new Error('JPEG sin marcador SOF');
}
