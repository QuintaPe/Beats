import { Router } from 'express';
import { genreInputSchema, idSchema, KEY_MODES, KEY_ROOTS, tagInputSchema, type GenreDTO, type TagDTO } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { first, rows } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { uuidv7 } from '../../lib/crypto.js';
import { notFound } from '../../lib/errors.js';
import { uniqueSlug } from '../../lib/uniqueSlug.js';
import { parse } from '../../lib/validation.js';

/** Géneros y etiquetas: listados públicos (para filtros) y CRUD de administración. */

interface GenreRow { id: string; name: string; slug: string; sort_order: number; beat_count?: number }
interface TagRow { id: string; name: string; slug: string; beat_count?: number }

const toGenre = (g: GenreRow): GenreDTO & { beatCount?: number } => ({
  id: g.id, name: g.name, slug: g.slug, sortOrder: g.sort_order,
  ...(g.beat_count !== undefined && { beatCount: g.beat_count }),
});
const toTag = (t: TagRow): TagDTO & { beatCount?: number } => ({
  id: t.id, name: t.name, slug: t.slug,
  ...(t.beat_count !== undefined && { beatCount: t.beat_count }),
});

/** Rutas públicas: solo valores con beats publicados, para que ningún filtro devuelva un catálogo vacío. */
export function createPublicTaxonomyRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/genres', async (_req, res) => {
    const list = rows<GenreRow>(
      await db.execute(`SELECT g.id, g.name, g.slug, g.sort_order, COUNT(b.id) AS beat_count
                        FROM genres g JOIN beats b ON b.genre_id = g.id AND b.status = 'published'
                        GROUP BY g.id ORDER BY g.sort_order, g.name`),
    );
    res.set('Cache-Control', 'public, max-age=60').json({ items: list.map(toGenre) });
  });

  r.get('/tags', async (_req, res) => {
    const list = rows<TagRow>(
      await db.execute(`SELECT t.id, t.name, t.slug, COUNT(b.id) AS beat_count
                        FROM tags t JOIN beat_tags bt ON bt.tag_id = t.id
                        JOIN beats b ON b.id = bt.beat_id AND b.status = 'published'
                        GROUP BY t.id ORDER BY beat_count DESC, t.name LIMIT 100`),
    );
    res.set('Cache-Control', 'public, max-age=60').json({ items: list.map(toTag) });
  });

  r.get('/keys', async (_req, res) => {
    const list = rows<{ key_root: string; key_mode: string }>(
      await db.execute(`SELECT DISTINCT key_root, key_mode FROM beats
                        WHERE status = 'published' AND key_root IS NOT NULL`),
    );
    const order = (k: { key_root: string; key_mode: string }) =>
      KEY_MODES.indexOf(k.key_mode as never) * 100 + KEY_ROOTS.indexOf(k.key_root as never);
    res
      .set('Cache-Control', 'public, max-age=60')
      .json({ items: list.sort((a, b) => order(a) - order(b)).map((k) => ({ keyRoot: k.key_root, keyMode: k.key_mode })) });
  });

  return r;
}

