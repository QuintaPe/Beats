import { Router } from 'express';
import { adminOrdersQuerySchema, idSchema } from '@beats/shared';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { first } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { AppError, notFound, unprocessable } from '../../lib/errors.js';
import { parse } from '../../lib/validation.js';
import { requireAuth } from '../../middleware/auth.js';
import type { CheckoutService } from '../checkout/checkout.service.js';
import { enqueueLicenseDelivery } from '../payments/payments.service.js';
import { listGrantsForUser, listOrdersAdmin, listOrdersForUser, loadOrderAdmin } from './orders.repository.js';

/** /account/orders y /account/licenses — historial y biblioteca del cliente. */
export function createAccountOrdersRouter(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  r.get('/orders', async (req, res) => {
    res.json({ items: await listOrdersForUser(ctx, req.user!.id) });
  });
  r.get('/licenses', async (req, res) => {
    res.json({ items: await listGrantsForUser(ctx, req.user!.id) });
  });
  return r;
}

const refundSchema = z.strictObject({ reason: z.string().trim().min(3, 'Indica el motivo').max(300) });

/** /admin/orders y /admin/beats/:id/release-reservation. */
export function createAdminOrdersRouter(ctx: AppContext, checkout: CheckoutService) {
  const r = Router();
  const { db, logger, mailer, payments } = ctx;

  r.get('/orders', async (req, res) => {
    res.json(await listOrdersAdmin(ctx, parse(adminOrdersQuerySchema, req.query)));
  });

  r.get('/orders/:id', async (req, res) => {
    const order = await loadOrderAdmin(ctx, parse(idSchema, req.params.id));
    if (!order) throw notFound('Pedido');
    res.json({ order });
  });

  /**
   * Solicita a Stripe el reembolso completo. Las licencias se revocan al llegar el webhook `charge.refunded`
   * (una única ruta para reembolsos hechos desde aquí o desde el dashboard de Stripe).
   */
  r.post('/orders/:id/refund', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { reason } = parse(refundSchema, req.body);
    const p = first<{ provider_payment_id: string | null; status: string; order_status: string }>(
      await db.execute({
        sql: `SELECT p.provider_payment_id, p.status, o.status AS order_status FROM orders o
              JOIN payments p ON p.order_id = o.id WHERE o.id = ? AND p.status = 'succeeded'`,
        args: [id],
      }),
    );
    if (!p?.provider_payment_id) throw unprocessable('NOT_REFUNDABLE', 'Este pedido no tiene un pago cobrado que reembolsar.');
    try {
      await payments.refund(p.provider_payment_id, reason);
    } catch (err) {
      logger.error({ err, orderId: id }, 'Fallo al solicitar el reembolso');
      throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Stripe no ha aceptado el reembolso. Revisa el pago en el dashboard de Stripe.');
    }
    await audit(db, { actorId: req.user?.id, action: 'order.refund', entity: 'orders', entityId: id, data: { reason } });
    res.status(202).json({ status: 'requested' });
  });

  /** Reenvía el correo de entrega con enlaces nuevos (7 días). */
  r.post('/orders/:id/resend-delivery', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const emailId = await db.tx(async (tx) => {
      const o = first<{ id: string; order_number: string; customer_name: string; customer_email: string; status: string }>(
        await tx.execute({ sql: 'SELECT id, order_number, customer_name, customer_email, status FROM orders WHERE id = ?', args: [id] }),
      );
      if (!o) throw notFound('Pedido');
      if (o.status !== 'paid') throw unprocessable('NOT_PAID', 'Solo se puede reenviar la entrega de pedidos pagados.');
      const emailId = await enqueueLicenseDelivery(ctx, tx, o);
      await audit(tx, { actorId: req.user?.id, action: 'order.resend_delivery', entity: 'orders', entityId: id });
      return emailId;
    });
    mailer.send([emailId]);
    res.status(202).json({ status: 'queued' });
  });

  r.post('/beats/:id/release-reservation', async (req, res) => {
    await checkout.releaseBeat(parse(idSchema, req.params.id), req.user?.id);
    res.status(204).end();
  });

  /** Tras reembolsar o anular una exclusiva: el beat vuelve a la venta solo si no queda ninguna exclusiva activa. */
  r.post('/beats/:id/restore-availability', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await db.tx(async (tx) => {
      const b = first<{ availability: string }>(await tx.execute({ sql: 'SELECT availability FROM beats WHERE id = ?', args: [id] }));
      if (!b) throw notFound('Beat');
      if (b.availability !== 'sold_exclusive') throw unprocessable('NOT_SOLD', 'Este beat no está marcado como vendido en exclusiva.');
      const active = first(
        await tx.execute({ sql: "SELECT 1 FROM license_grants WHERE beat_id = ? AND is_exclusive = 1 AND status = 'active'", args: [id] }),
      );
      if (active) throw unprocessable('EXCLUSIVE_ACTIVE', 'Hay una licencia exclusiva vigente: reembólsala antes de volver a vender el beat.');
      await tx.execute({ sql: "UPDATE beats SET availability = 'available', updated_at = ? WHERE id = ?", args: [new Date().toISOString(), id] });
      await audit(tx, { actorId: req.user?.id, action: 'beat.restore_availability', entity: 'beats', entityId: id });
    });
    res.status(204).end();
  });

  return r;
}
