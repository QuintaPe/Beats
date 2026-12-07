/**
 * Vercel Routing Middleware (ADR-0012). FUENTE: `npm run build:middleware` la empaqueta en `apps/web/middleware.js`, que
 * es lo que despliega Vercel (un único archivo JavaScript sin imports: Vercel no tiene que compilar TypeScript).
 * Para cada página HTML:
 * 1. pide a la API los datos de la ruta e inyecta en el <head> título, descripción, canonical, Open Graph y JSON-LD
 *    (buscadores y redes sociales no ejecutan JavaScript);
 * 2. responde 404 en rutas y beats inexistentes;
 * 3. añade las cabeceras de seguridad (CSP incluida).
 * También sirve /sitemap.xml desde la API. Si la API no responde, se sirve la SPA tal cual: nunca rompe la web.
 *
 * Variables del proyecto en Vercel (las mismas del build): VITE_API_URL (absoluta), VITE_ASSETS_URL, VITE_UPLOAD_ORIGINS.
 */
import { injectHead, resolvePage, type FetchJson } from './pageMeta';
import { originOf, securityHeaders } from './securityHeaders';

declare const process: { env: Record<string, string | undefined> };

export const config = {
  // Todo menos archivos (con extensión) y los assets con hash; /sitemap.xml explícitamente.
  matcher: ['/((?!assets/|.*\\.[A-Za-z0-9]+$).*)', '/sitemap.xml'],
};

const API_TIMEOUT_MS = 2500;

export default async function middleware(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const api = originOf(process.env.VITE_API_URL);

  if (url.pathname === '/sitemap.xml') {
    if (!api) return new Response('Not found', { status: 404 });
    const r = await fetch(`${api}/sitemap.xml`, { signal: AbortSignal.timeout(API_TIMEOUT_MS) }).catch(() => null);
    if (!r) return new Response('Sitemap no disponible', { status: 502, headers: { 'cache-control': 'no-store' } });
    return new Response(r.body, {
      status: r.status,
      headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
    });
  }

  const index = await fetch(new URL('/index.html', url), { signal: AbortSignal.timeout(API_TIMEOUT_MS) }).catch(() => null);
  // Sin el index (p. ej. previews protegidas por Vercel Authentication), se deja seguir la petición normal.
  if (!index?.ok) return new Response(null, { headers: { 'x-middleware-next': '1' } });

  let html = await index.text();
  let status = 200;
  if (api) {
    const fetchJson: FetchJson = async (path) => {
      const r = await fetch(`${api}${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(API_TIMEOUT_MS) });
      return { status: r.status, body: r.ok ? await r.json() : null };
    };
    try {
      const page = await resolvePage(url.pathname, fetchJson, url.origin);
      html = injectHead(html, page.tags);
      status = page.status;
    } catch {
      // API caída o lenta: SPA con los metadatos por defecto.
    }
  }
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', ...securityHeaders(process.env) },
  });
}
