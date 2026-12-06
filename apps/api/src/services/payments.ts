import Stripe from 'stripe';
import type { Config } from '../config/env.js';

/**
 * Pasarela de pago (ADR-0010). La API solo depende de esta interfaz; la implementación real es Stripe Checkout.
 * Los importes se calculan siempre en el servidor y se envían en céntimos.
 */
export interface CheckoutLine {
  name: string;
  description: string;
  amountCents: number;
}

export interface CreateSessionInput {
  orderId: string;
  orderNumber: string;
  customerEmail: string;
  currency: string;
  lines: CheckoutLine[];
  /** La sesión caduca a la vez que la reserva del pedido. */
  expiresAt: Date;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

/** Evento ya verificado (firma correcta) y reducido a lo que necesita la API. */
export type PaymentEvent =
  | {
      id: string;
      type: 'checkout.completed' | 'checkout.async_succeeded' | 'checkout.async_failed' | 'checkout.expired';
      sessionId: string;
      orderId: string | null;
      paymentId: string | null;
      paid: boolean;
      amountCents: number | null;
      currency: string | null;
    }
  | { id: string; type: 'charge.refunded'; paymentId: string | null; fullyRefunded: boolean }
  | { id: string; type: 'charge.dispute'; paymentId: string | null; reason: string }
  | { id: string; type: 'ignored'; originalType: string };

export interface PaymentGateway {
  createCheckoutSession(input: CreateSessionInput): Promise<{ id: string; url: string }>;
  /** Caduca una sesión abierta (cancelación o liberación manual). No falla si ya estaba cerrada. */
  expireCheckoutSession(sessionId: string): Promise<void>;
  /** Reembolso completo de un pago. */
  refund(paymentId: string, reason: string): Promise<void>;
  /** Verifica la firma del webhook con el cuerpo *raw*. Lanza si no es válida. */
  parseWebhook(rawBody: Buffer, signature: string): PaymentEvent;
}

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === 'string' ? v : (v?.id ?? null));

/** Traduce un evento de Stripe ya verificado. Exportado para reutilizarlo en las pruebas. */
export function mapStripeEvent(event: Stripe.Event): PaymentEvent {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const s = event.data.object;
      const type = {
        'checkout.session.completed': 'checkout.completed',
        'checkout.session.async_payment_succeeded': 'checkout.async_succeeded',
        'checkout.session.async_payment_failed': 'checkout.async_failed',
        'checkout.session.expired': 'checkout.expired',
      } as const;
      return {
        id: event.id,
        type: type[event.type],
        sessionId: s.id,
        orderId: s.client_reference_id ?? s.metadata?.orderId ?? null,
        paymentId: idOf(s.payment_intent),
        paid: s.payment_status === 'paid',
        amountCents: s.amount_total,
        currency: s.currency,
      };
    }
    case 'charge.refunded': {
      const c = event.data.object;
      return { id: event.id, type: 'charge.refunded', paymentId: idOf(c.payment_intent), fullyRefunded: c.refunded };
    }
    case 'charge.dispute.created': {
      const d = event.data.object;
      return { id: event.id, type: 'charge.dispute', paymentId: idOf(d.payment_intent), reason: d.reason };
    }
    default:
      return { id: event.id, type: 'ignored', originalType: event.type };
  }
}

export function createStripeGateway(cfg: Config['stripe']): PaymentGateway {
  const stripe = new Stripe(cfg.secretKey, { maxNetworkRetries: 2, timeout: 20_000 });

  return {
    async createCheckoutSession(i) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          // Solo métodos de confirmación inmediata (tarjeta, incluidos Apple Pay y Google Pay): evita pagos que se
          // confirman cuando la reserva de una exclusiva ya ha caducado (docs/05 §3).
          allowed_payment_method_types: ['card'],
          customer_email: i.customerEmail,
          client_reference_id: i.orderId,
          metadata: { orderId: i.orderId, orderNumber: i.orderNumber },
          payment_intent_data: { metadata: { orderId: i.orderId, orderNumber: i.orderNumber } },
          line_items: i.lines.map((l) => ({
            quantity: 1,
            price_data: {
              currency: i.currency,
              unit_amount: l.amountCents,
              product_data: { name: l.name, description: l.description },
            },
          })),
          expires_at: Math.floor(i.expiresAt.getTime() / 1000),
          locale: 'es',
          success_url: i.successUrl,
          cancel_url: i.cancelUrl,
        },
        { idempotencyKey: i.idempotencyKey },
      );
      if (!session.url) throw new Error('Stripe no devolvió la URL de pago');
      return { id: session.id, url: session.url };
    },

    async expireCheckoutSession(sessionId) {
      const s = await stripe.checkout.sessions.retrieve(sessionId);
      if (s.status === 'open') await stripe.checkout.sessions.expire(sessionId);
    },

    async refund(paymentId, reason) {
      // Clave de idempotencia por pago: dos peticiones (doble clic, reintento) generan un único reembolso.
      await stripe.refunds.create(
        { payment_intent: paymentId, reason: 'requested_by_customer', metadata: { reason: reason.slice(0, 450) } },
        { idempotencyKey: `refund-${paymentId}` },
      );
    },

    parseWebhook(rawBody, signature) {
      return mapStripeEvent(stripe.webhooks.constructEvent(rawBody, signature, cfg.webhookSecret));
    },
  };
}
