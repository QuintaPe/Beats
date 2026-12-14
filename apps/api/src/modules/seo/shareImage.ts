import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import { formatKey, PRODUCT_TYPE_LABELS, slugSchema, summarizePeaks, type KeyMode, type KeyRoot, type ProductType } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { first } from '../../db/client.js';
import { formatMoney } from '../../emails/layout.js';
import type { Limiters } from '../../middleware/rateLimit.js';
import { renderShareImage, type ShareImageInput } from '../../services/shareImage.js';
import { settingsRepository } from '../settings/settings.js';

/**
 * Imágenes para compartir (Open Graph) de beats y productos publicados (ADR-0016):
 *   GET /api/v1/og/beats/:slug.jpg · GET /api/v1/og/products/:slug.jpg (también `.png`, URL antiguas)
 * Sin sesión ni CSRF (las piden los rastreadores de WhatsApp, Instagram, X…). La URL lleva `?v=` con la versión del
 * contenido (`shareVersion`): si el beat cambia, cambia la URL y los rastreadores piden la nueva. Se cachean un día
 * en HTTP y, en memoria, los últimos renders (cada uno cuesta unos cientos de ms de CPU).
 */
const CACHE_MAX = 64;
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}$/;

/** Versión corta para la URL de la imagen: cambia cuando cambia el contenido (fecha de edición del registro). */
export const shareVersion = (updatedAt: string) => createHash('sha1').update(updatedAt).digest('hex').slice(0, 10);

/**
 * Se sirve en JPEG: con la portada dentro, el PNG pasa de 300 KB y WhatsApp descarta las vistas previas que superan ese
 * tamaño (comprobado el 2026-12-14: pedía la imagen y no la mostraba). Las URL antiguas en `.png` siguen funcionando.
 */
export const shareImagePath = (kind: 'beats' | 'products', slug: string, updatedAt: string) =>
  `/api/v1/og/${kind}/${slug}.jpg?v=${shareVersion(updatedAt)}`;

const fileSlug = (file: string) => file.replace(/\.(png|jpg)$/, '');

function runFfmpeg(bin: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (c: Buffer) => (err = (err + c.toString()).slice(-1000)));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err}`))));
  });
}

export function createShareImageRouter(ctx: AppContext, limits: Limiters) {
  const { db, storage, config, logger } = ctx;
  const cache = new Map<string, { data: Buffer; type: string }>();
  const remember = (key: string, png: { data: Buffer; type: string }) => {
    cache.delete(key);
    cache.set(key, png);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  };

  /** Portada (JPEG, WebP, AVIF…) → JPEG cuadrado de 600 px con ffmpeg. Sin portada o si falla: la imagen sin ella. */
  async function coverJpeg(key: string | null): Promise<ShareImageInput['cover']> {
    if (!key || !SAFE_KEY.test(key) || key.includes('..')) return null;
    const dir = await mkdtemp(join(tmpdir(), 'beats-og-'));
    try {
      const src = join(dir, 'cover');
      const out = join(dir, 'cover.jpg');
      await storage.download('public', key, src);
      await runFfmpeg(config.ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vf', 'scale=600:600:force_original_aspect_ratio=increase,crop=600:600', '-frames:v', '1', '-q:v', '3', out]);
      return { data: await readFile(out), mime: 'image/jpeg' };
    } catch (err) {
      logger.warn({ err, key }, 'Imagen para redes sin portada');
      return null;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const host = new URL(config.appUrl).host;
  const siteName = async () => (await settingsRepository.getPublic(db)).producerName;

  /** PNG de resvg → JPEG con ffmpeg (calidad alta, una fracción del peso). Si falla, se sirve el PNG. */
  async function toJpeg(png: Buffer): Promise<{ data: Buffer; type: string }> {
    const dir = await mkdtemp(join(tmpdir(), 'beats-og-'));
    try {
      const src = join(dir, 'share.png');
      const out = join(dir, 'share.jpg');
      await writeFile(src, png);
      await runFfmpeg(config.ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-q:v', '3', '-frames:v', '1', out]);
      return { data: await readFile(out), type: 'image/jpeg' };
    } catch (err) {
      logger.warn({ err }, 'Imagen para redes en PNG: no se pudo convertir a JPEG');
      return { data: png, type: 'image/png' };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async function send(res: import('express').Response, cacheKey: string, build: () => Promise<ShareImageInput>) {
    let img = cache.get(cacheKey);
    if (!img) {
      img = await toJpeg(await renderShareImage(await build()));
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
      title: string; bpm: number; key_root: KeyRoot | null; key_mode: KeyMode | null; waveform: string | null;
      genre: string | null; cover_key: string | null; updated_at: string; price_from: number | null;
    }>(
      await db.execute({
        sql: `SELECT b.title, b.bpm, b.key_root, b.key_mode, b.waveform, b.updated_at, g.name AS genre, c.storage_key AS cover_key,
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
      return {
        siteName: await siteName(),
        host,
        kind: 'Beat',
        title: b.title,
        specs: [
          { label: 'BPM', value: String(b.bpm) },
          ...(key ? [{ label: 'Tono', value: key }] : []),
          ...(b.genre ? [{ label: 'Género', value: b.genre }] : []),
        ],
        peaks: b.waveform ? summarizePeaks(JSON.parse(b.waveform) as number[]) : null,
        footer: b.price_from !== null ? `Licencias desde ${formatMoney(b.price_from, config.commerce.currency)}` : 'Escucha la preview',
        cover: await coverJpeg(b.cover_key),
      };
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
    await send(res, `product:${slug.data}:${p.updated_at}`, async () => ({
      siteName: await siteName(),
      host,
      kind: PRODUCT_TYPE_LABELS[p.type],
      title: p.title,
      specs: [
        { label: 'Precio', value: formatMoney(p.price_cents, config.commerce.currency) },
        { label: 'Formato', value: p.delivery_format || 'Descarga digital' },
      ],
      footer: 'Descarga inmediata tras el pago',
      cover: await coverJpeg(p.cover_key),
    }));
  });

  return r;
}
