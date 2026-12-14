import { createHash } from 'node:crypto';
import { rows, type Executor } from '../../db/client.js';
import { SITE_IMAGE_COVERS } from '../../services/shareImage.js';
import { DESIGN_VERSION } from './version.js';

/**
 * Imagen general de la web para redes (ADR-0016): la usan la portada y las páginas sin imagen propia. Lleva las
 * portadas de los últimos beats publicados, así que su URL cambia cuando se publica, edita o retira uno de ellos.
 */
export interface SiteCover {
  coverKey: string;
  updatedAt: string;
}

export async function latestCovers(db: Executor): Promise<SiteCover[]> {
  return rows<{ cover_key: string; updated_at: string }>(
    await db.execute({
      sql: `SELECT c.storage_key AS cover_key, b.updated_at FROM beats b JOIN media_assets c ON c.id = b.cover_asset_id
            WHERE b.status = 'published' ORDER BY b.published_at DESC, b.id DESC LIMIT ?`,
      args: [SITE_IMAGE_COVERS],
    }),
  ).map((r) => ({ coverKey: r.cover_key, updatedAt: r.updated_at }));
}

export const siteImageVersion = (siteName: string, covers: SiteCover[]) =>
  createHash('sha1')
    .update(JSON.stringify([DESIGN_VERSION, siteName, covers]))
    .digest('hex')
    .slice(0, 10);

export async function siteImagePath(db: Executor, siteName: string) {
  return `/api/v1/og/site.jpg?v=${siteImageVersion(siteName, await latestCovers(db))}`;
}
