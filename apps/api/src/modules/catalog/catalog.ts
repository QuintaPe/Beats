import { Router } from 'express';
import {
  catalogQuerySchema,
  idSchema,
  slugSchema,
  summarizePeaks,
  type BeatDetail,
  type BeatLicenseOffer,
  type BeatListItem,
  type CatalogQuery,
  type CatalogSort,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows } from '../../db/client.js';
import { notFound } from '../../lib/errors.js';
import { todayUtc } from '../../lib/time.js';
import { escapeLike, parse } from '../../lib/validation.js';
import type { Limiters } from '../../middleware/rateLimit.js';
import { parseFileTypes } from '../licenses/licenses.repository.js';
import { shareImagePath } from '../seo/shareImage.js';

/**
 * Catálogo público (solo beats `published`). Disponibilidad y precios se calculan aquí, en el servidor:
 * - `available`: se pueden comprar sus licencias activas y habilitadas.
 * - `reserved`: hay un pago de la exclusiva en curso; no se vende nada mientras tanto (D-08).
 * - `sold_exclusive`: vendido en exclusiva; visible como "vendido", no comprable.
 */
const POPULARITY = '(b.play_count + b.sales_count * 25)';

const PRICE_FROM = `(SELECT MIN(bl.price_cents) FROM beat_licenses bl JOIN licenses l ON l.id = bl.license_id
                     WHERE bl.beat_id = b.id AND bl.is_enabled = 1 AND l.is_active = 1)`;

const SELECT_LIST = `
  SELECT b.id, b.slug, b.title, b.bpm, b.key_root, b.key_mode, b.duration_seconds, b.availability,
         b.is_featured, b.published_at, b.description, b.waveform, b.updated_at,
         g.id AS genre_id, g.name AS genre_name, g.slug AS genre_slug,
         cover.storage_key AS cover_key, prev.storage_key AS preview_key,
         ${PRICE_FROM} AS price_from,
         (SELECT json_group_array(json_object('name', t.name, 'slug', t.slug))
            FROM beat_tags bt JOIN tags t ON t.id = bt.tag_id WHERE bt.beat_id = b.id) AS tags
  FROM beats b
  LEFT JOIN genres g ON g.id = b.genre_id
  LEFT JOIN media_assets cover ON cover.id = b.cover_asset_id
  LEFT JOIN media_assets prev ON prev.id = b.preview_asset_id`;

const ORDER: Record<CatalogSort, string> = {
  newest: 'b.published_at DESC, b.id DESC',
  popular: `${POPULARITY} DESC, b.published_at DESC`,
  price_asc: 'price_from IS NULL, price_from ASC, b.published_at DESC',
  price_desc: 'price_from IS NULL, price_from DESC, b.published_at DESC',
};

interface ListRow {
  id: string;
  slug: string;
  title: string;
  bpm: number;
  key_root: BeatListItem['keyRoot'];
  key_mode: BeatListItem['keyMode'];
  duration_seconds: number | null;
  availability: BeatListItem['availability'];
  is_featured: number;
  published_at: string | null;
  description: string | null;
  waveform: string | null;
  updated_at: string;
  genre_id: string | null;
  genre_name: string | null;
  genre_slug: string | null;
  cover_key: string | null;
  preview_key: string | null;
  price_from: number | null;
  tags: string | null;
}

function buildWhere(q: CatalogQuery) {
  const where = ["b.status = 'published'"];
  const args: (string | number)[] = [];
  if (q.q) {
    const like = `%${escapeLike(q.q)}%`;
    where.push(`(b.title LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM beat_tags bt JOIN tags t ON t.id = bt.tag_id
                 WHERE bt.beat_id = b.id AND t.name LIKE ? ESCAPE '\\'))`);
    args.push(like, like);
  }
  if (q.genre) {
    where.push('g.slug = ?');
    args.push(q.genre);
  }
  if (q.tag) {
    where.push('EXISTS (SELECT 1 FROM beat_tags bt JOIN tags t ON t.id = bt.tag_id WHERE bt.beat_id = b.id AND t.slug = ?)');
    args.push(q.tag);
  }
  if (q.bpmMin !== undefined) {
    where.push('b.bpm >= ?');
    args.push(q.bpmMin);
  }
  if (q.bpmMax !== undefined) {
    where.push('b.bpm <= ?');
    args.push(q.bpmMax);
  }
  if (q.keyRoot) {
    where.push('b.key_root = ?');
    args.push(q.keyRoot);
  }
  if (q.keyMode) {
    where.push('b.key_mode = ?');
    args.push(q.keyMode);
  }
  if (q.availableOnly) where.push("b.availability != 'sold_exclusive'");
  return { sql: where.join(' AND '), args };
}

