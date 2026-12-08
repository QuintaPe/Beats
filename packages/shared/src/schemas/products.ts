import { z } from 'zod';
import { BEAT_STATUSES, PRODUCT_ASSET_SLOTS, PRODUCT_TYPES } from '../constants.js';
import { lineText, multilineText, paginationSchema, priceCentsSchema, slugSchema } from './common.js';

/**
 * Productos digitales (drumkits, plantillas vocales…), con pago y descarga como los beats (Fase 9, ADR-0014).
 * Los textos largos usan el formato de `parseRichText` (subtítulos y listas).
 */
const productFields = {
  type: z.enum(PRODUCT_TYPES, { message: 'Tipo no válido' }),
  title: lineText(2, 100, 'El título'),
  slug: slugSchema.optional(),
  summary: lineText(0, 300, 'El resumen').default(''),
  description: multilineText(0, 10_000, 'La descripción').default(''),
  /** «Qué incluye»: lista de contenido. */
  contents: multilineText(0, 10_000, 'El contenido').default(''),
  /** Formato de entrega, p. ej. «ZIP · WAV 24 bits». */
  deliveryFormat: lineText(0, 160, 'El formato de entrega').default(''),
  requirements: multilineText(0, 5000, 'Los requisitos').default(''),
  terms: multilineText(0, 20_000, 'Las condiciones de uso').default(''),
  priceCents: priceCentsSchema,
  isFeatured: z.boolean().default(false),
};

export const productInputSchema = z.strictObject(productFields);
export type ProductInput = z.infer<typeof productInputSchema>;
export const productUpdateSchema = productInputSchema.partial();
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export const productSlotSchema = z.enum(PRODUCT_ASSET_SLOTS, { message: 'Archivo no válido' });

export const productsQuerySchema = z.object({ type: z.enum(PRODUCT_TYPES).optional() });

export const adminProductsQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(BEAT_STATUSES).optional(),
});
