import type { BeatDetail, ProductDTO, ServiceCategory, ServiceDTO, SiteSettings } from '@beats/shared';
import {
  aboutMeta,
  beatMeta,
  catalogMeta,
  contactMeta,
  headTags,
  homeMeta,
  licensesMeta,
  productMeta,
  productsMeta,
  SERVICE_PATHS,
  SHARE_IMAGE_SIZE,
  servicesMeta,
  type HeadTag,
  type RouteMeta,
} from '../lib/routeMeta';
import { ABOUT_LEAD } from '../features/about/story';

/**
 * Metadatos de una URL para el HTML inicial (ADR-0012). Lo ejecuta la middleware de Vercel para que buscadores
 * y redes sociales (que no ejecutan JavaScript) vean título, descripción, imagen y datos estructurados de cada página.
 * Mismos textos que las páginas React (`lib/routeMeta.ts`).
 */
export type FetchJson = (path: string) => Promise<{ status: number; body: unknown }>;

/** Rutas privadas o de flujo: nunca se indexan. */
const PRIVATE = ['/admin', '/cuenta', '/carrito', '/compra', '/entrar', '/registro', '/recuperar-contrasena', '/restablecer-contrasena', '/verificar-email'];

const STATIC: Record<string, (s: SiteSettings) => RouteMeta> = {
  '/': homeMeta,
  '/beats': catalogMeta,
  '/licencias': licensesMeta,
  '/sobre-nosotros': () => aboutMeta(ABOUT_LEAD),
  '/contacto': contactMeta,
};

const notFound = (): RouteMeta => ({ title: 'Página no encontrada', noindex: true });

export async function resolvePage(pathname: string, fetchJson: FetchJson, siteUrl: string): Promise<{ status: number; tags: HeadTag[] }> {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const settingsRes = await fetchJson('/api/v1/site/settings');
  if (settingsRes.status !== 200) throw new Error(`settings ${settingsRes.status}`);
  const { settings, shareImageUrl } = settingsRes.body as { settings: SiteSettings; shareImageUrl?: string };
  const siteName = settings.producerName;
  // Páginas sin imagen propia (portada, catálogo, contacto…): la imagen general de la web (ADR-0016).
  const withSiteImage = (meta: RouteMeta): RouteMeta =>
    meta.image || meta.noindex || !shareImageUrl
      ? meta
      : { ...meta, image: shareImageUrl, imageSize: SHARE_IMAGE_SIZE, imageAlt: `${siteName} · ${homeMeta(settings).title}` };
  const done = (meta: RouteMeta, status = 200) => ({ status, tags: headTags(withSiteImage(meta), siteName, siteUrl) });

  const staticMeta = STATIC[path];
  if (staticMeta) return done(staticMeta(settings));
  if (PRIVATE.some((p) => path === p || path.startsWith(`${p}/`))) return done({ title: siteName, noindex: true });

  const category = (Object.keys(SERVICE_PATHS) as ServiceCategory[]).find((c) => SERVICE_PATHS[c] === path);
  if (category) {
    const res = await fetchJson(`/api/v1/services?category=${category}`);
    if (res.status !== 200) throw new Error(`services ${res.status}`);
    return done(servicesMeta(category, settings, (res.body as { items: ServiceDTO[] }).items, siteUrl));
  }

  if (path === '/productos') {
    const res = await fetchJson('/api/v1/products');
    if (res.status !== 200) throw new Error(`products ${res.status}`);
    return done(productsMeta(settings, (res.body as { items: ProductDTO[] }).items, siteUrl));
  }
  const product = /^\/productos\/([^/]+)$/.exec(path);
  if (product) {
    const res = await fetchJson(`/api/v1/products/${encodeURIComponent(decodeURIComponent(product[1]!))}`);
    if (res.status === 404) return done(notFound(), 404);
    if (res.status !== 200) throw new Error(`product ${res.status}`);
    return done(productMeta((res.body as { product: ProductDTO }).product, siteName, siteUrl));
  }

  const beat = /^\/beats\/([^/]+)$/.exec(path);
  if (beat) {
    const res = await fetchJson(`/api/v1/catalog/beats/${encodeURIComponent(decodeURIComponent(beat[1]!))}`);
    if (res.status === 404) return done(notFound(), 404);
    if (res.status !== 200) throw new Error(`beat ${res.status}`);
    return done(beatMeta((res.body as { beat: BeatDetail }).beat, siteName, siteUrl));
  }
  return done(notFound(), 404);
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attrs = (a: Record<string, string>) => Object.entries(a).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');

function serializeTags(tags: HeadTag[]): string {
  return tags
    .map((t) => {
      switch (t.tag) {
        case 'title':
          return `<title data-head="edge">${esc(t.text)}</title>`;
        case 'meta':
          return `<meta data-head="edge"${attrs(t.attrs)} />`;
        case 'link':
          return `<link data-head="edge"${attrs(t.attrs)} />`;
        case 'jsonld':
          return `<script data-head="edge" type="application/ld+json">${t.text}</script>`;
      }
    })
    .join('\n    ');
}

/** Sustituye los metadatos por defecto del index.html (`data-head="static"`) por los de la ruta. */
export function injectHead(html: string, tags: HeadTag[]): string {
  const cleaned = html.replace(/<title data-head="static">[\s\S]*?<\/title>\s*/, '').replace(/<meta data-head="static"[^>]*>\s*/g, '');
  return cleaned.replace('</head>', `  ${serializeTags(tags)}\n  </head>`);
}
