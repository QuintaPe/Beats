import { z } from 'zod';
import { ORDER_STATUSES } from '../constants.js';
import { idSchema, paginationSchema } from './common.js';

/** Máximo de beats por pedido (uno por beat: una sola licencia de cada instrumental). */
export const CART_MAX_ITEMS = 20;

export const cartItemSchema = z.strictObject({ beatId: idSchema, licenseId: idSchema });
export type CartItem = z.infer<typeof cartItemSchema>;

const cartItems = z
  .array(cartItemSchema)
  .min(1, 'El carrito está vacío')
  .max(CART_MAX_ITEMS, `Máximo ${CART_MAX_ITEMS} beats por pedido`)
  .refine((a) => new Set(a.map((i) => i.beatId)).size === a.length, 'Solo puede haber una licencia por beat');

export const checkoutQuoteSchema = z.strictObject({ items: cartItems });
export type CheckoutQuoteInput = z.infer<typeof checkoutQuoteSchema>;

/** `idempotencyKey`: lo genera el navegador por intento de pago; repetir la petición no crea otro pedido. */
export const checkoutSessionSchema = z.strictObject({ items: cartItems, idempotencyKey: z.uuid() });
export type CheckoutSessionInput = z.infer<typeof checkoutSessionSchema>;

export const adminOrdersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
});
