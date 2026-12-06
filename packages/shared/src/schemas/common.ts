import { z } from 'zod';

export const idSchema = z.uuid({ message: 'Identificador no válido' });

export const emailSchema = z
  .string({ message: 'El correo es obligatorio' })
  .trim()
  .toLowerCase()
  .max(254, 'Correo demasiado largo')
  .pipe(z.email({ message: 'Correo electrónico no válido' }));

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Solo minúsculas, números y guiones');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});
export type Pagination = z.infer<typeof paginationSchema>;

export const priceCentsSchema = z
  .number({ message: 'Precio no válido' })
  .int('El precio debe expresarse en céntimos')
  .min(0)
  .max(10_000_000);

/** Texto libre de una línea: recorta y colapsa espacios. */
export const lineText = (min: number, max: number, label: string) =>
  z
    .string({ message: `${label} es obligatorio` })
    .trim()
    .transform((s) => s.replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(min, `${label} debe tener al menos ${min} caracteres`)
        .max(max, `${label} no puede superar ${max} caracteres`),
    );

/** Texto multilínea: recorta extremos y normaliza saltos de línea. */
export const multilineText = (min: number, max: number, label: string) =>
  z
    .string({ message: `${label} es obligatorio` })
    .trim()
    .transform((s) => s.replace(/\r\n?/g, '\n'))
    .pipe(
      z
        .string()
        .min(min, `${label} debe tener al menos ${min} caracteres`)
        .max(max, `${label} no puede superar ${max} caracteres`),
    );
