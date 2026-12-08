import { z } from 'zod';
import { ORDER_STATUSES } from '../constants.js';
import { idSchema, paginationSchema } from './common.js';

/** Máximo de artículos por pedido (una sola licencia de cada beat y una unidad de cada producto). */
export const CART_MAX_ITEMS = 20;

/** Licencia de un beat. Sin `kind` también vale: así se guardaban los carritos antes de los productos (ADR-0014). */
const beatCartItem = z.strictObject({ kind: z.literal('beat').default('beat'), beatId: idSchema, licenseId: idSchema });
const productCartItem = z.strictObject({ kind: z.literal('product'), productId: idSchema });
export const cartItemSchema = z.union([beatCartItem, productCartItem]);
export type CartItem = z.infer<typeof cartItemSchema>;
export type CartItemInput = z.input<typeof cartItemSchema>;

const cartItems = z
  .array(cartItemSchema)
  .min(1, 'El carrito está vacío')
  .max(CART_MAX_ITEMS, `Máximo ${CART_MAX_ITEMS} artículos por pedido`)
  .refine(
    (a) => {
      const beats = a.flatMap((i) => (i.kind === 'beat' ? [i.beatId] : []));
      return new Set(beats).size === beats.length;
    },
    'Solo puede haber una licencia por beat',
  )
  .refine((a) => {
    const products = a.flatMap((i) => (i.kind === 'product' ? [i.productId] : []));
    return new Set(products).size === products.length;
  }, 'Cada producto solo puede añadirse una vez');

export const checkoutQuoteSchema = z.strictObject({ items: cartItems });
export type CheckoutQuoteInput = z.infer<typeof checkoutQuoteSchema>;

/** `idempotencyKey`: lo genera el navegador por intento de pago; repetir la petición no crea otro pedido. */
export const checkoutSessionSchema = z.strictObject({ items: cartItems, idempotencyKey: z.uuid() });
export type CheckoutSessionInput = z.infer<typeof checkoutSessionSchema>;

export const adminOrdersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
});
