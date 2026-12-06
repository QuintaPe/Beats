import type { AdminBeat, BeatCreateInput, FileType } from '@beats/shared';
import { bool, first, rows, toInt, type Executor } from '../../db/client.js';
import { escapeLike } from '../../lib/validation.js';
import { nowIso } from '../../lib/time.js';
import type { Storage } from '../../services/storage.js';

export interface BeatRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  genre_id: string | null;
  bpm: number;
  key_root: AdminBeat['keyRoot'];
  key_mode: AdminBeat['keyMode'];
  duration_seconds: number | null;
  cover_asset_id: string | null;
  preview_asset_id: string | null;
  preview_status: AdminBeat['previewStatus'];
  preview_error: string | null;
  waveform: string | null;
  status: AdminBeat['status'];
  availability: AdminBeat['availability'];
  reserved_order_id: string | null;
  reserved_until: string | null;
  is_featured: number;
  play_count: number;
  sales_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BeatFileRow {
  id: string;
  file_type: FileType;
  asset_id: string;
  original_filename: string | null;
  size_bytes: number;
  storage_key: string;
}

export interface BeatLicenseRow {
  license_id: string;
  name: string;
  is_exclusive: number;
  is_active: number;
  price_cents: number;
  is_enabled: number;
  file_types: string | null;
}

export const beatsRepository = {
  async findById(db: Executor, id: string) {
    return first<BeatRow>(await db.execute({ sql: 'SELECT * FROM beats WHERE id = ?', args: [id] }));
  },

  async list(db: Executor, q: { page: number; pageSize: number; q?: string; status?: string }) {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (q.q) {
      where.push("title LIKE ? ESCAPE '\\'");
      args.push(`%${escapeLike(q.q)}%`);
    }
    if (q.status) {
      where.push('status = ?');
      args.push(q.status);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = first<{ n: number }>(await db.execute({ sql: `SELECT COUNT(*) AS n FROM beats ${w}`, args }))!.n;
    const items = rows<BeatRow>(
      await db.execute({
        sql: `SELECT * FROM beats ${w} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        args: [...args, q.pageSize, (q.page - 1) * q.pageSize],
      }),
    );
    return { items, total };
  },

  async tagIds(db: Executor, beatId: string) {
    return rows<{ tag_id: string }>(
      await db.execute({ sql: 'SELECT tag_id FROM beat_tags WHERE beat_id = ?', args: [beatId] }),
    ).map((r) => r.tag_id);
  },

  async files(db: Executor, beatId: string) {
    return rows<BeatFileRow>(
      await db.execute({
        sql: `SELECT f.id, f.file_type, f.asset_id, a.original_filename, a.size_bytes, a.storage_key
              FROM beat_files f JOIN media_assets a ON a.id = f.asset_id WHERE f.beat_id = ? ORDER BY f.file_type`,
        args: [beatId],
      }),
    );
  },

  async licenses(db: Executor, beatId: string) {
    return rows<BeatLicenseRow>(
      await db.execute({
        sql: `SELECT bl.license_id, l.name, l.is_exclusive, l.is_active, bl.price_cents, bl.is_enabled,
                     (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS file_types
              FROM beat_licenses bl JOIN licenses l ON l.id = bl.license_id
              WHERE bl.beat_id = ? ORDER BY l.sort_order, l.name`,
        args: [beatId],
      }),
    );
  },

  async assetKey(db: Executor, assetId: string | null) {
    if (!assetId) return null;
    return (
      first<{ storage_key: string }>(
        await db.execute({ sql: 'SELECT storage_key FROM media_assets WHERE id = ?', args: [assetId] }),
      )?.storage_key ?? null
    );
  },

  async insert(db: Executor, id: string, slug: string, i: BeatCreateInput) {
    await db.execute({
      sql: `INSERT INTO beats (id, slug, title, description, genre_id, bpm, key_root, key_mode, is_featured)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, slug, i.title, i.description, i.genreId, i.bpm, i.keyRoot, i.keyMode, toInt(i.isFeatured)],
    });
  },

  async update(db: Executor, id: string, b: BeatCreateInput & { slug: string }) {
    await db.execute({
      sql: `UPDATE beats SET slug = ?, title = ?, description = ?, genre_id = ?, bpm = ?, key_root = ?, key_mode = ?,
              is_featured = ?, updated_at = ? WHERE id = ?`,
      args: [b.slug, b.title, b.description, b.genreId, b.bpm, b.keyRoot, b.keyMode, toInt(b.isFeatured), nowIso(), id],
    });
  },

  async setTags(db: Executor, beatId: string, tagIds: string[]) {
    await db.execute({ sql: 'DELETE FROM beat_tags WHERE beat_id = ?', args: [beatId] });
    for (const tagId of tagIds) {
      await db.execute({ sql: 'INSERT INTO beat_tags (beat_id, tag_id) VALUES (?, ?)', args: [beatId, tagId] });
    }
  },

  async setStatus(db: Executor, id: string, status: BeatRow['status']) {
    await db.execute({
      sql: `UPDATE beats SET status = ?, updated_at = ?,
              published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, ?) ELSE published_at END
            WHERE id = ?`,
      args: [status, nowIso(), status, nowIso(), id],
    });
  },

  async soldCount(db: Executor, beatId: string) {
    return first<{ n: number }>(
      await db.execute({ sql: 'SELECT COUNT(*) AS n FROM order_items WHERE beat_id = ?', args: [beatId] }),
    )!.n;
  },
};

export async function toAdminBeat(db: Executor, storage: Storage, b: BeatRow): Promise<AdminBeat> {
  const [tagIds, files, licenses, coverKey, previewKey] = await Promise.all([
    beatsRepository.tagIds(db, b.id),
    beatsRepository.files(db, b.id),
    beatsRepository.licenses(db, b.id),
    beatsRepository.assetKey(db, b.cover_asset_id),
    beatsRepository.assetKey(db, b.preview_asset_id),
  ]);
  return {
    id: b.id,
    slug: b.slug,
    title: b.title,
    description: b.description,
    genreId: b.genre_id,
    bpm: b.bpm,
    keyRoot: b.key_root,
    keyMode: b.key_mode,
    tagIds,
    status: b.status,
    availability: b.availability,
    reservedUntil: b.reserved_until,
    isFeatured: bool(b.is_featured),
    coverUrl: coverKey ? storage.publicUrl(coverKey) : null,
    previewUrl: previewKey ? storage.publicUrl(previewKey) : null,
    previewStatus: b.preview_status,
    previewError: b.preview_error,
    durationSeconds: b.duration_seconds,
    files: files.map((f) => ({
      fileType: f.file_type,
      assetId: f.asset_id,
      filename: f.original_filename,
      sizeBytes: f.size_bytes,
    })),
    licenses: licenses.map((l) => ({
      licenseId: l.license_id,
      name: l.name,
      isExclusive: bool(l.is_exclusive),
      priceCents: l.price_cents,
      isEnabled: bool(l.is_enabled),
    })),
    playCount: b.play_count,
    salesCount: b.sales_count,
    publishedAt: b.published_at,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}
