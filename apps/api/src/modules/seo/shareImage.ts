import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Router } from 'express';
import { formatKey, formatMoney, PRODUCT_TYPE_LABELS, slugSchema, type KeyMode, type KeyRoot, type ProductType } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { first } from '../../db/client.js';
import type { Limiters } from '../../middleware/rateLimit.js';
import { runFfmpeg } from '../../services/audio.js';
import { renderShareImage, renderSiteImage, type Picture, type ShareImageInput } from '../../services/shareImage.js';
import { settingsRepository } from '../settings/settings.js';
import { latestCovers, siteImageVersion } from './siteImage.js';
import { DESIGN_VERSION } from './version.js';

/**
 * Imágenes para compartir (Open Graph) de beats y productos publicados (ADR-0016):
 *   GET /api/v1/og/beats/:slug.jpg · GET /api/v1/og/products/:slug.jpg
 *   GET /api/v1/og/site.jpg: la imagen general de la web (`siteImage.ts`)
 * Sin sesión ni CSRF (las piden los rastreadores de WhatsApp, Instagram, X…). La URL lleva `?v=` con la versión del
 * contenido (`shareVersion`): si el beat cambia, cambia la URL y los rastreadores piden la nueva. Se cachean un día
 * en HTTP y, en memoria, los últimos renders (cada uno cuesta unos cientos de ms de CPU).
 */
const CACHE_MAX = 64;
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}$/;


/** Versión corta para la URL de la imagen: cambia cuando cambia el contenido (fecha de edición del registro) o el diseño. */
export const shareVersion = (updatedAt: string) =>
  createHash('sha1').update(`${updatedAt}:${DESIGN_VERSION}`).digest('hex').slice(0, 10);

/**
 * Se sirve en JPEG: con la portada dentro, el PNG pasa de 300 KB y WhatsApp descarta las vistas previas que superan ese
 * tamaño (comprobado el 2026-12-14: pedía la imagen y no la mostraba).
 */
export const shareImagePath = (kind: 'beats' | 'products', slug: string, updatedAt: string) =>
  `/api/v1/og/${kind}/${slug}.jpg?v=${shareVersion(updatedAt)}`;

/** Lema de la imagen general: el mismo título que la portada de la web. */
const SITE_TAGLINE = 'Servicios musicales y producción';

/** «ritual.jpg» → «ritual»; sin la extensión `.jpg`, nada (el slug no valida). */
const fileSlug = (file: string) => (file.endsWith('.jpg') ? file.slice(0, -4) : '');

