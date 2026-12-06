import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FILE_TYPE_LABELS,
  FILE_TYPE_MIME,
  type BeatCreateInput,
  type BeatLicensesInput,
  type BeatUpdateInput,
  type FileType,
  type PreviewGenerateInput,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { bool, first, rows, type Executor } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { uuidv7 } from '../../lib/crypto.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import { nowIso } from '../../lib/time.js';
import { uniqueSlug } from '../../lib/uniqueSlug.js';
import { parseFileTypes } from '../licenses/licenses.repository.js';
import { VOICE_TAG_KEY, settingsRepository } from '../settings/settings.js';
import { deleteAssetsBestEffort, findAsset } from '../uploads/uploads.js';
import { beatsRepository as repo, toAdminBeat, type BeatRow } from './beats.repository.js';

type Actor = string | undefined;

export function createBeatsService(ctx: AppContext) {
  const { db, storage, logger, audio } = ctx;

  async function load(exec: Executor, id: string): Promise<BeatRow> {
    const b = await repo.findById(exec, id);
    if (!b) throw notFound('Instrumental');
    return b;
  }

  async function assertRefs(exec: Executor, i: { genreId?: string | null; tagIds?: string[] }) {
    if (i.genreId && !first(await exec.execute({ sql: 'SELECT 1 FROM genres WHERE id = ?', args: [i.genreId] }))) {
      throw unprocessable('INVALID_GENRE', 'El género no existe');
    }
    if (i.tagIds?.length) {
      const found = first<{ n: number }>(
        await exec.execute({
          sql: `SELECT COUNT(*) AS n FROM tags WHERE id IN (${i.tagIds.map(() => '?').join(',')})`,
          args: i.tagIds,
        }),
      )!.n;
      if (found !== i.tagIds.length) throw unprocessable('INVALID_TAG', 'Alguna etiqueta no existe');
    }
  }

  /**
   * Requisitos para que un beat esté publicado (comprobados al publicar y tras cualquier cambio
   * que pueda romperlos mientras está publicado).
   */
  async function publishProblems(exec: Executor, b: BeatRow): Promise<string[]> {
    const problems: string[] = [];
    if (!b.cover_asset_id) problems.push('Falta la portada');
    if (b.preview_status !== 'ready' || !b.preview_asset_id) problems.push('Falta generar la preview');
    const files = new Set((await repo.files(exec, b.id)).map((f) => f.file_type));
    const offers = (await repo.licenses(exec, b.id)).filter((l) => bool(l.is_enabled) && bool(l.is_active));
    if (!offers.length) problems.push('Debe ofrecer al menos una licencia activa');
    for (const l of offers) {
      const missing = parseFileTypes(l.file_types).filter((ft) => !files.has(ft));
      if (missing.length) {
        problems.push(`La licencia "${l.name}" necesita: ${missing.map((m) => FILE_TYPE_LABELS[m]).join(', ')}`);
      }
    }
    return problems;
  }

  async function assertStillPublishable(exec: Executor, id: string) {
    const b = await load(exec, id);
    if (b.status !== 'published') return;
    const problems = await publishProblems(exec, b);
    if (problems.length) {
      throw conflict('BREAKS_PUBLISHED', 'El cambio dejaría el beat publicado en un estado no válido', problems);
    }
  }

  // ── Cola de previews: una generación a la vez para no saturar CPU ──
  let previewChain: Promise<void> = Promise.resolve();
  const running = new Set<Promise<void>>();

  async function runPreviewJob(beatId: string, opts: PreviewGenerateInput) {
    const dir = await mkdtemp(join(tmpdir(), 'beats-preview-'));
    try {
      const files = await repo.files(db, beatId);
      const source = files.find((f) => f.file_type === 'wav') ?? files.find((f) => f.file_type === 'mp3');
      const tagId = await settingsRepository.getValue<string>(db, VOICE_TAG_KEY);
      const tag = tagId ? await findAsset(db, tagId) : undefined;
      if (!source) throw new Error('El beat no tiene archivo WAV ni MP3');
      if (!tag || tag.status !== 'ready') throw new Error('No hay voice tag configurado');

      const srcPath = join(dir, 'source');
      const tagPath = join(dir, 'tag');
      const outPath = join(dir, 'preview.mp3');
      await storage.download('private', source.storage_key, srcPath);
      await storage.download(tag.storage_bucket, tag.storage_key, tagPath);

      const original = await audio.analyze(srcPath);
      if (opts.startSeconds >= original.durationSeconds) {
        throw new Error(`El inicio (${opts.startSeconds}s) supera la duración del beat (${original.durationSeconds}s)`);
      }
      await audio.generatePreview({ sourcePath: srcPath, tagPath, outputPath: outPath, ...opts });
      const preview = await audio.analyze(outPath);

      const assetId = uuidv7();
      const key = `preview/${beatId}/${assetId}.mp3`;
      await storage.upload('public', key, outPath, 'audio/mpeg');
      const { size } = await stat(outPath);

      const previous = await db.tx(async (tx) => {
        await tx.execute({
          sql: `INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, original_filename, status)
                VALUES (?, 'public', ?, 'preview', 'audio/mpeg', ?, 'preview.mp3', 'ready')`,
          args: [assetId, key, size],
        });
        const prev = (await repo.findById(tx, beatId))?.preview_asset_id ?? null;
        await tx.execute({
          sql: `UPDATE beats SET preview_asset_id = ?, preview_status = 'ready', preview_error = NULL, waveform = ?,
                  duration_seconds = ?, updated_at = ? WHERE id = ?`,
          args: [assetId, JSON.stringify(preview.peaks), original.durationSeconds, nowIso(), beatId],
        });
        return prev;
      });
      await deleteAssetsBestEffort(ctx, [previous]);
      logger.info({ beatId }, 'Preview generada');
    } catch (err) {
      logger.error({ err, beatId }, 'Error generando preview');
      await db.execute({
        sql: `UPDATE beats SET preview_status = 'failed', preview_error = ?, updated_at = ? WHERE id = ?`,
        args: [(err as Error).message.slice(0, 300), nowIso(), beatId],
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  return {
    async get(id: string) {
      return toAdminBeat(db, storage, await load(db, id));
    },

    async list(q: { page: number; pageSize: number; q?: string; status?: string }) {
      const { items, total } = await repo.list(db, q);
      return {
        items: await Promise.all(items.map((b) => toAdminBeat(db, storage, b))),
        page: q.page,
        pageSize: q.pageSize,
        total,
      };
    },

    async create(input: BeatCreateInput, actor: Actor) {
      const id = uuidv7();
      await db.tx(async (tx) => {
        await assertRefs(tx, input);
        const slug = input.slug ?? (await uniqueSlug(tx, 'beats', input.title));
        await repo.insert(tx, id, slug, input);
        await repo.setTags(tx, id, input.tagIds);
        // Se ofrecen por defecto todas las licencias activas a su precio por defecto (editable después).
        const active = rows<{ id: string; default_price_cents: number }>(
          await tx.execute('SELECT id, default_price_cents FROM licenses WHERE is_active = 1'),
        );
        for (const l of active) {
          await tx.execute({
            sql: 'INSERT INTO beat_licenses (id, beat_id, license_id, price_cents, is_enabled) VALUES (?, ?, ?, ?, 1)',
            args: [uuidv7(), id, l.id, l.default_price_cents],
          });
        }
        await audit(tx, { actorId: actor, action: 'beat.create', entity: 'beats', entityId: id, data: input });
      });
      return this.get(id);
    },

    async update(id: string, patch: BeatUpdateInput, actor: Actor) {
      await db.tx(async (tx) => {
        const b = await load(tx, id);
        await assertRefs(tx, patch);
        const slug = patch.slug ?? b.slug;
        if (patch.slug && patch.slug !== b.slug && b.status === 'published') {
          // Cambiar el slug de un beat publicado rompe enlaces y SEO: se permite, pero queda auditado.
          logger.warn({ beatId: id, from: b.slug, to: patch.slug }, 'Cambio de slug en beat publicado');
        }
        await repo.update(tx, id, {
          slug,
          title: patch.title ?? b.title,
          description: patch.description !== undefined ? patch.description : b.description,
          genreId: patch.genreId !== undefined ? patch.genreId : b.genre_id,
          bpm: patch.bpm ?? b.bpm,
          keyRoot: patch.keyRoot !== undefined ? patch.keyRoot : b.key_root,
          keyMode: patch.keyMode !== undefined ? patch.keyMode : b.key_mode,
          tagIds: [],
          isFeatured: patch.isFeatured ?? bool(b.is_featured),
        });
        if (patch.tagIds) await repo.setTags(tx, id, patch.tagIds);
        await audit(tx, { actorId: actor, action: 'beat.update', entity: 'beats', entityId: id, data: patch });
      });
      return this.get(id);
    },

    async setLicenses(id: string, input: BeatLicensesInput, actor: Actor) {
      await db.tx(async (tx) => {
        await load(tx, id);
        const ids = input.licenses.map((l) => l.licenseId);
        if (ids.length) {
          const found = first<{ n: number }>(
            await tx.execute({
              sql: `SELECT COUNT(*) AS n FROM licenses WHERE id IN (${ids.map(() => '?').join(',')})`,
              args: ids,
            }),
          )!.n;
          if (found !== ids.length) throw unprocessable('INVALID_LICENSE', 'Alguna licencia no existe');
        }
        await tx.execute({
          sql: `DELETE FROM beat_licenses WHERE beat_id = ? AND license_id NOT IN (${ids.map(() => '?').join(',') || "''"})`,
          args: [id, ...ids],
        });
        for (const l of input.licenses) {
          await tx.execute({
            sql: `INSERT INTO beat_licenses (id, beat_id, license_id, price_cents, is_enabled) VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(beat_id, license_id) DO UPDATE SET price_cents = excluded.price_cents, is_enabled = excluded.is_enabled`,
            args: [uuidv7(), id, l.licenseId, l.priceCents, l.isEnabled ? 1 : 0],
          });
        }
        await assertStillPublishable(tx, id);
        await audit(tx, { actorId: actor, action: 'beat.licenses', entity: 'beats', entityId: id, data: input });
      });
      return this.get(id);
    },

    async setFile(id: string, fileType: FileType, assetId: string, actor: Actor) {
      const replaced = await db.tx(async (tx) => {
        await load(tx, id);
        const asset = await findAsset(tx, assetId);
        const expectedKind = fileType === 'stems' ? 'stems' : 'audio';
        if (!asset || asset.status !== 'ready' || asset.kind !== expectedKind || !FILE_TYPE_MIME[fileType].includes(asset.mime_type)) {
          throw unprocessable('INVALID_ASSET', `El archivo no es un ${FILE_TYPE_LABELS[fileType]} válido`);
        }
        const inUse = first(
          await tx.execute({ sql: 'SELECT 1 FROM beat_files WHERE asset_id = ? AND beat_id != ?', args: [assetId, id] }),
        );
        if (inUse) throw conflict('ASSET_IN_USE', 'Ese archivo ya está asignado a otro beat');
        const prev = first<{ asset_id: string }>(
          await tx.execute({ sql: 'SELECT asset_id FROM beat_files WHERE beat_id = ? AND file_type = ?', args: [id, fileType] }),
        );
        await tx.execute({
          sql: `INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, ?)
                ON CONFLICT(beat_id, file_type) DO UPDATE SET asset_id = excluded.asset_id`,
          args: [uuidv7(), id, assetId, fileType],
        });
        await audit(tx, { actorId: actor, action: 'beat.file.set', entity: 'beats', entityId: id, data: { fileType, assetId } });
        return prev?.asset_id ?? null;
      });
      // Las descargas siempre sirven el archivo vigente en beat_files, así que el anterior ya no se necesita.
      if (replaced && replaced !== assetId) await deleteAssetsBestEffort(ctx, [replaced]);
      return this.get(id);
    },

    async removeFile(id: string, fileType: FileType, actor: Actor) {
      const removed = await db.tx(async (tx) => {
        const row = first<{ asset_id: string }>(
          await tx.execute({ sql: 'SELECT asset_id FROM beat_files WHERE beat_id = ? AND file_type = ?', args: [id, fileType] }),
        );
        if (!row) throw notFound('Archivo');
        const sold = first(
          await tx.execute({
            sql: `SELECT 1 FROM order_items oi JOIN license_grants g ON g.order_item_id = oi.id
                  WHERE oi.beat_id = ? AND g.status = 'active' AND oi.file_types LIKE ?`,
            args: [id, `%"${fileType}"%`],
          }),
        );
        if (sold) throw conflict('FILE_SOLD', 'Hay licencias vendidas que incluyen este archivo. Sustitúyelo en lugar de eliminarlo.');
        await tx.execute({ sql: 'DELETE FROM beat_files WHERE beat_id = ? AND file_type = ?', args: [id, fileType] });
        await assertStillPublishable(tx, id);
        await audit(tx, { actorId: actor, action: 'beat.file.remove', entity: 'beats', entityId: id, data: { fileType } });
        return row.asset_id;
      });
      await deleteAssetsBestEffort(ctx, [removed]);
      return this.get(id);
    },

    async setCover(id: string, assetId: string, actor: Actor) {
      const previous = await db.tx(async (tx) => {
        const b = await load(tx, id);
        const asset = await findAsset(tx, assetId);
        if (!asset || asset.status !== 'ready' || asset.kind !== 'cover') {
          throw unprocessable('INVALID_ASSET', 'El archivo no es una portada válida');
        }
        await tx.execute({ sql: 'UPDATE beats SET cover_asset_id = ?, updated_at = ? WHERE id = ?', args: [assetId, nowIso(), id] });
        await audit(tx, { actorId: actor, action: 'beat.cover', entity: 'beats', entityId: id, data: { assetId } });
        return b.cover_asset_id;
      });
      if (previous && previous !== assetId) await deleteAssetsBestEffort(ctx, [previous]);
      return this.get(id);
    },

    /** Marca la preview como "processing" y la genera en segundo plano (202). */
    async requestPreview(id: string, opts: PreviewGenerateInput, actor: Actor) {
      await db.tx(async (tx) => {
        const b = await load(tx, id);
        if (b.preview_status === 'processing') throw conflict('PREVIEW_IN_PROGRESS', 'Ya se está generando la preview');
        const files = await repo.files(tx, id);
        if (!files.some((f) => f.file_type === 'wav' || f.file_type === 'mp3')) {
          throw unprocessable('NO_SOURCE_AUDIO', 'Sube primero el archivo WAV o MP3 del beat');
        }
        const tagId = await settingsRepository.getValue<string>(tx, VOICE_TAG_KEY);
        if (!tagId) throw unprocessable('NO_VOICE_TAG', 'Configura primero el voice tag en Ajustes');
        await tx.execute({
          sql: `UPDATE beats SET preview_status = 'processing', preview_error = NULL, updated_at = ? WHERE id = ?`,
          args: [nowIso(), id],
        });
        await audit(tx, { actorId: actor, action: 'beat.preview', entity: 'beats', entityId: id, data: opts });
      });
      const job = (previewChain = previewChain.then(() => runPreviewJob(id, opts)));
      running.add(job);
      void job.finally(() => running.delete(job));
      return this.get(id);
    },

    /** Espera a que terminen las previews en curso (cierre ordenado y pruebas). */
    async idle() {
      while (running.size) await Promise.allSettled([...running]);
    },

    /** Al arrancar: las previews que quedaron a medias por un reinicio se marcan como fallidas. */
    async recoverInterruptedPreviews() {
      const r = await db.execute({
        sql: `UPDATE beats SET preview_status = 'failed', preview_error = 'Generación interrumpida por un reinicio. Vuelve a intentarlo.'
              WHERE preview_status = 'processing'`,
        args: [],
      });
      if (r.rowsAffected) logger.warn({ count: r.rowsAffected }, 'Previews interrumpidas marcadas como fallidas');
    },

    async publish(id: string, actor: Actor) {
      await db.tx(async (tx) => {
        const b = await load(tx, id);
        if (b.status === 'published') return;
        const problems = await publishProblems(tx, b);
        if (problems.length) throw unprocessable('NOT_PUBLISHABLE', 'El beat no se puede publicar todavía', problems);
        await repo.setStatus(tx, id, 'published');
        await audit(tx, { actorId: actor, action: 'beat.publish', entity: 'beats', entityId: id });
      });
      return this.get(id);
    },

    async unpublish(id: string, actor: Actor) {
      await db.tx(async (tx) => {
        const b = await load(tx, id);
        if (b.availability === 'reserved') {
          throw conflict('BEAT_RESERVED', 'Hay un pago en curso para este beat. Espera a que termine.');
        }
        await repo.setStatus(tx, id, 'draft');
        await audit(tx, { actorId: actor, action: 'beat.unpublish', entity: 'beats', entityId: id });
      });
      return this.get(id);
    },

    /** Archivado: sale del catálogo, conserva el historial y las descargas de quienes ya compraron. */
    async archive(id: string, actor: Actor) {
      await db.tx(async (tx) => {
        const b = await load(tx, id);
        if (b.availability === 'reserved') {
          throw conflict('BEAT_RESERVED', 'Hay un pago en curso para este beat. Espera a que termine.');
        }
        await repo.setStatus(tx, id, 'archived');
        await audit(tx, { actorId: actor, action: 'beat.archive', entity: 'beats', entityId: id });
      });
      return this.get(id);
    },

    /** Borrado físico: solo si nunca se ha vendido. */
    async remove(id: string, actor: Actor) {
      const assets = await db.tx(async (tx) => {
        const b = await load(tx, id);
        if ((await repo.soldCount(tx, id)) > 0) {
          throw conflict('BEAT_HAS_SALES', 'Este beat tiene ventas: archívalo en lugar de eliminarlo.');
        }
        const files = await repo.files(tx, id);
        await tx.execute({ sql: 'DELETE FROM beats WHERE id = ?', args: [id] });
        await audit(tx, { actorId: actor, action: 'beat.delete', entity: 'beats', entityId: id, data: { title: b.title } });
        return [b.cover_asset_id, b.preview_asset_id, ...files.map((f) => f.asset_id)];
      });
      await deleteAssetsBestEffort(ctx, assets);
    },

    publishProblems: async (id: string) => publishProblems(db, await load(db, id)),
  };
}

export type BeatsService = ReturnType<typeof createBeatsService>;
