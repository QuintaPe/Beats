import express, { Router } from 'express';
import type { AppContext } from '../../context.js';
import type { PaymentsService } from './payments.service.js';

/**
 * POST /api/v1/payments/webhook/stripe — se monta ANTES de `express.json()` y fuera del router con CSRF y sesión:
 * la firma se verifica sobre el cuerpo exacto recibido y el que llama es Stripe, no un navegador.
 */
export function createStripeWebhookRouter(ctx: AppContext, service: PaymentsService) {
  const r = Router();
  r.post('/', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    const signature = req.get('stripe-signature');
    if (!signature || !Buffer.isBuffer(req.body)) {
      return void res.status(400).json({ error: { code: 'INVALID_SIGNATURE', message: 'Firma ausente' } });
    }
    let event;
    try {
      event = ctx.payments.parseWebhook(req.body, signature);
    } catch (err) {
      ctx.logger.warn({ err: (err as Error).message }, 'Webhook con firma no válida');
      return void res.status(400).json({ error: { code: 'INVALID_SIGNATURE', message: 'Firma no válida' } });
    }
    try {
      const result = await service.handle(event);
      res.json({ received: true, duplicate: result === 'duplicate' });
    } catch (err) {
      // 500 → Stripe reintenta con backoff durante días. El error queda en payment_events.
      ctx.logger.error({ err, eventId: event.id, type: event.type }, 'Fallo al procesar el webhook');
      res.status(500).json({ error: { code: 'WEBHOOK_FAILED', message: 'Error al procesar el evento' } });
    }
  });
  return r;
}
