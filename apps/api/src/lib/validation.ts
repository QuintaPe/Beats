import type { z } from 'zod';

/** Valida y devuelve datos tipados; un fallo lanza ZodError, que el manejador central convierte en 400. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  return schema.parse(data);
}

/** Escapa comodines de LIKE (usar con `ESCAPE '\\'`). */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