export function createAdminTaxonomyRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  // ── Géneros ───────────────────────────────────────────
  r.get('/genres', async (_req, res) => {
    const list = rows<GenreRow>(
      await db.execute(`SELECT g.id, g.name, g.slug, g.sort_order, COUNT(b.id) AS beat_count
                        FROM genres g LEFT JOIN beats b ON b.genre_id = g.id
                        GROUP BY g.id ORDER BY g.sort_order, g.name`),
    );
    res.json({ items: list.map(toGenre) });
  });

  r.post('/genres', async (req, res) => {
    const input = parse(genreInputSchema, req.body);
    const id = uuidv7();
    await db.tx(async (tx) => {
      const slug = input.slug ?? (await uniqueSlug(tx, 'genres', input.name));
      await tx.execute({
        sql: 'INSERT INTO genres (id, name, slug, sort_order) VALUES (?, ?, ?, ?)',
        args: [id, input.name, slug, input.sortOrder],
      });
      await audit(tx, { actorId: req.user?.id, action: 'genre.create', entity: 'genres', entityId: id, data: input });
    });
    const row = first<GenreRow>(await db.execute({ sql: 'SELECT * FROM genres WHERE id = ?', args: [id] }))!;
    res.status(201).json({ genre: toGenre(row) });
  });

  r.patch('/genres/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(genreInputSchema.partial(), req.body);
    const current = first<GenreRow>(await db.execute({ sql: 'SELECT * FROM genres WHERE id = ?', args: [id] }));
    if (!current) throw notFound('Género');
    await db.tx(async (tx) => {
      await tx.execute({
        sql: 'UPDATE genres SET name = ?, slug = ?, sort_order = ? WHERE id = ?',
        args: [input.name ?? current.name, input.slug ?? current.slug, input.sortOrder ?? current.sort_order, id],
      });
      await audit(tx, { actorId: req.user?.id, action: 'genre.update', entity: 'genres', entityId: id, data: input });
    });
    const row = first<GenreRow>(await db.execute({ sql: 'SELECT * FROM genres WHERE id = ?', args: [id] }))!;
    res.json({ genre: toGenre(row) });
  });

  /** Los beats del género quedan sin género (ON DELETE SET NULL), nunca se borran. */
  r.delete('/genres/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await db.tx(async (tx) => {
      const del = await tx.execute({ sql: 'DELETE FROM genres WHERE id = ?', args: [id] });
      if (!del.rowsAffected) throw notFound('Género');
      await audit(tx, { actorId: req.user?.id, action: 'genre.delete', entity: 'genres', entityId: id });
    });
    res.status(204).end();
  });

  // ── Etiquetas ─────────────────────────────────────────
  r.get('/tags', async (_req, res) => {
    const list = rows<TagRow>(
      await db.execute(`SELECT t.id, t.name, t.slug, COUNT(bt.beat_id) AS beat_count
                        FROM tags t LEFT JOIN beat_tags bt ON bt.tag_id = t.id
                        GROUP BY t.id ORDER BY t.name`),
    );
    res.json({ items: list.map(toTag) });
  });

  /** Crear es idempotente por nombre: si ya existe, se devuelve la existente (útil al etiquetar al vuelo). */
  r.post('/tags', async (req, res) => {
    const input = parse(tagInputSchema, req.body);
    const existing = first<TagRow>(await db.execute({ sql: 'SELECT * FROM tags WHERE name = ?', args: [input.name] }));
    if (existing) return void res.json({ tag: toTag(existing) });
    const id = uuidv7();
    await db.tx(async (tx) => {
      const slug = input.slug ?? (await uniqueSlug(tx, 'tags', input.name));
      await tx.execute({ sql: 'INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)', args: [id, input.name, slug] });
      await audit(tx, { actorId: req.user?.id, action: 'tag.create', entity: 'tags', entityId: id, data: input });
    });
    const row = first<TagRow>(await db.execute({ sql: 'SELECT * FROM tags WHERE id = ?', args: [id] }))!;
    res.status(201).json({ tag: toTag(row) });
  });

  r.patch('/tags/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(tagInputSchema.partial(), req.body);
    const current = first<TagRow>(await db.execute({ sql: 'SELECT * FROM tags WHERE id = ?', args: [id] }));
    if (!current) throw notFound('Etiqueta');
    await db.tx(async (tx) => {
      await tx.execute({
        sql: 'UPDATE tags SET name = ?, slug = ? WHERE id = ?',
        args: [input.name ?? current.name, input.slug ?? current.slug, id],
      });
      await audit(tx, { actorId: req.user?.id, action: 'tag.update', entity: 'tags', entityId: id, data: input });
    });
    const row = first<TagRow>(await db.execute({ sql: 'SELECT * FROM tags WHERE id = ?', args: [id] }))!;
    res.json({ tag: toTag(row) });
  });

  r.delete('/tags/:id', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await db.tx(async (tx) => {
      const del = await tx.execute({ sql: 'DELETE FROM tags WHERE id = ?', args: [id] });
      if (!del.rowsAffected) throw notFound('Etiqueta');
      await audit(tx, { actorId: req.user?.id, action: 'tag.delete', entity: 'tags', entityId: id });
    });
    res.status(204).end();
  });

  return r;
}
