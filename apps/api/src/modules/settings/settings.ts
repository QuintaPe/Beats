import { Router } from 'express';
import { assignAssetSchema, siteSettingsSchema, siteSettingsUpdateSchema, type SiteSettings } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { rows, first, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { unprocessable } from '../../lib/errors.js';
import { nowIso } from '../../lib/time.js';
import { parse, parsePatch } from '../../lib/validation.js';
import { siteImagePath } from '../seo/siteImage.js';

/**
 * Ajustes editables del sitio (`site_settings`, clave → JSON).
 * Claves públicas: las de `siteSettingsSchema`. Claves internas: `voiceTagAssetId`.
 */
const PUBLIC_KEYS = Object.keys(siteSettingsSchema.shape) as (keyof SiteSettings)[];

export const settingsRepository = {
  async getPublic(db: Executor): Promise<SiteSettings> {
    const stored = rows<{ key: string; value: string }>(await db.execute('SELECT key, value FROM site_settings'));
    const raw: Record<string, unknown> = {};
    for (const { key, value } of stored) if ((PUBLIC_KEYS as string[]).includes(key)) raw[key] = JSON.parse(value);
    // Valores guardados inválidos (p. ej. tras cambiar una regla) vuelven al valor por defecto en vez de romper.
    const parsed = siteSettingsSchema.safeParse(raw);
    return parsed.success ? parsed.data : siteSettingsSchema.parse({});
  },

  async getValue<T>(db: Executor, key: string): Promise<T | null> {
    const r = first<{ value: string }>(
      await db.execute({ sql: 'SELECT value FROM site_settings WHERE key = ?', args: [key] }),
    );
    return r ? (JSON.parse(r.value) as T) : null;
  },

  async setValues(db: Executor, values: Record<string, unknown>) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      await db.execute({
        sql: `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        args: [key, JSON.stringify(value), nowIso()],
      });
    }
  },
};

export const VOICE_TAG_KEY = 'voiceTagAssetId';

export function createPublicSettingsRouter(ctx: AppContext) {
  const r = Router();
  r.get('/settings', async (_req, res) => {
    // no-cache: el navegador revalida con ETag (304 si no ha cambiado), así un cambio del panel se ve al momento.
    // `shareImageUrl`: la imagen general para redes (ADR-0016), que usan la portada y las páginas sin imagen propia.
    const settings = await settingsRepository.getPublic(ctx.db);
    const shareImageUrl = `${ctx.config.apiUrl}${await siteImagePath(ctx.db, settings.producerName)}`;
    res.set('Cache-Control', 'no-cache').json({ settings, shareImageUrl });
  });
  return r;
}

export function createAdminSettingsRouter(ctx: AppContext) {
  const r = Router();
  const { db } = ctx;

  r.get('/', async (_req, res) => {
    const settings = await settingsRepository.getPublic(db);
    const voiceTagAssetId = await settingsRepository.getValue<string>(db, VOICE_TAG_KEY);
    const voiceTag = voiceTagAssetId
      ? first<{ id: string; original_filename: string | null; size_bytes: number }>(
          await db.execute({
            sql: 'SELECT id, original_filename, size_bytes FROM media_assets WHERE id = ?',
            args: [voiceTagAssetId],
          }),
        )
      : undefined;
    res.json({
      settings,
      voiceTag: voiceTag
        ? { assetId: voiceTag.id, filename: voiceTag.original_filename, sizeBytes: voiceTag.size_bytes }
        : null,
    });
  });

  r.put('/', async (req, res) => {
    const patch = parsePatch(siteSettingsUpdateSchema, req.body);
    await db.tx(async (tx) => {
      await settingsRepository.setValues(tx, patch);
      await audit(tx, { actorId: req.user?.id, action: 'settings.update', entity: 'site_settings', data: Object.keys(patch) });
    });
    res.json({ settings: await settingsRepository.getPublic(db) });
  });

  r.put('/voice-tag', async (req, res) => {
    const { assetId } = parse(assignAssetSchema, req.body);
    const asset = first<{ kind: string; status: string }>(
      await db.execute({ sql: 'SELECT kind, status FROM media_assets WHERE id = ?', args: [assetId] }),
    );
    if (!asset || asset.kind !== 'voice_tag' || asset.status !== 'ready') {
      throw unprocessable('INVALID_ASSET', 'El archivo no es un voice tag subido correctamente');
    }
    await db.tx(async (tx) => {
      await settingsRepository.setValues(tx, { [VOICE_TAG_KEY]: assetId });
      await audit(tx, { actorId: req.user?.id, action: 'settings.voice_tag', entity: 'media_assets', entityId: assetId });
    });
    res.status(204).end();
  });

  return r;
}
