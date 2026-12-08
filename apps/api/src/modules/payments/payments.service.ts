import type { Transaction } from '@libsql/client';
import type { AppContext } from '../../context.js';
import { bool, first, rows, type Executor } from '../../db/client.js';
import { uuidv7 } from '../../lib/crypto.js';
import { nowIso } from '../../lib/time.js';
import type { PaymentEvent } from '../../services/payments.js';
import { licenseNumber, releaseReservations } from '../checkout/checkout.repository.js';
import { deliveryLinks } from '../downloads/downloads.js';

/**
 * Procesamiento de eventos de pago (docs/05 §3 y §6). Solo el webhook firmado confirma una venta: la redirección de
 * "pago completado" del navegador no concede nada.
 *
 * Garantías:
 * - Idempotencia: cada evento se registra en `payment_events` (UNIQUE); uno ya procesado se ignora. Además, cada
 *   operación comprueba el estado del pedido, así que procesar dos veces el mismo pago no duplica nada.
 * - Atomicidad: licencias, cambio de disponibilidad, contadores, correos (encolados) y marca de evento procesado se
 *   escriben en una sola transacción. Los correos se envían después del commit.
 * - Revalidación: antes de emitir licencias se comprueba importe, moneda y que la reserva de cada exclusiva siga
 *   siendo de este pedido. Si algo falla, el pedido pasa a `needs_review` y se reembolsa automáticamente.
 */

interface OrderRow {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  status: string;
  currency: string;
  total_cents: number;
}

interface ItemRow {
  id: string;
  kind: 'beat' | 'product';
  beat_id: string | null;
  license_id: string | null;
  product_id: string | null;
  title: string;
  license_terms: string;
  license_name: string;
  is_exclusive: number;
  unit_price_cents: number;
}

type Outcome = { emails: string[]; refund?: { paymentId: string; reason: string } };

/**
 * Encola el correo con los enlaces de descarga (7 días) de todas las compras activas del pedido (licencias de beats
 * y productos, que llevan además sus condiciones de uso). Lo usan la venta confirmada y el "reenviar entrega" del panel.
 */
export async function enqueueLicenseDelivery(
  ctx: AppContext,
  exec: Executor,
  order: Pick<OrderRow, 'id' | 'order_number' | 'customer_name' | 'customer_email'>,
) {
  const grants = rows<{ id: string; license_number: string; title: string; license_name: string; license_terms: string; kind: string }>(
    await exec.execute({
      sql: `SELECT g.id, g.license_number, oi.title, oi.license_name, oi.license_terms, oi.kind FROM license_grants g
            JOIN order_items oi ON oi.id = g.order_item_id
            WHERE oi.order_id = ? AND g.status = 'active' ORDER BY oi.rowid`,
      args: [order.id],
    }),
  );
  return ctx.mailer.enqueue(exec, 'licenseDelivery', order.customer_email, {
    name: order.customer_name,
    orderNumber: order.order_number,
    items: await Promise.all(
      grants.map(async (g) => ({
        title: g.title,
        licenseName: g.license_name,
        licenseNumber: g.license_number,
        files: await deliveryLinks(ctx, exec, g.id),
        terms: g.kind === 'product' && g.license_terms.trim() ? g.license_terms : null,
      })),
    ),
    linksExpireDays: ctx.config.commerce.downloadLinkDays,
    accountUrl: `${ctx.config.appUrl}/cuenta`,
  }, { orderId: order.id });
}

