import nodemailer, { type Transporter } from 'nodemailer';
import type { Config } from '../config/env.js';
import { first, rows, type Db, type Executor } from '../db/client.js';
import { uuidv7 } from '../lib/crypto.js';
import type { Logger } from '../lib/logger.js';
import { addMinutes, nowIso } from '../lib/time.js';
import type { Brand } from '../emails/layout.js';
import { renderEmail, type EmailTemplates, type TemplateName } from '../emails/templates.js';

/**
 * Cola de correo persistente sobre `email_log`.
 * - `queue()` registra el correo y lo intenta enviar enseguida en segundo plano: un fallo SMTP nunca
 *   rompe la operación que lo originó (registro, compra…).
 * - `processDue()` (job periódico) reintenta con backoff: 1, 5, 15, 60 min. Tras MAX_ATTEMPTS queda en `failed`.
 * - Cada envío "reclama" la fila moviendo `next_attempt_at` (lease), así nunca se envía dos veces en paralelo.
 * - El payload se borra al enviarse: puede contener enlaces sensibles (restablecer contraseña, descargas).
 */
const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 15, 60];
const LEASE_MINUTES = 5;

interface QueueOptions {
  replyTo?: string;
  orderId?: string;
}

interface StoredPayload {
  data: unknown;
  replyTo?: string;
}

export interface Mailer {
  queue<K extends TemplateName>(template: K, to: string, data: EmailTemplates[K], opts?: QueueOptions): Promise<string>;
  /**
   * Solo registra el correo usando `executor` (p. ej. la transacción que confirma un pago), sin enviarlo: si la
   * transacción se revierte, el correo tampoco existe. Tras el commit, llamar a `send(ids)`; si el proceso cae
   * antes, el job de la cola lo envía igualmente.
   */
  enqueue<K extends TemplateName>(executor: Executor, template: K, to: string, data: EmailTemplates[K], opts?: QueueOptions): Promise<string>;
  send(ids: string[]): void;
  processDue(): Promise<number>;
  retry(id: string): Promise<boolean>;
  /** Espera a que terminen los envíos en curso (cierre ordenado y pruebas). */
  idle(): Promise<void>;
  verify(): Promise<void>;
}

export function createSmtpTransport(cfg: Config['mail']): Transporter {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    pool: true,
    maxConnections: 3,
  });
}

export function createMailer(deps: {
  db: Db;
  transport: Transporter;
  from: string;
  logger: Logger;
  getBrand: () => Promise<Brand>;
}): Mailer {
  const { db, transport, logger } = deps;
  const inFlight = new Set<Promise<unknown>>();

  const track = (p: Promise<unknown>) => {
    inFlight.add(p);
    void p.finally(() => inFlight.delete(p));
  };

  async function claim(id: string): Promise<boolean> {
    const now = nowIso();
    const r = await db.execute({
      sql: `UPDATE email_log SET next_attempt_at = ?
            WHERE id = ? AND status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= ?)`,
      args: [addMinutes(LEASE_MINUTES), id, now],
    });
    return r.rowsAffected === 1;
  }

  async function sendOne(id: string): Promise<void> {
    if (!(await claim(id))) return;
    const row = first<{ template: TemplateName; to_email: string; payload: string | null; attempts: number }>(
      await db.execute({ sql: 'SELECT template, to_email, payload, attempts FROM email_log WHERE id = ?', args: [id] }),
    );
    if (!row?.payload) return;
    const attempts = row.attempts + 1;
    try {
      const stored = JSON.parse(row.payload) as StoredPayload;
      const brand = await deps.getBrand();
      const email = renderEmail(row.template, brand, stored.data as never);
      await transport.sendMail({
        from: deps.from,
        to: row.to_email,
        replyTo: stored.replyTo,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
      await db.execute({
        sql: `UPDATE email_log SET status = 'sent', attempts = ?, sent_at = ?, payload = NULL,
              last_error = NULL, next_attempt_at = NULL WHERE id = ?`,
        args: [attempts, nowIso(), id],
      });
    } catch (err) {
      const message = (err as Error).message?.slice(0, 500) ?? 'Error desconocido';
      const exhausted = attempts >= MAX_ATTEMPTS;
      await db.execute({
        sql: `UPDATE email_log SET status = ?, attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?`,
        args: [
          exhausted ? 'failed' : 'queued',
          attempts,
          message,
          exhausted ? null : addMinutes(BACKOFF_MINUTES[attempts - 1] ?? 60),
          id,
        ],
      });
      logger.error({ err, emailId: id, template: row.template, attempts }, 'Fallo al enviar correo');
    }
  }

  const mailer: Mailer = {
    async queue(template, to, data, opts = {}) {
      const id = await mailer.enqueue(db, template, to, data, opts);
      mailer.send([id]);
      return id;
    },

    async enqueue(executor, template, to, data, opts = {}) {
      const id = uuidv7();
      const brand = await deps.getBrand();
      const { subject } = renderEmail(template, brand, data);
      const payload: StoredPayload = { data, replyTo: opts.replyTo };
      await executor.execute({
        sql: `INSERT INTO email_log (id, template, to_email, subject, status, payload, order_id)
              VALUES (?, ?, ?, ?, 'queued', ?, ?)`,
        args: [id, template, to, subject, JSON.stringify(payload), opts.orderId ?? null],
      });
      return id;
    },

    send(ids) {
      for (const id of ids) track(sendOne(id).catch((err) => logger.error({ err, emailId: id }, 'Error en la cola de correo')));
    },

    async processDue() {
      const due = rows<{ id: string }>(
        await db.execute({
          sql: `SELECT id FROM email_log WHERE status = 'queued' AND payload IS NOT NULL
                AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT 50`,
          args: [nowIso()],
        }),
      );
      for (const { id } of due) await sendOne(id);
      return due.length;
    },

    async retry(id) {
      const r = await db.execute({
        sql: `UPDATE email_log SET status = 'queued', attempts = 0, next_attempt_at = NULL
              WHERE id = ? AND status = 'failed' AND payload IS NOT NULL`,
        args: [id],
      });
      if (r.rowsAffected !== 1) return false;
      track(sendOne(id));
      return true;
    },

    async idle() {
      while (inFlight.size) await Promise.allSettled([...inFlight]);
    },

    async verify() {
      await transport.verify();
    },
  };
  return mailer;
}
