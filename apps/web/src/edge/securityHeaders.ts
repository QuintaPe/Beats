/**
 * Cabeceras de seguridad de las páginas HTML (docs/06). Las aplica el middleware de Vercel en producción y
 * `vite preview` en los E2E, así las pruebas comprueban que la CSP no rompe nada. Se configuran con las mismas
 * variables que el build: VITE_API_URL, VITE_ASSETS_URL y VITE_UPLOAD_ORIGINS.
 * - connect-src: la API (si está en otro origen) y los orígenes del almacenamiento (subidas directas del panel).
 * - img-src / media-src: portadas y previews: VITE_ASSETS_URL (CDN, o la API si se sirven por /media) y los orígenes
 *   del almacenamiento, a los que redirige /media con una URL firmada (ADR-0013).
 * - frame-src blob:: la vista previa del contrato PDF se muestra desde una URL blob: en un iframe.
 * - style-src 'unsafe-inline': estilos en línea de React (atributo style); los scripts sí son estrictos.
 */
export function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null; // ruta relativa (p. ej. /api/v1): mismo origen
  }
}

export function securityHeaders(env: Record<string, string | undefined>): Record<string, string> {
  const api = originOf(env.VITE_API_URL);
  const assets = originOf(env.VITE_ASSETS_URL);
  const uploads = (env.VITE_UPLOAD_ORIGINS ?? '').split(/\s+/).map(originOf).filter(Boolean);
  const list = (...xs: (string | null)[]) => xs.filter(Boolean).join(' ');
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", 'data:', assets, ...uploads)}`,
    `media-src ${list("'self'", assets, ...uploads)}`,
    "font-src 'self' data:", // Vite incrusta las fuentes pequeñas como data:
    `connect-src ${list("'self'", api, ...uploads)}`,
    "frame-src blob:", // vista previa del contrato PDF (LicensePdfDialog)
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}
