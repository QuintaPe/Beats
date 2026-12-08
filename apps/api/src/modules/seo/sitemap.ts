import { Router } from 'express';
import type { AppContext } from '../../context.js';
import { rows } from '../../db/client.js';

const STATIC_PATHS = ['/', '/servicios-online', '/estudio', '/productos', '/beats', '/licencias', '/sobre-nosotros', '/contacto'];

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * GET /sitemap.xml — páginas públicas, beats y productos publicados. Se sirve desde la API y el hosting del frontend
 * reescribe `https://tudominio.com/sitemap.xml` hacia aquí (ver docs/11-frontend.md).
 */
export function createSitemapRouter(ctx: AppContext) {
  const r = Router();
  r.get('/sitemap.xml', async (_req, res) => {
    const beats = rows<{ slug: string; updated_at: string }>(
      await ctx.db.execute("SELECT slug, updated_at FROM beats WHERE status = 'published' ORDER BY published_at DESC"),
    );
    const products = rows<{ slug: string; updated_at: string }>(
      await ctx.db.execute("SELECT slug, updated_at FROM products WHERE status = 'published' ORDER BY published_at DESC"),
    );
    const base = ctx.config.appUrl;
    const urls = [
      ...STATIC_PATHS.map((p) => `<url><loc>${xmlEscape(base + p)}</loc></url>`),
      ...beats.map(
        (b) => `<url><loc>${xmlEscape(`${base}/beats/${b.slug}`)}</loc><lastmod>${b.updated_at.slice(0, 10)}</lastmod></url>`,
      ),
      ...products.map(
        (p) => `<url><loc>${xmlEscape(`${base}/productos/${p.slug}`)}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`,
      ),
    ];
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  });
  return r;
}
