import type { Transaction } from '@libsql/client';
import type {
  CartItem,
  CheckoutSessionInput,
  CheckoutSessionResult,
  PublicUser,
  Quote,
  QuoteItem,
  QuoteProblem,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { AppError, conflict } from '../../lib/errors.js';
import { uuidv7 } from '../../lib/crypto.js';
import { nowIso } from '../../lib/time.js';
import { parseFileTypes } from '../licenses/licenses.repository.js';
import { orderNumber, releaseReservations } from './checkout.repository.js';

/**
 * Checkout (docs/05 §3, ADR-0006). Reglas:
 * - Precios y disponibilidad salen siempre de la BD; lo que envía el navegador son solo identificadores.
 * - Una exclusiva se reserva con un UPDATE condicional dentro de una transacción de escritura: libSQL serializa las
 *   escrituras, así que dos checkouts simultáneos nunca reservan el mismo beat.
 * - Mientras un beat está reservado no se vende ninguna otra licencia suya (D-08), y una exclusiva no se reserva si
 *   otro pedido pendiente incluye ese beat: así nunca queda una venta a medias en conflicto con la exclusiva.
 * - Cada cliente tiene como mucho un checkout abierto: abrir otro cancela el anterior y libera sus reservas.
 */

const PROBLEM_MESSAGES: Record<QuoteProblem, string> = {
  NOT_FOUND: 'Este beat ya no existe.',
  NOT_PUBLISHED: 'Este beat ya no está a la venta.',
  LICENSE_UNAVAILABLE: 'Esta licencia ya no se ofrece para este beat.',
  SOLD_EXCLUSIVE: 'Este beat se ha vendido en exclusiva.',
  RESERVED: 'Hay una compra de este beat en curso. Inténtalo de nuevo en unos minutos.',
  ALREADY_OWNED: 'Ya tienes esta licencia para este beat.',
};

interface Row {
  beat_id: string;
  slug: string;
  title: string;
  status: string;
  availability: string;
  reserved_order_id: string | null;
  reserved_until: string | null;
  cover_key: string | null;
  license_id: string | null;
  license_name: string | null;
  license_terms: string | null;
  is_exclusive: number | null;
  price_cents: number | null;
  file_types: string | null;
}

/** Línea validada, con los datos que se congelan en `order_items` (snapshot). */
export interface PricedItem extends QuoteItem {
  licenseTerms: string | null;
}

async function loadRow(db: Executor, item: CartItem) {
  return first<Row>(
    await db.execute({
      sql: `SELECT b.id AS beat_id, b.slug, b.title, b.status, b.availability, b.reserved_order_id, b.reserved_until,
                   ma.storage_key AS cover_key,
                   l.id AS license_id, l.name AS license_name, l.terms AS license_terms, l.is_exclusive,
                   bl.price_cents,
                   (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS file_types
            FROM beats b
            LEFT JOIN media_assets ma ON ma.id = b.cover_asset_id
            LEFT JOIN beat_licenses bl ON bl.beat_id = b.id AND bl.license_id = ? AND bl.is_enabled = 1
            LEFT JOIN licenses l ON l.id = bl.license_id AND l.is_active = 1
            WHERE b.id = ?`,
      args: [item.licenseId, item.beatId],
    }),
  );
}

/**
 * Valida cada línea del carrito con los datos actuales. `userId` (opcional) permite detectar licencias ya compradas
 * y no considerar bloqueante una reserva del propio cliente (se cancela al abrir el nuevo checkout).
 */
export async function priceItems(ctx: AppContext, db: Executor, items: CartItem[], userId: string | null): Promise<PricedItem[]> {
  const now = nowIso();
  const out: PricedItem[] = [];
  for (const item of items) {
    const r = await loadRow(db, item);
    let problem: QuoteProblem | null = null;

    if (!r) problem = 'NOT_FOUND';
    else if (r.status !== 'published') problem = 'NOT_PUBLISHED';
    else if (!r.license_id || r.price_cents === null) problem = 'LICENSE_UNAVAILABLE';
    else if (r.availability === 'sold_exclusive') problem = 'SOLD_EXCLUSIVE';
    else if (r.availability === 'reserved' && r.reserved_until && r.reserved_until > now) {
      const owner = r.reserved_order_id
        ? first<{ user_id: string }>(await db.execute({ sql: 'SELECT user_id FROM orders WHERE id = ?', args: [r.reserved_order_id] }))
        : undefined;
      if (!userId || owner?.user_id !== userId) problem = 'RESERVED';
    }

    if (!problem && r && bool(r.is_exclusive)) {
      // Una exclusiva no se puede reservar mientras otro cliente tenga un pago pendiente que incluya el beat.
      const busy = first(
        await db.execute({
          sql: `SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                WHERE oi.beat_id = ? AND o.status = 'pending' AND o.expires_at > ? AND o.user_id != ?`,
          args: [r.beat_id, now, userId ?? ''],
        }),
      );
      if (busy) problem = 'RESERVED';
    }

    if (!problem && r && userId) {
      const owned = first(
        await db.execute({
          sql: `SELECT 1 FROM license_grants WHERE beat_id = ? AND license_id = ? AND user_id = ? AND status = 'active'`,
          args: [r.beat_id, item.licenseId, userId],
        }),
      );
      if (owned) problem = 'ALREADY_OWNED';
    }

    out.push({
      beatId: item.beatId,
      licenseId: item.licenseId,
      beatTitle: r?.title ?? null,
      beatSlug: r?.slug ?? null,
      coverUrl: r?.cover_key ? ctx.storage.publicUrl(r.cover_key) : null,
      licenseName: r?.license_name ?? null,
      licenseTerms: r?.license_terms ?? null,
      isExclusive: bool(r?.is_exclusive),
      fileTypes: parseFileTypes(r?.file_types ?? null),
      priceCents: r?.price_cents ?? null,
      problem,
      problemMessage: problem ? PROBLEM_MESSAGES[problem] : null,
    });
  }
  return out;
}

export function toQuote(ctx: AppContext, items: PricedItem[]): Quote {
  return {
    items: items.map(({ licenseTerms: _t, ...rest }) => rest),
    totalCents: items.reduce((n, i) => n + (i.priceCents ?? 0), 0),
    currency: ctx.config.commerce.currency,
    purchasable: items.every((i) => !i.problem),
  };
}

export function createCheckoutService(ctx: AppContext) {
  const { db, config, logger, payments } = ctx;

  /** Cancela los pedidos pendientes del cliente (salvo `keep`) y libera sus reservas. Devuelve sus sesiones de pago. */
  async function cancelPendingOf(tx: Transaction, userId: string, keep?: string) {
    const pending = rows<{ id: string; session_id: string | null }>(
      await tx.execute({
        sql: `SELECT o.id, p.provider_session_id AS session_id FROM orders o
              LEFT JOIN payments p ON p.order_id = o.id AND p.status = 'created'
              WHERE o.user_id = ? AND o.status = 'pending' AND o.id != ?`,
        args: [userId, keep ?? ''],
      }),
    );
    for (const o of pending) {
      await releaseReservations(tx, o.id);
      await tx.execute({ sql: "UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?", args: [nowIso(), o.id] });
    }
    return pending.map((o) => o.session_id).filter((s): s is string => !!s);
  }

  /** Caduca sesiones de Stripe de pedidos cancelados. Si falla no pasa nada: el webhook revalida antes de vender. */
  function expireSessions(sessionIds: string[]) {
    for (const id of sessionIds) {
      payments.expireCheckoutSession(id).catch((err) => logger.warn({ err, sessionId: id }, 'No se pudo caducar la sesión de pago'));
    }
  }

  /** El cliente vuelve de Stripe sin pagar: se cancela el pedido y se liberan las reservas al momento. */
  async function cancel(userId: string, orderId: string) {
    const sessions = await db.tx(async (tx) => {
      const o = first<{ status: string; session_id: string | null }>(
        await tx.execute({
          sql: `SELECT o.status, p.provider_session_id AS session_id FROM orders o
                LEFT JOIN payments p ON p.order_id = o.id WHERE o.id = ? AND o.user_id = ?`,
          args: [orderId, userId],
        }),
      );
      if (!o || o.status !== 'pending') return [];
      await releaseReservations(tx, orderId);
      await tx.execute({ sql: "UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?", args: [nowIso(), orderId] });
      return o.session_id ? [o.session_id] : [];
    });
    expireSessions(sessions);
  }

  return {
    async quote(items: CartItem[], userId: string | null): Promise<Quote> {
      return toQuote(ctx, await priceItems(ctx, db, items, userId));
    },

    async createSession(user: PublicUser, input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
      // 1. Idempotencia: repetir la petición (doble clic, reintento de red) devuelve la misma sesión de pago.
      const existing = first<{ id: string; user_id: string; status: string; checkout_url: string | null }>(
        await db.execute({
          sql: `SELECT o.id, o.user_id, o.status, p.checkout_url FROM orders o
                LEFT JOIN payments p ON p.order_id = o.id WHERE o.idempotency_key = ?`,
          args: [input.idempotencyKey],
        }),
      );
      if (existing) {
        if (existing.user_id === user.id && existing.status === 'pending' && existing.checkout_url) {
          return { orderId: existing.id, url: existing.checkout_url };
        }
        throw conflict('IDEMPOTENCY_CONFLICT', 'Este intento de pago ya no es válido. Vuelve a pulsar «Pagar».');
      }

      const orderId = uuidv7();
      const number = orderNumber();
      // La sesión de Stripe debe durar al menos 30 min desde su creación: 1 min de margen sobre la reserva.
      const expiresAt = new Date(Date.now() + (config.commerce.reservationMinutes + 1) * 60_000);

      const { priced, cancelledSessions } = await db.tx(async (tx) => {
        const cancelledSessions = await cancelPendingOf(tx, user.id);
        const priced = await priceItems(ctx, tx, input.items, user.id);
        if (priced.some((i) => i.problem)) {
          throw new AppError(409, 'CART_CHANGED', 'Algunos productos del carrito ya no se pueden comprar.', toQuote(ctx, priced));
        }
        const total = priced.reduce((n, i) => n + i.priceCents!, 0);

        await tx.execute({
          sql: `INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency,
                                    subtotal_cents, tax_cents, total_cents, idempotency_key, expires_at)
                VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 0, ?, ?, ?)`,
          args: [orderId, number, user.id, user.email, user.name, config.commerce.currency, total, total, input.idempotencyKey, expiresAt.toISOString()],
        });
        for (const i of priced) {
          await tx.execute({
            sql: `INSERT INTO order_items (id, order_id, beat_id, license_id, beat_title, license_name, license_terms,
                                           file_types, is_exclusive, unit_price_cents)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [uuidv7(), orderId, i.beatId, i.licenseId, i.beatTitle!, i.licenseName!, i.licenseTerms!, i.fileTypes.join(','), i.isExclusive ? 1 : 0, i.priceCents!],
          });
        }

        // Reserva atómica de cada exclusiva (ADR-0006). Si no afecta a una fila, otro checkout ganó: rollback.
        const now = nowIso();
        for (const i of priced.filter((x) => x.isExclusive)) {
          const r = await tx.execute({
            sql: `UPDATE beats SET availability = 'reserved', reserved_order_id = ?, reserved_until = ?, updated_at = ?
                  WHERE id = ? AND status = 'published'
                    AND (availability = 'available' OR (availability = 'reserved' AND reserved_until <= ?))
                    AND NOT EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                                    WHERE oi.beat_id = beats.id AND o.status = 'pending' AND o.expires_at > ? AND o.id != ?)`,
            args: [orderId, expiresAt.toISOString(), now, i.beatId, now, now, orderId],
          });
          if (r.rowsAffected !== 1) {
            throw conflict('EXCLUSIVE_UNAVAILABLE', `La exclusiva de «${i.beatTitle}» acaba de reservarla otra persona.`);
          }
        }
        return { priced, cancelledSessions };
      });
      expireSessions(cancelledSessions);

      // 2. Sesión de pago, fuera de la transacción (llamada de red). Si falla, se deshace el pedido.
      try {
        const session = await payments.createCheckoutSession({
          orderId,
          orderNumber: number,
          customerEmail: user.email,
          currency: config.commerce.currency,
          lines: priced.map((i) => ({
            name: `${i.beatTitle} — ${i.licenseName}`,
            description: `Licencia ${i.isExclusive ? 'exclusiva' : 'no exclusiva'} · ${i.fileTypes.map((t) => t.toUpperCase()).join(' + ')}`,
            amountCents: i.priceCents!,
          })),
          expiresAt,
          successUrl: `${config.appUrl}/compra/completada?pedido=${orderId}`,
          cancelUrl: `${config.appUrl}/carrito?cancelado=${orderId}`,
          idempotencyKey: `checkout-${orderId}`,
        });
        await db.execute({
          sql: `INSERT INTO payments (id, order_id, provider, provider_session_id, status, amount_cents, currency, checkout_url)
                VALUES (?, ?, 'stripe', ?, 'created', ?, ?, ?)`,
          args: [uuidv7(), orderId, session.id, priced.reduce((n, i) => n + i.priceCents!, 0), config.commerce.currency, session.url],
        });
        return { orderId, url: session.url };
      } catch (err) {
        logger.error({ err, orderId }, 'No se pudo crear la sesión de pago');
        await db.tx(async (tx) => {
          await releaseReservations(tx, orderId);
          await tx.execute({ sql: "UPDATE orders SET status = 'failed', updated_at = ? WHERE id = ?", args: [nowIso(), orderId] });
        });
        throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'No se pudo iniciar el pago. Inténtalo de nuevo en unos minutos.');
      }
    },

    cancel,

    /** Uso administrativo: cancela el pedido que reserva un beat. */
    async releaseBeat(beatId: string, actorId: string | undefined) {
      const b = first<{ reserved_order_id: string | null }>(
        await db.execute({ sql: "SELECT reserved_order_id FROM beats WHERE id = ? AND availability = 'reserved'", args: [beatId] }),
      );
      if (!b?.reserved_order_id) throw conflict('NOT_RESERVED', 'Este beat no tiene ninguna reserva.');
      const order = first<{ user_id: string }>(await db.execute({ sql: 'SELECT user_id FROM orders WHERE id = ?', args: [b.reserved_order_id] }));
      await cancel(order!.user_id, b.reserved_order_id);
      // Por si el pedido ya no estaba pendiente (estado incoherente), se libera el beat igualmente.
      await db.tx(async (tx) => {
        await releaseReservations(tx, b.reserved_order_id!);
        await audit(tx, { actorId, action: 'beat.release_reservation', entity: 'beats', entityId: beatId, data: { orderId: b.reserved_order_id } });
      });
    },
  };

}

export type CheckoutService = ReturnType<typeof createCheckoutService>;
