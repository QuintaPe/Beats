# ADR-0013 — Portadas y previews por redirección firmada (sin bucket público)

**Estado:** Aceptada · **Fecha:** 2026-12-07 · Decisión D-34 · Complementa [ADR-0005](0005-almacenamiento-s3-urls-firmadas.md)

## Contexto
ADR-0005 previó dos buckets: uno público (portadas y previews, servidas por CDN) y otro privado (originales). El
cliente usa **Backblaze B2** con la capa gratuita, que no permite buckets públicos sin método de pago (R2, la
alternativa, también pide tarjeta para activarse).

## Decisión
- Portadas, previews y originales pueden vivir **en el mismo bucket privado** (`S3_BUCKET_PUBLIC` =
  `S3_BUCKET_PRIVATE`); las claves no colisionan (`cover/…`, `preview/…`, `audio/…`, `stems/…`, con UUID).
- La API expone **`GET /media/<clave>`** y `PUBLIC_ASSETS_URL` apunta ahí (`https://api…/media`). La ruta:
  1. solo responde si la clave está en `media_assets` como **pública** y `ready`: un original nunca sale por aquí,
     aunque se adivine su clave (404);
  2. responde **302 a una URL firmada** del almacenamiento, sin `Content-Disposition` (se muestra, no se descarga);
  3. fija la firma al comienzo de cada hora (`signingDate`) con validez de 2 h: la URL es idéntica durante la hora y
     la respuesta lleva `Cache-Control: public, max-age=<resto de la hora>`, así navegador y redirección se cachean;
  4. envía `Cross-Origin-Resource-Policy: cross-origin` (la web, en otro origen, la carga como `<img>`/`<audio>`);
  5. tiene su propio límite de peticiones (1500 / 5 min / IP), fuera del límite general de la API.
- La CSP de la web admite imágenes y audio de `VITE_ASSETS_URL` (la API) y de los orígenes del almacenamiento
  (`VITE_UPLOAD_ORIGINS`), destino de la redirección.
- El modo con bucket público y CDN sigue funcionando sin cambios: basta con que `PUBLIC_ASSETS_URL` sea el CDN.

## Alternativas
- **Pagar el bucket público (B2) o activar R2:** sin código, el CDN sirve directamente; descartado por el cliente.
- **La API reenvía el archivo (proxy):** todo el audio pasaría por el VPS (1 vCPU, ~850 MB de RAM).
- **Worker de Cloudflare que firme las peticiones:** otra pieza que desplegar y otro lugar con credenciales.

## Consecuencias
- Una petición ligera más al VPS por imagen o audio (cacheada una hora por el navegador).
- Las URLs de portada en Open Graph y JSON-LD apuntan a la API; los rastreadores siguen la redirección.
- Los E2E usan este modo: un servidor local hace de almacenamiento y solo acepta URLs firmadas.
