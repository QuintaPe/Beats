import { Router } from 'express';
import { idSchema, UPLOAD_RULES, uploadRequestSchema, type AssetKind, type UploadTicket } from '@beats/shared';
import type { AppContext } from '../../context.js';
import { first, rows, type Executor } from '../../db/client.js';
import { uuidv7 } from '../../lib/crypto.js';
import { notFound, unprocessable } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import { parse } from '../../lib/validation.js';
import type { BucketScope, Storage } from '../../services/storage.js';

/**
 * Subidas directas al almacenamiento (ADR-0005):
 * 1. POST /admin/uploads → la API registra el asset (`pending`) y devuelve una URL PUT prefirmada (15 min).
 * 2. El navegador sube el archivo directamente al bucket.
 * 3. POST /admin/uploads/:id/complete → la API comprueba con HEAD tamaño y tipo, y marca el asset `ready`.
 * Las claves de objeto las genera el servidor; el nombre original solo se guarda como metadato.
 */
const UPLOAD_URL_TTL = 15 * 60;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
};

/** Portadas: públicas (CDN). Audio original, stems y voice tag: privados. */
export const scopeForKind = (kind: AssetKind | 'preview'): BucketScope =>
  kind === 'cover' || kind === 'preview' ? 'public' : 'private';

export interface AssetRow {
  id: string;
  storage_bucket: BucketScope;
  storage_key: string;
  kind: AssetKind | 'preview' | 'document';
  mime_type: string;
  size_bytes: number;
  original_filename: string | null;
  status: 'pending' | 'ready' | 'deleted';
}

export async function findAsset(db: Executor, id: string) {
  return first<AssetRow>(await db.execute({ sql: 'SELECT * FROM media_assets WHERE id = ?', args: [id] }));
}

/** Borra objetos del almacenamiento sin bloquear la operación principal (los fallos solo se registran). */
export async function deleteAssetsBestEffort(ctx: { db: Executor; storage: Storage; logger: Logger }, ids: (string | null)[]) {
  for (const id of ids) {
    if (!id) continue;
    const a = await findAsset(ctx.db, id);
    if (!a || a.status === 'deleted') continue;
    try {
      await ctx.storage.delete(a.storage_bucket, a.storage_key);
      await ctx.db.execute({ sql: "UPDATE media_assets SET status = 'deleted' WHERE id = ?", args: [id] });
    } catch (err) {
      ctx.logger.error({ err, assetId: id }, 'No se pudo borrar un archivo del almacenamiento');
    }
  }
}

export function createUploadsRouter(ctx: AppContext) {
  const r = Router();
  const { db, storage } = ctx;

  r.post('/', async (req, res) => {
    const input = parse(uploadRequestSchema, req.body);
    const id = uuidv7();
    const scope = scopeForKind(input.kind);
    const key = `${input.kind}/${new Date().getUTCFullYear()}/${id}.${EXT[input.contentType] ?? 'bin'}`;
    await db.execute({
      sql: `INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, original_filename, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, scope, key, input.kind, input.contentType, input.size, input.filename, req.user?.id ?? null],
    });
    const uploadUrl = await storage.presignUpload({
      scope,
      key,
      contentType: input.contentType,
      expiresIn: UPLOAD_URL_TTL,
    });
    const ticket: UploadTicket = {
      assetId: id,
      uploadUrl,
      method: 'PUT',
      headers: { 'Content-Type': input.contentType },
      expiresInSeconds: UPLOAD_URL_TTL,
    };
    res.status(201).json(ticket);
  });

  r.post('/:id/complete', async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const asset = await findAsset(db, id);
    if (!asset || asset.status === 'deleted') throw notFound('Archivo');
    if (asset.status === 'ready') return void res.json({ assetId: id, status: 'ready' });

    const info = await storage.head(asset.storage_bucket, asset.storage_key);
    if (!info) throw unprocessable('UPLOAD_MISSING', 'El archivo todavía no se ha subido');

    const rule = UPLOAD_RULES[asset.kind as AssetKind];
    const problems: string[] = [];
    if (info.size !== asset.size_bytes) problems.push('el tamaño no coincide con el declarado');
    if (rule && info.size > rule.maxBytes) problems.push('supera el tamaño máximo');
    if (info.contentType && info.contentType.toLowerCase() !== asset.mime_type) problems.push('el tipo no coincide');
    if (problems.length) {
      await deleteAssetsBestEffort(ctx, [id]);
      throw unprocessable('UPLOAD_INVALID', `Archivo rechazado: ${problems.join(', ')}`);
    }

    await db.execute({ sql: "UPDATE media_assets SET status = 'ready' WHERE id = ?", args: [id] });
    res.json({ assetId: id, status: 'ready' });
  });

  return r;
}

/** Job: elimina subidas que nunca se completaron (más de 24 h en `pending`). */
export async function cleanupPendingUploads(ctx: AppContext) {
  const stale = rows<{ id: string }>(
    await ctx.db.execute({
      sql: "SELECT id FROM media_assets WHERE status = 'pending' AND created_at < ? LIMIT 100",
      args: [new Date(Date.now() - 86_400_000).toISOString()],
    }),
  );
  await deleteAssetsBestEffort(ctx, stale.map((s) => s.id));
  return stale.length;
}
