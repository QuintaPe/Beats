import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { adminEmailsQuerySchema, adminUsersQuerySchema, idSchema } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { z } from 'zod';
import { first, rows, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { escapeLike, parse } from '../../lib/validation.js';
import { toPublicUser, type UserRow } from '../auth/auth.types.js';

/** Usuarios, registro de correos y resumen del panel. */
export function createAdminMiscRouter(ctx: AppContext) {
  const r = Router();
  const { db, mailer } = ctx;

  // ── Usuarios ──────────────────────────────────────────
  r.get('/users', async (req, res) => {
    const q = parse(adminUsersQuerySchema, req.query);
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.q) {
      where.push("(u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')");
      args.push(`%${escapeLike(q.q)}%`, `%${escapeLike(q.q)}%`);
    }
    if (q.role) {
      where.push('u.role = ?');
      args.push(q.role);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = first<{ n: number }>(await db.execute({ sql: `SELECT COUNT(*) AS n FROM users u ${w}`, args }))!.n;
    const items = rows<UserRow & { deleted_at: string | null; paid_orders: number; total_spent_cents: number }>(
      await db.execute({
        sql: `SELECT u.*,
                (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS paid_orders,
                (SELECT COALESCE(SUM(total_cents), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS total_spent_cents
              FROM users u ${w} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        args: [...args, q.pageSize, (q.page - 1) * q.pageSize],
      }),
    );
    res.json({
      items: items.map((u) => ({
        ...toPublicUser(u),
        disabled: u.disabled_at !== null,
        deleted: u.deleted_at !== null,
        paidOrders: u.paid_orders,
        totalSpentCents: u.total_spent_cents,
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });

  r.get('/users/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const u = first<UserRow>(await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] }));
    if (!u) throw notFound('Usuario');
    const orders = rows<{ id: string; order_number: string; status: string; total_cents: number; currency: string; created_at: string }>(
      await db.execute({
        sql: `SELECT id, order_number, status, total_cents, currency, created_at FROM orders
              WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
        args: [id],
      }),
    );
    res.json({
      user: { ...toPublicUser(u), disabled: u.disabled_at !== null },
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        status: o.status,
        totalCents: o.total_cents,
        currency: o.currency,
        createdAt: o.created_at,
      })),
    });
  });

  /**
   * Cuenta sobre la que se puede actuar: existe, no está eliminada, no es la propia ni de otro administrador (un
   * administrador no puede quedarse sin acceso por error ni dejar el panel sin administradores).
   */
  async function actionableUser(exec: Executor, id: string, actorId: string | undefined) {
    const u = first<UserRow & { deleted_at: string | null }>(await exec.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] }));
    if (!u || u.deleted_at) throw notFound('Usuario');
    if (u.id === actorId) throw conflict('OWN_ACCOUNT', 'No puedes desactivar ni eliminar tu propia cuenta.');
    if (u.role === 'admin') throw conflict('ADMIN_ACCOUNT', 'Las cuentas de administrador no se pueden desactivar ni eliminar desde el panel.');
    return u;
  }

  /** Desactivar (sin acceso: se cierran sus sesiones) o reactivar una cuenta. Sus compras no cambian. */
  r.patch('/users/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { disabled } = parse(z.object({ disabled: z.boolean() }).strict(), req.body);
    await db.tx(async (tx) => {
      await actionableUser(tx, id, req.user?.id);
      await tx.execute({
        sql: `UPDATE users SET disabled_at = ${disabled ? "COALESCE(disabled_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))" : 'NULL'},
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        args: [id],
      });
      if (disabled) await tx.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [id] });
      await audit(tx, { actorId: req.user?.id, action: disabled ? 'user.disable' : 'user.enable', entity: 'users', entityId: id });
    });
    res.json({ disabled });
  });

  /**
   * Eliminar una cuenta (D-60). Sin pedidos: se borra. Con pedidos: se anonimiza; pedidos y licencias se conservan
   * (registro de venta y prueba de la licencia, con el nombre y el correo de la compra) y la cuenta se queda sin datos
   * personales ni acceso. Con un pago en curso se rechaza: el webhook aún tiene que cerrar ese pedido.
   */
  r.delete('/users/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const passwordHash = await hashPassword(randomBytes(32).toString('hex')); // nadie la conoce: sin acceso
    const result = await db.tx(async (tx) => {
      const u = await actionableUser(tx, id, req.user?.id);
      const orders = first<{ total: number; pending: number }>(
        await tx.execute({
          sql: "SELECT COUNT(*) AS total, COALESCE(SUM(status = 'pending'), 0) AS pending FROM orders WHERE user_id = ?",
          args: [id],
        }),
      )!;
      if (orders.pending > 0) {
        throw conflict('PAYMENT_IN_PROGRESS', 'Este usuario tiene un pago en curso. Espera a que se complete o caduque y vuelve a intentarlo.');
      }
      // Correos sin pedido (bienvenida, verificación, contraseña): llevan sus datos y no son registro de venta.
      await tx.execute({ sql: 'DELETE FROM email_log WHERE to_email = ? AND order_id IS NULL', args: [u.email] });
      await tx.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [id] });
      await tx.execute({ sql: 'DELETE FROM auth_tokens WHERE user_id = ?', args: [id] });

      if (orders.total === 0) {
        await tx.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [id] });
        await audit(tx, { actorId: req.user?.id, action: 'user.delete', entity: 'users', entityId: id });
        return 'deleted' as const;
      }
      await tx.execute({ sql: 'UPDATE downloads SET user_agent = NULL WHERE user_id = ?', args: [id] });
      await tx.execute({
        sql: `UPDATE users SET email = ?, name = 'Usuario eliminado', password_hash = ?, email_verified_at = NULL,
                disabled_at = COALESCE(disabled_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
              WHERE id = ?`,
        args: [`eliminado-${id}@eliminado.invalid`, passwordHash, id],
      });
      await audit(tx, { actorId: req.user?.id, action: 'user.anonymize', entity: 'users', entityId: id, data: { orders: orders.total } });
      return 'anonymized' as const;
    });
    res.json({ result });
  });

  // ── Correos ───────────────────────────────────────────
  r.get('/emails', async (req, res) => {
    const q = parse(adminEmailsQuerySchema, req.query);
    const where = q.status ? 'WHERE status = ?' : '';
    const args = q.status ? [q.status] : [];
    const total = first<{ n: number }>(await db.execute({ sql: `SELECT COUNT(*) AS n FROM email_log ${where}`, args }))!.n;
    const items = rows<{
      id: string; template: string; to_email: string; subject: string; status: string; attempts: number;
      last_error: string | null; created_at: string; sent_at: string | null; payload: string | null;
    }>(
      await db.execute({
        sql: `SELECT id, template, to_email, subject, status, attempts, last_error, created_at, sent_at,
                     CASE WHEN payload IS NULL THEN NULL ELSE 1 END AS payload
              FROM email_log ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        args: [...args, q.pageSize, (q.page - 1) * q.pageSize],
      }),
    );
    res.json({
      items: items.map((e) => ({
        id: e.id,
        template: e.template,
        to: e.to_email,
        subject: e.subject,
        status: e.status,
        attempts: e.attempts,
        lastError: e.last_error,
        createdAt: e.created_at,
        sentAt: e.sent_at,
        retryable: e.status === 'failed' && e.payload !== null,
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });

  r.post('/emails/:id/retry', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    if (!(await mailer.retry(id))) throw unprocessable('NOT_RETRYABLE', 'Solo se pueden reintentar correos fallidos');
    res.status(202).json({ message: 'Reenvío en curso' });
  });

  // ── Resumen ───────────────────────────────────────────
  r.get('/stats', async (_req, res) => {
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [beats, sales, messages, users, plays, top, products, byKind, topProducts] = await Promise.all([
      db.execute(`SELECT status, COUNT(*) AS n FROM beats GROUP BY status`),
      db.execute({
        sql: `SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS revenue FROM orders
              WHERE status = 'paid' AND paid_at >= ?`,
        args: [since30],
      }),
      db.execute(`SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'unread'`),
      db.execute({ sql: `SELECT COUNT(*) AS total, SUM(created_at >= ?) AS recent FROM users WHERE role = 'customer'`, args: [since30] }),
      db.execute({ sql: `SELECT day, SUM(plays) AS plays FROM beat_play_stats WHERE day >= ? GROUP BY day ORDER BY day`, args: [since30.slice(0, 10)] }),
      db.execute({
        sql: `SELECT b.id, b.title, SUM(s.plays) AS plays FROM beat_play_stats s JOIN beats b ON b.id = s.beat_id
              WHERE s.day >= ? GROUP BY b.id ORDER BY plays DESC LIMIT 5`,
        args: [since30.slice(0, 10)],
      }),
      db.execute(`SELECT status, COUNT(*) AS n FROM products GROUP BY status`),
      // Ventas de 30 días por tipo de línea (licencias de beats y productos, ADR-0014).
      db.execute({
        sql: `SELECT oi.kind, COUNT(*) AS items, SUM(oi.unit_price_cents) AS revenue FROM order_items oi
              JOIN orders o ON o.id = oi.order_id WHERE o.status = 'paid' AND o.paid_at >= ? GROUP BY oi.kind`,
        args: [since30],
      }),
      db.execute({
        sql: `SELECT oi.product_id AS id, oi.title, COUNT(*) AS sales FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.kind = 'product' AND o.status = 'paid' AND o.paid_at >= ?
              GROUP BY oi.product_id ORDER BY sales DESC, oi.title LIMIT 5`,
        args: [since30],
      }),
    ]);
    const kinds = Object.fromEntries(rows<{ kind: string; items: number; revenue: number }>(byKind).map((k) => [k.kind, k]));
    const kindStats = (k: string) => ({ items: kinds[k]?.items ?? 0, revenueCents: kinds[k]?.revenue ?? 0 });
    const s = first<{ orders: number; revenue: number }>(sales)!;
    const u = first<{ total: number; recent: number | null }>(users)!;
    res.json({
      beatsByStatus: Object.fromEntries(rows<{ status: string; n: number }>(beats).map((b) => [b.status, b.n])),
      productsByStatus: Object.fromEntries(rows<{ status: string; n: number }>(products).map((b) => [b.status, b.n])),
      last30Days: {
        paidOrders: s.orders,
        revenueCents: s.revenue,
        newCustomers: u.recent ?? 0,
        playsByDay: rows<{ day: string; plays: number }>(plays),
        topBeats: rows<{ id: string; title: string; plays: number }>(top),
        salesByKind: { beat: kindStats('beat'), product: kindStats('product') },
        topProducts: rows<{ id: string; title: string; sales: number }>(topProducts),
      },
      totalCustomers: u.total,
      unreadMessages: first<{ n: number }>(messages)!.n,
      currency: ctx.config.commerce.currency,
    });
  });

  return r;
}
