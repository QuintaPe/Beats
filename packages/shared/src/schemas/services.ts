import { z } from 'zod';
import { SERVICE_CATEGORIES } from '../constants.js';
import { idSchema, lineText, multilineText, priceCentsSchema, slugSchema } from './common.js';

/**
 * Servicio (online o presencial). Precio opcional: sin precio se muestra `priceLabel` («Consultar»,
 * «Presupuesto personalizado»…); con precio, `priceLabel` lo acompaña («por canción»).
 * Los textos largos usan el formato de `parseRichText`.
 */
export const serviceInputSchema = z.strictObject({
  category: z.enum(SERVICE_CATEGORIES, { message: 'Categoría no válida' }),
  title: lineText(2, 80, 'El título'),
  subtitle: lineText(0, 80, 'El subtítulo').default(''),
  slug: slugSchema.optional(),
  priceCents: priceCentsSchema.nullable().default(null),
  priceLabel: lineText(0, 60, 'El texto del precio').default(''),
  summary: multilineText(0, 1000, 'El resumen').default(''),
  body: multilineText(0, 20_000, 'El contenido').default(''),
  note: multilineText(0, 2000, 'La nota').default(''),
  idealFor: multilineText(0, 1000, '«Ideal para»').default(''),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type ServiceInput = z.infer<typeof serviceInputSchema>;
export const serviceUpdateSchema = serviceInputSchema.partial();
export type ServiceUpdate = z.infer<typeof serviceUpdateSchema>;

/** Nuevo orden de los servicios de una categoría: todos sus ids, en el orden deseado. */
export const serviceOrderSchema = z.strictObject({
  ids: z
    .array(idSchema)
    .min(1)
    .max(200)
    .refine((a) => new Set(a).size === a.length, 'Servicio repetido'),
});
export type ServiceOrderInput = z.infer<typeof serviceOrderSchema>;

export const servicesQuerySchema = z.object({ category: z.enum(SERVICE_CATEGORIES).optional() });

/** Regla común (API y formulario): sin precio hay que indicar qué se muestra en su lugar. */
export const SERVICE_PRICE_LABEL_REQUIRED = 'Sin precio, indica qué mostrar (p. ej. «Consultar»)';
export const isServicePriceValid = (s: { priceCents: number | null; priceLabel: string }) =>
  s.priceCents !== null || s.priceLabel.trim().length > 0;