export function createCatalogRouter(ctx: AppContext, limits: Limiters) {
  const r = Router();
  const { db, storage, config } = ctx;

  const toItem = (b: ListRow): BeatListItem => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    bpm: b.bpm,
    keyRoot: b.key_root,
    keyMode: b.key_mode,
    genre: b.genre_id ? { id: b.genre_id, name: b.genre_name!, slug: b.genre_slug! } : null,
    tags: b.tags ? (JSON.parse(b.tags) as BeatListItem['tags']) : [],
    coverUrl: b.cover_key ? storage.publicUrl(b.cover_key) : null,
    previewUrl: b.preview_key ? storage.publicUrl(b.preview_key) : null,
    durationSeconds: b.duration_seconds,
    availability: b.availability,
    priceFromCents: b.availability === 'sold_exclusive' ? null : b.price_from,
    wavePeaks: b.waveform ? summarizePeaks(JSON.parse(b.waveform) as number[]) : null,
    isFeatured: bool(b.is_featured),
    publishedAt: b.published_at,
  });

  const cache = (seconds: number) => `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`;

  r.get('/beats', async (req, res) => {
    const q = parse(catalogQuerySchema, req.query);
    const where = buildWhere(q);
    const total = first<{ n: number }>(
      await db.execute({
        sql: `SELECT COUNT(*) AS n FROM beats b LEFT JOIN genres g ON g.id = b.genre_id WHERE ${where.sql}`,
        args: where.args,
      }),
    )!.n;
    const list = rows<ListRow>(
      await db.execute({
        sql: `${SELECT_LIST} WHERE ${where.sql} ORDER BY ${ORDER[q.sort]} LIMIT ? OFFSET ?`,
        args: [...where.args, q.pageSize, (q.page - 1) * q.pageSize],
      }),
    );
    res.set('Cache-Control', cache(15)).json({ items: list.map(toItem), page: q.page, pageSize: q.pageSize, total });
  });

  r.get('/beats/featured', async (_req, res) => {
    const list = rows<ListRow>(
      await db.execute(
        `${SELECT_LIST} WHERE b.status = 'published' AND b.is_featured = 1 AND b.availability != 'sold_exclusive'
         ORDER BY b.published_at DESC LIMIT 8`,
      ),
    );
    res.set('Cache-Control', cache(30)).json({ items: list.map(toItem) });
  });

  r.get('/beats/:slug', async (req, res) => {
    const slug = parse(slugSchema, req.params.slug);
    const b = first<ListRow>(
      await db.execute({ sql: `${SELECT_LIST} WHERE b.status = 'published' AND b.slug = ?`, args: [slug] }),
    );
    if (!b) throw notFound('Instrumental');

    const offers = rows<{
      license_id: string; name: string; slug: string; description: string; terms: string; is_exclusive: number;
      price_cents: number; file_types: string | null; max_streams: number | null; max_sales: number | null;
      max_music_videos: number | null; allows_broadcasting: number;
    }>(
      await db.execute({
        sql: `SELECT l.id AS license_id, l.name, l.slug, l.description, l.terms, l.is_exclusive, bl.price_cents,
                     l.max_streams, l.max_sales, l.max_music_videos, l.allows_broadcasting,
                     (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS file_types
              FROM beat_licenses bl JOIN licenses l ON l.id = bl.license_id
              WHERE bl.beat_id = ? AND bl.is_enabled = 1 AND l.is_active = 1
              ORDER BY l.sort_order, bl.price_cents`,
        args: [b.id],
      }),
    );

    const licenses: BeatLicenseOffer[] = offers.map((o) => ({
      licenseId: o.license_id,
      name: o.name,
      slug: o.slug,
      description: o.description,
      terms: o.terms,
      isExclusive: bool(o.is_exclusive),
      priceCents: o.price_cents,
      fileTypes: parseFileTypes(o.file_types),
      maxStreams: o.max_streams,
      maxSales: o.max_sales,
      maxMusicVideos: o.max_music_videos,
      allowsBroadcasting: bool(o.allows_broadcasting),
      purchasable: b.availability === 'available',
    }));

    const detail: BeatDetail = {
      ...toItem(b),
      description: b.description,
      waveform: b.waveform ? (JSON.parse(b.waveform) as number[]) : null,
      licenses,
      currency: config.commerce.currency,
      shareImageUrl: `${config.apiUrl}${shareImagePath('beats', b.slug, b.updated_at)}`,
    };
    res.set('Cache-Control', 'no-cache').json({ beat: detail });
  });

  /** Cuenta una reproducción (el cliente la envía tras unos segundos de escucha). Limitada por IP y beat. */
  r.post('/beats/:id/play', limits.play, async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const exists = first(
      await db.execute({ sql: "SELECT 1 FROM beats WHERE id = ? AND status = 'published'", args: [id] }),
    );
    if (!exists) throw notFound('Instrumental');
    await db.batch([
      { sql: 'UPDATE beats SET play_count = play_count + 1 WHERE id = ?', args: [id] },
      {
        sql: `INSERT INTO beat_play_stats (beat_id, day, plays) VALUES (?, ?, 1)
              ON CONFLICT(beat_id, day) DO UPDATE SET plays = plays + 1`,
        args: [id, todayUtc()],
      },
    ]);
    res.status(204).end();
  });

  return r;
}
