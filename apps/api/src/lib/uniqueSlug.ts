import { first, type Executor } from '../db/client.js';
import { slugify } from './slug.js';

const TABLES = new Set(['beats', 'genres', 'tags', 'licenses', 'services', 'products']);

/** Devuelve un slug libre en `table` a partir de `base` (añade -2, -3… si hace falta). */
export async function uniqueSlug(db: Executor, table: string, base: string, excludeId?: string): Promise<string> {
  if (!TABLES.has(table)) throw new Error(`Tabla no permitida: ${table}`);
  const root = slugify(base);
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? root : `${root}-${i}`;
    const hit = first(
      await db.execute({
        sql: `SELECT 1 FROM ${table} WHERE slug = ? AND id IS NOT ?`,
        args: [candidate, excludeId ?? null],
      }),
    );
    if (!hit) return candidate;
  }
  throw new Error('No se pudo generar un slug único');
}
