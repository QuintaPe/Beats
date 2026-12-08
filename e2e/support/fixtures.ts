import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import { createClient } from '@libsql/client';
import Stripe from 'stripe';
import { dbUrl, E2E } from './env.ts';

/** Errores de red esperados en algunos flujos (p. ej. 401 de la sesión sin iniciar, 409 de un carrito cambiado). */
const EXPECTED = /Failed to load resource: the server responded with a status of (401|404|409|422|502)/;

export const test = base.extend<{ consoleErrors: string[] }>({
  // Automático en cada prueba: fallo ante cualquier error de consola (incluidas las violaciones de la CSP).
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => m.type() === 'error' && !EXPECTED.test(m.text()) && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(e.message));
      await use(errors);
      expect(errors, 'errores en la consola del navegador').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const hasPreviewAudio = () => existsSync(join(E2E.dir, 'preview.mp3'));

export const db = () => createClient({ url: dbUrl() });

export async function register(page: Page, next = '') {
  const email = `cliente-${randomUUID().slice(0, 8)}@e2e.test`;
  await page.goto(`/registro${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  await page.getByLabel(/Nombre/).fill('Cliente E2E');
  await page.getByLabel(/Correo/).fill(email);
  await page.getByLabel(/Contraseña/).fill('Cliente-e2e-2026!');
  const terms = page.getByRole('checkbox');
  if (await terms.count()) await terms.first().check();
  await page.getByRole('button', { name: /Crear cuenta/ }).click();
  return email;
}

export async function loginAdmin(page: Page) {
  await page.goto('/entrar');
  await page.getByLabel(/Correo/).fill(E2E.admin.email);
  await page.getByLabel(/Contraseña/).fill(E2E.admin.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/admin$/);
}

/** Envía a la API un evento firmado con el secreto del webhook, como lo haría Stripe. */
async function sendStripeEvent(type: string, object: Record<string, unknown>) {
  const body = JSON.stringify({ id: `evt_e2e_${randomUUID()}`, object: 'event', type, data: { object } });
  const signature = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload: body, secret: E2E.webhookSecret });
  const res = await fetch(`http://localhost:${E2E.apiPort}/api/v1/payments/webhook/stripe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    body,
  });
  expect(res.status).toBe(200);
}

/** Pago completado de un pedido pendiente (checkout.session.completed). Devuelve el payment_intent asignado. */
export async function confirmPayment(orderId: string) {
  const c = db();
  const row = (await c.execute({ sql: "SELECT provider_session_id, amount_cents FROM payments WHERE order_id = ? AND status = 'created'", args: [orderId] })).rows[0];
  c.close();
  if (!row) throw new Error(`El pedido ${orderId} no tiene una sesión de pago abierta`);
  const paymentIntent = `pi_e2e_${randomUUID().slice(0, 12)}`;
  await sendStripeEvent('checkout.session.completed', {
    id: row.provider_session_id, object: 'checkout.session', client_reference_id: orderId, metadata: { orderId },
    payment_intent: paymentIntent, payment_status: 'paid', amount_total: Number(row.amount_cents), currency: 'eur',
  });
  return paymentIntent;
}

/** Reembolso completo confirmado por Stripe (charge.refunded). */
export const confirmRefund = (paymentIntent: string) =>
  sendStripeEvent('charge.refunded', { id: `ch_e2e_${randomUUID().slice(0, 8)}`, object: 'charge', payment_intent: paymentIntent, refunded: true });

/**
 * Sin clave de Stripe no se puede crear una sesión real: se registra el pedido pendiente tal como lo deja
 * POST /checkout/session (pedido, líneas con snapshot y pago `created`) para probar todo lo posterior al pago.
 */
type PendingItem = {
  kind: 'beat' | 'product'; beatId: string | null; licenseId: string | null; productId: string | null; title: string;
  licenseName: string; terms: string; fileTypes: string; isExclusive: number; priceCents: number;
};

/** Pedido pendiente con su sesión de pago, como lo deja el checkout (para pagar por webhook sin clave de Stripe). */
async function insertPendingOrder(c: ReturnType<typeof db>, email: string, item: PendingItem) {
  const user = (await c.execute({ sql: 'SELECT id, name FROM users WHERE email = ?', args: [email] })).rows[0]!;
  const orderId = randomUUID();
  const expires = new Date(Date.now() + 31 * 60_000).toISOString();
  await c.execute({
    sql: `INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency, subtotal_cents, total_cents, idempotency_key, expires_at)
          VALUES (?, ?, ?, ?, ?, 'pending', 'eur', ?, ?, ?, ?)`,
    args: [orderId, `P-E2E-${orderId.slice(0, 6).toUpperCase()}`, String(user.id), email, String(user.name), item.priceCents, item.priceCents, randomUUID(), expires],
  });
  await c.execute({
    sql: `INSERT INTO order_items (id, order_id, kind, beat_id, license_id, product_id, title, license_name, license_terms, file_types, is_exclusive, unit_price_cents)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [randomUUID(), orderId, item.kind, item.beatId, item.licenseId, item.productId, item.title, item.licenseName, item.terms, item.fileTypes, item.isExclusive, item.priceCents],
  });
  await c.execute({
    sql: "INSERT INTO payments (id, order_id, provider, provider_session_id, status, amount_cents, currency) VALUES (?, ?, 'stripe', ?, 'created', ?, 'eur')",
    args: [randomUUID(), orderId, `cs_test_e2e_${orderId.slice(0, 8)}`, item.priceCents],
  });
  return orderId;
}

export async function createPendingOrder(email: string, beatSlug: string, licenseSlug: string) {
  const c = db();
  const one = async (sql: string, args: (string | number)[]) => (await c.execute({ sql, args })).rows[0]!;
  const beat = await one('SELECT id, title FROM beats WHERE slug = ?', [beatSlug]);
  const lic = await one(
    `SELECT l.id, l.name, l.terms, l.is_exclusive, bl.price_cents,
            (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS ft
     FROM licenses l JOIN beat_licenses bl ON bl.license_id = l.id AND bl.beat_id = ? WHERE l.slug = ?`,
    [String(beat.id), licenseSlug],
  );
  const orderId = await insertPendingOrder(c, email, {
    kind: 'beat', beatId: String(beat.id), licenseId: String(lic.id), productId: null, title: String(beat.title),
    licenseName: String(lic.name), terms: String(lic.terms), fileTypes: String(lic.ft), isExclusive: Number(lic.is_exclusive),
    priceCents: Number(lic.price_cents),
  });
  c.close();
  return orderId;
}

export async function createPendingProductOrder(email: string, productSlug: string) {
  const c = db();
  const p = (await c.execute({ sql: 'SELECT id, title, terms, price_cents FROM products WHERE slug = ?', args: [productSlug] })).rows[0]!;
  const orderId = await insertPendingOrder(c, email, {
    kind: 'product', beatId: null, licenseId: null, productId: String(p.id), title: String(p.title), licenseName: 'Drumkit',
    terms: String(p.terms), fileTypes: '', isExclusive: 0, priceCents: Number(p.price_cents),
  });
  c.close();
  return orderId;
}

export async function latestOrderOf(email: string) {
  const c = db();
  const row = (await c.execute({ sql: 'SELECT id, status FROM orders WHERE customer_email = ? ORDER BY created_at DESC LIMIT 1', args: [email] })).rows[0];
  c.close();
  return row ? { id: String(row.id), status: String(row.status) } : null;
}