export function createPaymentsService(ctx: AppContext) {
  const { db, config, logger, mailer, payments } = ctx;
  const adminUrl = (orderId: string) => `${config.appUrl}/admin/ventas/${orderId}`;

  const loadOrder = async (tx: Transaction, id: string) =>
    first<OrderRow>(await tx.execute({ sql: 'SELECT * FROM orders WHERE id = ?', args: [id] }));
  const loadItems = async (tx: Transaction, orderId: string) =>
    rows<ItemRow>(await tx.execute({ sql: 'SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid', args: [orderId] }));
  const purchased = (items: ItemRow[]) =>
    items.map((i) => ({ title: i.title, licenseName: i.license_name, priceCents: i.unit_price_cents }));

  /** Por qué este pedido ya no se puede entregar tal cual (o null si todo cuadra). */
  async function fulfilmentProblem(tx: Transaction, order: OrderRow, items: ItemRow[], ev: Extract<PaymentEvent, { sessionId: string }>) {
    if (ev.amountCents !== order.total_cents || (ev.currency ?? '').toLowerCase() !== order.currency) {
      return `El importe cobrado (${ev.amountCents} ${ev.currency}) no coincide con el del pedido (${order.total_cents} ${order.currency}).`;
    }
    const now = nowIso();
    for (const i of items) {
      if (i.kind === 'product') {
        // Un producto no se agota ni se reserva: solo puede fallar por pago duplicado. Si se archivó mientras se
        // pagaba, se entrega igualmente: el cliente lo compró cuando estaba a la venta.
        const owned = first(
          await tx.execute({
            sql: "SELECT 1 FROM license_grants WHERE user_id = ? AND product_id = ? AND status = 'active'",
            args: [order.user_id, i.product_id],
          }),
        );
        if (owned) return `El cliente ya tenía el producto «${i.title}» (pago duplicado).`;
        continue;
      }
      // Pago tardío de un pedido cancelado cuando el cliente ya compró lo mismo en otro pedido.
      const owned = first(
        await tx.execute({
          sql: "SELECT 1 FROM license_grants WHERE user_id = ? AND beat_id = ? AND license_id = ? AND status = 'active'",
          args: [order.user_id, i.beat_id, i.license_id],
        }),
      );
      if (owned) return `El cliente ya tenía la licencia ${i.license_name} de «${i.title}» (pago duplicado).`;
      const b = first<{ availability: string; reserved_order_id: string | null; reserved_until: string | null }>(
        await tx.execute({ sql: 'SELECT availability, reserved_order_id, reserved_until FROM beats WHERE id = ?', args: [i.beat_id] }),
      );
      if (!b || b.availability === 'sold_exclusive') return `«${i.title}» ya se había vendido en exclusiva.`;
      const reservedByOther = b.availability === 'reserved' && b.reserved_order_id !== order.id && (b.reserved_until ?? '') > now;
      if (reservedByOther) return `«${i.title}» estaba reservado por otro pedido.`;
      if (bool(i.is_exclusive) && b.availability !== 'reserved') {
        // La reserva caducó (pago en el último segundo). Se acepta si nadie más tiene un pago pendiente del beat.
        const busy = first(
          await tx.execute({
            sql: `SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
                  WHERE oi.beat_id = ? AND o.status = 'pending' AND o.expires_at > ? AND o.id != ?`,
            args: [i.beat_id, now, order.id],
          }),
        );
        if (busy) return `La reserva de la exclusiva de «${i.title}» había caducado y otro cliente la estaba comprando.`;
      }
    }
    return null;
  }

  async function onCheckoutPaid(tx: Transaction, ev: Extract<PaymentEvent, { sessionId: string }>): Promise<Outcome> {
    const order = ev.orderId ? await loadOrder(tx, ev.orderId) : undefined;
    if (!order) {
      logger.warn({ eventId: ev.id, sessionId: ev.sessionId }, 'Pago de un pedido desconocido');
      return { emails: [] };
    }
    if (order.status === 'paid' || order.status === 'refunded' || order.status === 'needs_review') return { emails: [] };

    const now = nowIso();
    await tx.execute({
      sql: `UPDATE payments SET status = 'succeeded', provider_payment_id = ?, updated_at = ? WHERE provider_session_id = ?`,
      args: [ev.paymentId, now, ev.sessionId],
    });
    const items = await loadItems(tx, order.id);
    const problem = await fulfilmentProblem(tx, order, items, ev);

    if (problem) {
      await releaseReservations(tx, order.id);
      await tx.execute({ sql: "UPDATE orders SET status = 'needs_review', updated_at = ? WHERE id = ?", args: [now, order.id] });
      const email = await mailer.enqueue(tx, 'adminOrderAlert', config.mail.adminEmail, {
        orderNumber: order.order_number,
        kind: 'needs_review',
        detail: `${problem} Se ha solicitado el reembolso automático.`,
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        totalCents: order.total_cents,
        currency: order.currency,
        adminUrl: adminUrl(order.id),
      }, { orderId: order.id });
      logger.warn({ orderId: order.id, problem }, 'Pago recibido que no se puede entregar: reembolso automático');
      return { emails: [email], refund: ev.paymentId ? { paymentId: ev.paymentId, reason: problem } : undefined };
    }

    // Venta confirmada: licencias (también de los productos), exclusividad y contadores, todo o nada.
    await tx.execute({ sql: "UPDATE orders SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ?", args: [now, now, order.id] });
    for (const item of items) {
      await tx.execute({
        sql: `INSERT INTO license_grants (id, license_number, order_item_id, user_id, beat_id, license_id, product_id, is_exclusive)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [uuidv7(), licenseNumber(), item.id, order.user_id, item.beat_id, item.license_id, item.product_id, item.is_exclusive],
      });
      if (item.kind === 'product') {
        await tx.execute({ sql: 'UPDATE products SET sales_count = sales_count + 1 WHERE id = ?', args: [item.product_id] });
        continue;
      }
      if (bool(item.is_exclusive)) {
        await tx.execute({
          sql: `UPDATE beats SET availability = 'sold_exclusive', reserved_order_id = NULL, reserved_until = NULL, updated_at = ?
                WHERE id = ?`,
          args: [now, item.beat_id],
        });
      }
      await tx.execute({ sql: 'UPDATE beats SET sales_count = sales_count + 1 WHERE id = ?', args: [item.beat_id] });
    }
    await releaseReservations(tx, order.id); // por si quedara alguna (no debería)

    const accountUrl = `${config.appUrl}/cuenta`;
    const emails = [
      await mailer.enqueue(tx, 'orderConfirmation', order.customer_email, {
        name: order.customer_name,
        orderNumber: order.order_number,
        items: purchased(items),
        totalCents: order.total_cents,
        currency: order.currency,
        accountUrl,
      }, { orderId: order.id }),
      await enqueueLicenseDelivery(ctx, tx, order),
      await mailer.enqueue(tx, 'adminNewSale', config.mail.adminEmail, {
        orderNumber: order.order_number,
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        items: items.map((i) => ({ ...purchased([i])[0]!, isExclusive: bool(i.is_exclusive) })),
        totalCents: order.total_cents,
        currency: order.currency,
        adminUrl: adminUrl(order.id),
      }, { orderId: order.id }),
    ];
    logger.info({ orderId: order.id, orderNumber: order.order_number }, 'Venta confirmada');
    return { emails };
  }

  /** Sesión caducada o pago asíncrono fallido: el pedido deja de estar pendiente y se liberan sus reservas. */
  async function onCheckoutClosed(tx: Transaction, ev: Extract<PaymentEvent, { sessionId: string }>, status: 'expired' | 'failed'): Promise<Outcome> {
    const order = ev.orderId ? await loadOrder(tx, ev.orderId) : undefined;
    if (!order || order.status !== 'pending') return { emails: [] };
    await releaseReservations(tx, order.id);
    await tx.execute({ sql: 'UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', args: [status, nowIso(), order.id] });
    await tx.execute({
      sql: "UPDATE payments SET status = 'failed', failure_reason = ?, updated_at = ? WHERE provider_session_id = ? AND status = 'created'",
      args: [status === 'expired' ? 'Sesión de pago caducada' : 'Pago rechazado', nowIso(), ev.sessionId],
    });
    return { emails: [] };
  }

  /**
   * Reembolso completo o disputa: se revocan las licencias del pedido (sus descargas quedan bloqueadas).
   * Una exclusiva revocada NO devuelve el beat a la venta automáticamente: lo decide el admin (docs/05 §6).
   */
  async function onPaymentReversed(tx: Transaction, paymentId: string | null, kind: 'refunded' | 'disputed', detail: string): Promise<Outcome> {
    if (!paymentId) return { emails: [] };
    const pay = first<{ order_id: string; status: string }>(
      await tx.execute({ sql: 'SELECT order_id, status FROM payments WHERE provider_payment_id = ?', args: [paymentId] }),
    );
    if (!pay || pay.status === kind) return { emails: [] };
    const order = (await loadOrder(tx, pay.order_id))!;
    const items = await loadItems(tx, order.id);
    const now = nowIso();
    const couldNotFulfill = order.status === 'needs_review';

    await tx.execute({ sql: 'UPDATE payments SET status = ?, updated_at = ? WHERE provider_payment_id = ?', args: [kind, now, paymentId] });
    if (kind === 'refunded') {
      await tx.execute({ sql: "UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ?", args: [now, order.id] });
    }
    await tx.execute({
      sql: `UPDATE license_grants SET status = 'revoked', revoked_at = ?
            WHERE status = 'active' AND order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`,
      args: [now, order.id],
    });

    const emails = [
      await mailer.enqueue(tx, 'adminOrderAlert', config.mail.adminEmail, {
        orderNumber: order.order_number,
        kind,
        detail: items.some((i) => bool(i.is_exclusive)) && !couldNotFulfill
          ? `${detail} Incluye una exclusiva: el beat sigue marcado como vendido. Si quieres volver a venderlo, hazlo desde su ficha en el panel.`
          : detail,
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        totalCents: order.total_cents,
        currency: order.currency,
        adminUrl: adminUrl(order.id),
      }, { orderId: order.id }),
    ];
    if (kind === 'refunded') {
      emails.push(
        await mailer.enqueue(tx, 'orderRefunded', order.customer_email, {
          name: order.customer_name,
          orderNumber: order.order_number,
          items: purchased(items),
          totalCents: order.total_cents,
          currency: order.currency,
          couldNotFulfill,
          contactUrl: `${config.appUrl}/contacto`,
        }, { orderId: order.id }),
      );
    }
    return { emails };
  }

  async function dispatch(tx: Transaction, ev: PaymentEvent): Promise<Outcome> {
    switch (ev.type) {
      case 'checkout.completed':
        // Con métodos asíncronos, `completed` llega sin cobrar: se espera a `async_succeeded`.
        return ev.paid ? onCheckoutPaid(tx, ev) : { emails: [] };
      case 'checkout.async_succeeded':
        return onCheckoutPaid(tx, ev);
      case 'checkout.async_failed':
        return onCheckoutClosed(tx, ev, 'failed');
      case 'checkout.expired':
        return onCheckoutClosed(tx, ev, 'expired');
      case 'charge.refunded':
        return ev.fullyRefunded ? onPaymentReversed(tx, ev.paymentId, 'refunded', 'Se ha reembolsado el pago completo.') : { emails: [] };
      case 'charge.dispute':
        return onPaymentReversed(tx, ev.paymentId, 'disputed', `El cliente ha abierto una disputa (${ev.reason}). Las licencias se han revocado.`);
      case 'ignored':
        return { emails: [] };
    }
  }

  return {
    /**
     * Procesa un evento ya verificado. Devuelve 'duplicate' si ya se había procesado.
     * Si lanza, el evento queda registrado con su error y la ruta responde 500 para que Stripe lo reintente.
     */
    async handle(ev: PaymentEvent): Promise<'processed' | 'duplicate'> {
      await db.execute({
        sql: `INSERT INTO payment_events (id, provider, provider_event_id, type, payload) VALUES (?, 'stripe', ?, ?, ?)
              ON CONFLICT (provider, provider_event_id) DO NOTHING`,
        args: [uuidv7(), ev.id, ev.type === 'ignored' ? ev.originalType : ev.type, JSON.stringify(ev)],
      });

      let outcome: Outcome | 'duplicate';
      try {
        outcome = await db.tx(async (tx) => {
          const stored = first<{ processed_at: string | null }>(
            await tx.execute({ sql: "SELECT processed_at FROM payment_events WHERE provider = 'stripe' AND provider_event_id = ?", args: [ev.id] }),
          );
          if (stored?.processed_at) return 'duplicate' as const;
          const result = await dispatch(tx, ev);
          await tx.execute({
            sql: "UPDATE payment_events SET processed_at = ?, error = NULL WHERE provider = 'stripe' AND provider_event_id = ?",
            args: [nowIso(), ev.id],
          });
          return result;
        });
      } catch (err) {
        await db
          .execute({
            sql: "UPDATE payment_events SET error = ? WHERE provider = 'stripe' AND provider_event_id = ?",
            args: [String((err as Error).message ?? err).slice(0, 500), ev.id],
          })
          .catch(() => undefined);
        throw err;
      }
      if (outcome === 'duplicate') return 'duplicate';

      mailer.send(outcome.emails);
      if (outcome.refund) {
        // Fuera de la transacción (llamada de red). Si falla, el pedido queda en needs_review y el admin ya está avisado.
        payments
          .refund(outcome.refund.paymentId, outcome.refund.reason)
          .catch((err) => logger.error({ err, paymentId: outcome.refund!.paymentId }, 'Fallo del reembolso automático: revisar a mano'));
      }
      return 'processed';
    },
  };
}

export type PaymentsService = ReturnType<typeof createPaymentsService>;
