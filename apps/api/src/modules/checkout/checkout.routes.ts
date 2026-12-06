import { Router } from 'express';
import { checkoutQuoteSchema, checkoutSessionSchema, idSchema } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { notFound } from '../../lib/errors.js';
import { parse } from '../../lib/validation.js';
import { requireAuth } from '../../middleware/auth.js';
import { loadOrderDTO } from '../orders/orders.repository.js';
import type { CheckoutService } from './checkout.service.js';

/** /checkout — presupuesto (público), pago y estado del pedido (con sesión). */
export function createCheckoutRouter(ctx: AppContext, checkout: CheckoutService) {
  const r = Router();
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  r.post('/quote', async (req, res) => {
    const { items } = parse(checkoutQuoteSchema, req.body);
    res.json({ quote: await checkout.quote(items, req.user?.id ?? null) });
  });

  r.post('/session', requireAuth, async (req, res) => {
    res.status(201).json(await checkout.createSession(req.user!, parse(checkoutSessionSchema, req.body)));
  });

  r.get('/orders/:id', requireAuth, async (req, res) => {
    const order = await loadOrderDTO(ctx, parse(idSchema, req.params.id), req.user!.id);
    if (!order) throw notFound('Pedido');
    res.json({ order });
  });

  r.post('/orders/:id/cancel', requireAuth, async (req, res) => {
    await checkout.cancel(req.user!.id, parse(idSchema, req.params.id));
    res.status(204).end();
  });

  return r;
}
