import { randomInt } from 'node:crypto';
import type { Executor } from '../../db/client.js';
import { nowIso } from '../../lib/time.js';

// Sin caracteres ambiguos (0/O, 1/I/L) para que se puedan dictar por teléfono o correo.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const code = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Nº de pedido legible y único en la práctica (31^6 ≈ 887 millones por día); la BD lo garantiza con UNIQUE. */
export const orderNumber = (d = new Date()) => `P${d.toISOString().slice(2, 10).replace(/-/g, '')}-${code(6)}`;

/** Nº de licencia, aparece en el contrato PDF y en los correos. */
export const licenseNumber = (d = new Date()) => `LIC-${d.getUTCFullYear()}-${code(8)}`;

/** Deja disponibles los beats reservados por un pedido (pago cancelado, caducado o fallido). */
export async function releaseReservations(db: Executor, orderId: string) {
  await db.execute({
    sql: `UPDATE beats SET availability = 'available', reserved_order_id = NULL, reserved_until = NULL, updated_at = ?
          WHERE reserved_order_id = ? AND availability = 'reserved'`,
    args: [nowIso(), orderId],
  });
}

/**
 * Job periódico: caduca los pedidos pendientes vencidos y libera sus reservas, más cualquier reserva vencida
 * que hubiera quedado huérfana. Idempotente.
 */
export async function expireStaleOrders(db: { tx: <T>(fn: (tx: Executor) => Promise<T>) => Promise<T> }) {
  return db.tx(async (tx) => {
    const now = nowIso();
    await tx.execute({
      sql: `UPDATE beats SET availability = 'available', reserved_order_id = NULL, reserved_until = NULL, updated_at = ?
            WHERE availability = 'reserved' AND (reserved_until <= ? OR reserved_order_id IN
              (SELECT id FROM orders WHERE status = 'pending' AND expires_at <= ?))`,
      args: [now, now, now],
    });
    const r = await tx.execute({
      sql: "UPDATE orders SET status = 'expired', updated_at = ? WHERE status = 'pending' AND expires_at <= ?",
      args: [now, now],
    });
    return r.rowsAffected;
  });
}
