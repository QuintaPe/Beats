import { FILE_TYPES, type FileType, type LicenseDTO, type LicenseInput } from '@beats/shared';
import { bool, first, rows, toInt, type Executor } from '../../db/client.js';
import { nowIso } from '../../lib/time.js';

export interface LicenseRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  terms: string;
  is_exclusive: number;
  default_price_cents: number;
  max_streams: number | null;
  max_sales: number | null;
  max_music_videos: number | null;
  allows_broadcasting: number;
  sort_order: number;
  is_active: number;
  file_types: string | null; // GROUP_CONCAT
}

const SELECT = `SELECT l.*, (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS file_types
                FROM licenses l`;

/** Tipos de archivo en el orden canónico de FILE_TYPES (MP3 · WAV · Stems), no alfabético. */
export const parseFileTypes = (s: string | null): FileType[] =>
  s ? (s.split(',') as FileType[]).sort((a, b) => FILE_TYPES.indexOf(a) - FILE_TYPES.indexOf(b)) : [];

export const toLicenseDTO = (l: LicenseRow): LicenseDTO => ({
  id: l.id,
  name: l.name,
  slug: l.slug,
  description: l.description,
  terms: l.terms,
  isExclusive: bool(l.is_exclusive),
  defaultPriceCents: l.default_price_cents,
  fileTypes: parseFileTypes(l.file_types),
  maxStreams: l.max_streams,
  maxSales: l.max_sales,
  maxMusicVideos: l.max_music_videos,
  allowsBroadcasting: bool(l.allows_broadcasting),
  sortOrder: l.sort_order,
  isActive: bool(l.is_active),
});

export const licensesRepository = {
  async list(db: Executor, opts: { activeOnly: boolean }) {
    return rows<LicenseRow>(
      await db.execute(`${SELECT} ${opts.activeOnly ? 'WHERE l.is_active = 1' : ''} ORDER BY l.sort_order, l.name`),
    );
  },

  async findById(db: Executor, id: string) {
    return first<LicenseRow>(await db.execute({ sql: `${SELECT} WHERE l.id = ?`, args: [id] }));
  },

  async findManyByIds(db: Executor, ids: string[]) {
    if (!ids.length) return [];
    return rows<LicenseRow>(
      await db.execute({ sql: `${SELECT} WHERE l.id IN (${ids.map(() => '?').join(',')})`, args: ids }),
    );
  },

  async insert(db: Executor, id: string, slug: string, i: LicenseInput) {
    await db.execute({
      sql: `INSERT INTO licenses (id, name, slug, description, terms, is_exclusive, default_price_cents, max_streams,
              max_sales, max_music_videos, allows_broadcasting, sort_order, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id, i.name, slug, i.description, i.terms, toInt(i.isExclusive), i.defaultPriceCents, i.maxStreams,
        i.maxSales, i.maxMusicVideos, toInt(i.allowsBroadcasting), i.sortOrder, toInt(i.isActive),
      ],
    });
    await this.setFileTypes(db, id, i.fileTypes);
  },

  async update(db: Executor, id: string, i: LicenseInput & { slug: string }) {
    await db.execute({
      sql: `UPDATE licenses SET name = ?, slug = ?, description = ?, terms = ?, is_exclusive = ?, default_price_cents = ?,
              max_streams = ?, max_sales = ?, max_music_videos = ?, allows_broadcasting = ?, sort_order = ?,
              is_active = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        i.name, i.slug, i.description, i.terms, toInt(i.isExclusive), i.defaultPriceCents, i.maxStreams, i.maxSales,
        i.maxMusicVideos, toInt(i.allowsBroadcasting), i.sortOrder, toInt(i.isActive), nowIso(), id,
      ],
    });
    await this.setFileTypes(db, id, i.fileTypes);
  },

  async setFileTypes(db: Executor, id: string, fileTypes: FileType[]) {
    await db.execute({ sql: 'DELETE FROM license_file_types WHERE license_id = ?', args: [id] });
    for (const ft of fileTypes) {
      await db.execute({ sql: 'INSERT INTO license_file_types (license_id, file_type) VALUES (?, ?)', args: [id, ft] });
    }
  },

  async usage(db: Executor, id: string) {
    return first<{ offers: number; sold: number }>(
      await db.execute({
        sql: `SELECT (SELECT COUNT(*) FROM beat_licenses WHERE license_id = ?) AS offers,
                     (SELECT COUNT(*) FROM order_items WHERE license_id = ?) AS sold`,
        args: [id, id],
      }),
    )!;
  },
};
