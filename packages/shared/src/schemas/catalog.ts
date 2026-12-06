import { z } from 'zod';
import { BPM_MAX, BPM_MIN, CATALOG_SORTS, KEY_MODES, KEY_ROOTS } from '../constants.js';
import { paginationSchema, slugSchema } from './common.js';

export const catalogQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().max(100).optional(),
    genre: slugSchema.optional(),
    tag: slugSchema.optional(),
    bpmMin: z.coerce.number().int().min(BPM_MIN).max(BPM_MAX).optional(),
    bpmMax: z.coerce.number().int().min(BPM_MIN).max(BPM_MAX).optional(),
    keyRoot: z.enum(KEY_ROOTS).optional(),
    keyMode: z.enum(KEY_MODES).optional(),
    sort: z.enum(CATALOG_SORTS).default('newest'),
    /** 'true' oculta los beats vendidos en exclusiva. */
    availableOnly: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .default(false),
  })
  .refine((v) => v.bpmMin === undefined || v.bpmMax === undefined || v.bpmMin <= v.bpmMax, {
    message: 'El BPM mínimo no puede ser mayor que el máximo',
    path: ['bpmMin'],
  });
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;