/** Crea una carpeta temporal para `fn` y la borra al terminar, vaya bien o mal. */
async function inTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'beats-og-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function createShareImageRouter(ctx: AppContext, limits: Limiters) {
  const { db, storage, config, logger } = ctx;
  const cache = new Map<string, { data: Buffer; type: string }>();
  const remember = (key: string, png: { data: Buffer; type: string }) => {
    cache.delete(key);
    cache.set(key, png);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  };

  /**
   * Portadas (JPEG, WebP, AVIF…) → en una sola pasada de ffmpeg, cada una en cuadrado de `size` px y el fondo: todas en
   * fila, a 1200×630 y muy difuminadas. Las que no se pueden leer se omiten; sin ninguna, ni portadas ni fondo.
   */
  async function coverPictures(keys: (string | null)[], size: number, blur: number): Promise<{ covers: Picture[]; background: Picture | null }> {
    const none = { covers: [], background: null };
    try {
      return await inTempDir(async (dir) => {
        const srcs: string[] = [];
        for (const [i, key] of keys.entries()) {
          if (!key || !SAFE_KEY.test(key) || key.includes('..')) continue;
          const src = join(dir, `src-${i}`);
          try {
            await storage.download('public', key, src);
            srcs.push(src);
          } catch (err) {
            logger.warn({ err, key }, 'Imagen para redes sin una portada');
          }
        }
        if (!srcs.length) return none;
        const squares = srcs.map((_, i) => `[${i}:v]scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size},split=2[s${i}][t${i}]`);
        const row = srcs.length > 1 ? `${srcs.map((_, i) => `[t${i}]`).join('')}hstack=inputs=${srcs.length}[row]` : '[t0]null[row]';
        const bg = `[row]scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630,gblur=sigma=${blur}[bg]`;
        await runFfmpeg(config.ffmpegPath, [
          '-hide_banner', '-loglevel', 'error', '-y',
          ...srcs.flatMap((s) => ['-i', s]),
          '-filter_complex', [...squares, row, bg].join(';'),
          ...srcs.flatMap((_, i) => ['-map', `[s${i}]`, '-frames:v', '1', '-q:v', '3', join(dir, `sq-${i}.jpg`)]),
          '-map', '[bg]', '-frames:v', '1', '-q:v', '4', join(dir, 'bg.jpg'),
        ]);
        const jpeg = async (file: string): Promise<Picture> => ({ data: await readFile(join(dir, file)), mime: 'image/jpeg' });
        return { covers: await Promise.all(srcs.map((_, i) => jpeg(`sq-${i}.jpg`))), background: await jpeg('bg.jpg') };
      });
    } catch (err) {
      logger.warn({ err }, 'Imagen para redes sin portadas');
      return none;
    }
  }

  /** La portada de un beat o producto, cuadrada de 600 px, y su fondo. Sin ella: fondo oscuro y la «M». */
  async function coverImages(key: string | null): Promise<Pick<ShareImageInput, 'cover' | 'background'>> {
    const { covers, background } = await coverPictures([key], 600, 45);
    return covers[0] ? { cover: covers[0], background } : {};
  }

  const siteName = async () => (await settingsRepository.getPublic(db)).producerName;

  /** PNG de resvg → JPEG con ffmpeg (calidad alta, una fracción del peso). Si falla, se sirve el PNG. */
  async function toJpeg(png: Buffer): Promise<{ data: Buffer; type: string }> {
    try {
      return await inTempDir(async (dir) => {
        const src = join(dir, 'share.png');
        const out = join(dir, 'share.jpg');
        await writeFile(src, png);
        await runFfmpeg(config.ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-q:v', '3', '-frames:v', '1', out]);
        return { data: await readFile(out), type: 'image/jpeg' };
      });
    } catch (err) {
      logger.warn({ err }, 'Imagen para redes en PNG: no se pudo convertir a JPEG');
      return { data: png, type: 'image/png' };
    }
  }

  async function send(res: import('express').Response, cacheKey: string, build: () => Promise<Buffer>) {
    let img = cache.get(cacheKey);
    if (!img) {
      img = await toJpeg(await build());
      remember(cacheKey, img);
    }
    res
      .set('Content-Type', img.type)
      .set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(img.data);
  }

  const r = Router();
  r.use(limits.shareImage);

  r.get('/beats/:file', async (req, res) => {
    const slug = slugSchema.safeParse(fileSlug(String(req.params.file)));
    if (!slug.success) return void res.status(404).end();
    const b = first<{
      title: string; bpm: number; key_root: KeyRoot | null; key_mode: KeyMode | null;
      genre: string | null; cover_key: string | null; updated_at: string; price_from: number | null;
    }>(
      await db.execute({
        sql: `SELECT b.title, b.bpm, b.key_root, b.key_mode, b.updated_at, g.name AS genre, c.storage_key AS cover_key,
                (SELECT MIN(bl.price_cents) FROM beat_licenses bl JOIN licenses l ON l.id = bl.license_id
                  WHERE bl.beat_id = b.id AND bl.is_enabled = 1 AND l.is_active = 1) AS price_from
              FROM beats b LEFT JOIN genres g ON g.id = b.genre_id LEFT JOIN media_assets c ON c.id = b.cover_asset_id
              WHERE b.slug = ? AND b.status = 'published'`,
        args: [slug.data],
      }),
    );
    if (!b) return void res.status(404).set('Cache-Control', 'no-store').end();
    await send(res, `beat:${slug.data}:${b.updated_at}:${b.price_from}`, async () => {
      const key = formatKey(b.key_root, b.key_mode);
      return renderShareImage({
        siteName: await siteName(),
        title: b.title,
        meta: [`${b.bpm} BPM`, ...(key ? [key] : []), ...(b.genre ? [b.genre] : [])],
        price: b.price_from !== null ? `desde ${formatMoney(b.price_from, config.commerce.currency)}` : null,
        ...(await coverImages(b.cover_key)),
      });
    });
  });

  r.get('/products/:file', async (req, res) => {
    const slug = slugSchema.safeParse(fileSlug(String(req.params.file)));
    if (!slug.success) return void res.status(404).end();
    const p = first<{ title: string; type: ProductType; price_cents: number; delivery_format: string; cover_key: string | null; updated_at: string }>(
      await db.execute({
        sql: `SELECT p.title, p.type, p.price_cents, p.delivery_format, p.updated_at, c.storage_key AS cover_key
              FROM products p LEFT JOIN media_assets c ON c.id = p.cover_asset_id
              WHERE p.slug = ? AND p.status = 'published'`,
        args: [slug.data],
      }),
    );
    if (!p) return void res.status(404).set('Cache-Control', 'no-store').end();
    await send(res, `product:${slug.data}:${p.updated_at}`, async () =>
      renderShareImage({
        siteName: await siteName(),
        title: p.title,
        meta: [PRODUCT_TYPE_LABELS[p.type], p.delivery_format || 'Descarga digital'],
        price: formatMoney(p.price_cents, config.commerce.currency),
        ...(await coverImages(p.cover_key)),
      }),
    );
  });

  // Sin `?v=` obligatorio: la URL vieja sirve siempre la imagen actual (la versión solo fuerza a las redes a pedirla).
  r.get('/site.jpg', async (_req, res) => {
    const name = await siteName();
    const covers = await latestCovers(db);
    await send(res, `site:${siteImageVersion(name, covers)}`, async () =>
      renderSiteImage({ siteName: name, tagline: SITE_TAGLINE, ...(await coverPictures(covers.map((c) => c.coverKey), 300, 40)) }),
    );
  });

  return r;
}
