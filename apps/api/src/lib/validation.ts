import type { z } from 'zod';

/** Valida y devuelve datos tipados; un fallo lanza ZodError, que el manejador central convierte en 400. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  return schema.parse(data);
}

/**
 * Valida una actualización parcial (PATCH, o PUT de ajustes) y devuelve **solo los campos enviados**.
 * Con `.partial()`, Zod sigue aplicando los `.default()` del esquema a los campos ausentes: sin este filtro,
 * editar solo el nombre de una licencia devolvería su descripción, límites y estado a los valores por defecto.
 * Los esquemas son estrictos, así que las claves enviadas son siempre claves del esquema.
 */
export function parsePatch<S extends z.ZodType>(schema: S, data: unknown): Partial<z.output<S>> {
  const out = schema.parse(data) as Record<string, unknown>;
  const sent = data !== null && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(out).filter(([k]) => Object.hasOwn(sent, k))) as Partial<z.output<S>>;
}

/** Escapa comodines de LIKE (usar con `ESCAPE '\\'`). */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
