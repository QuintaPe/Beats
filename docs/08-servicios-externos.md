# 08 — Servicios externos y configuración

## Servicios necesarios

| Servicio | Uso | Propuesta | Entorno de desarrollo |
|---|---|---|---|
| Turso | Base de datos | Turso (requisito) | BD Turso de desarrollo o archivo local `file:dev.db` con el mismo cliente |
| Almacenamiento de objetos | Portadas, previews, originales | **Backblaze B2**, un bucket privado (D-34) | Bucket de desarrollo en R2 o MinIO local (S3-compatible) |
| Pasarela de pago | Cobros y webhooks | Stripe | Modo test + `stripe listen` para reenviar webhooks a localhost |
| SMTP | Correos transaccionales | Brevo / Postmark / SES | Mailpit o Ethereal (captura de correos sin enviarlos) |
| ffmpeg | Generación de previews y forma de onda | Binario en el servidor | Instalado localmente |
| Hosting web | SPA estática + middleware en el edge | **Vercel** (D-32) | `vite dev` |
| Hosting API | Proceso Node persistente | **VPS propio** con PM2 y Nginx (D-29) | `tsx watch` |

## Variables de entorno

La referencia completa y comentada está en [`apps/api/.env.example`](../apps/api/.env.example) y se valida al arrancar
en `apps/api/src/config/env.ts` (si falta una variable obligatoria, el proceso no arranca y dice cuál).

| Variable | Obligatoria | Uso |
|---|---|---|
| `NODE_ENV`, `PORT`, `LOG_LEVEL` | No | Entorno, puerto (4000), nivel de log |
| `APP_URL`, `API_URL` | Sí | Origen del frontend (CORS, enlaces de correos) y URL pública de la API. `https` en producción |
| `CORS_EXTRA_ORIGINS` | No | Orígenes adicionales separados por comas |
| `TRUST_PROXY` | No | Nº de proxies delante de la API (necesario para que el rate limit vea la IP real) |
| `RATE_LIMIT` | No | `on`/`off`; `off` está prohibido en producción |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Sí / remoto | `libsql://…` en producción, `file:./data/dev.db` en local |
| `APP_SECRET` | Sí | ≥ 32 caracteres. Se derivan subclaves HMAC por propósito (hash de IP, enlaces de descarga) |
| `HOST` | No | Interfaz de escucha (`0.0.0.0`). En el VPS, `127.0.0.1` (y `PORT=4001`): solo Nginx llega a la API |
| `SESSION_COOKIE_NAME`, `COOKIE_DOMAIN` | No | Cookie de sesión. `COOKIE_DOMAIN` puede quedar vacío (cookie del host de la API): la web solo habla con la API. Lo imprescindible es que web y API compartan dominio raíz |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Sí | Credenciales R2/S3 |
| `S3_BUCKET_PUBLIC`, `S3_BUCKET_PRIVATE`, `PUBLIC_ASSETS_URL` | Sí | Buckets y URL base de portadas y previews: el CDN del bucket público o, sin bucket público, `https://api…/media` con el mismo bucket privado en ambas (ADR-0013) |
| `S3_FORCE_PATH_STYLE` | No | `true` para MinIO |
| `CURRENCY`, `RESERVATION_MINUTES` | No | `eur`, 30 min (mínimo 30, exigido por Stripe) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Host sí | Servidor SMTP |
| `MAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | Sí | Remitente y buzones del administrador (`ADMIN_NOTIFICATION_EMAIL` admite varios separados por comas; todos reciben avisos de contacto y de ventas) |
| `FFMPEG_PATH` | No | Ruta de ffmpeg (por defecto `ffmpeg`) |
| `STRIPE_SECRET_KEY` | Sí | `sk_test_…`/`sk_live_…` (o *restricted key* `rk_…`). El modo (test/live) se deduce de la clave |
| `STRIPE_WEBHOOK_SECRET` | Sí | `whsec_…` del endpoint de webhook (o el que imprime `stripe listen` en local) |

### Stripe

1. **Claves** (Dashboard → Developers → API keys). En producción es preferible una *restricted key* con escritura en
   *Checkout Sessions* y *Refunds* y lectura en *Checkout Sessions*.
2. **Webhook** (Dashboard → Developers → Webhooks → *Add endpoint*):
   - URL: `https://api.tudominio.com/api/v1/payments/webhook/stripe`
   - Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`.
   - Copiar el *signing secret* (`whsec_…`) en `STRIPE_WEBHOOK_SECRET`.
3. **Métodos de pago:** la API restringe cada sesión a tarjeta (`allowed_payment_method_types: ['card']`), que incluye
   Apple Pay y Google Pay si están activados en el dashboard. No hace falta desactivar nada más.
4. **Recibos:** activar *Settings → Customer emails → Successful payments* para que Stripe envíe el recibo (D-07).
5. **Desarrollo local** con la [Stripe CLI](https://docs.stripe.com/stripe-cli):
   ```bash
   stripe login
   stripe listen --forward-to localhost:4000/api/v1/payments/webhook/stripe
   # copia el whsec_… que imprime en STRIPE_WEBHOOK_SECRET y reinicia la API
   ```
   Tarjeta de prueba: `4242 4242 4242 4242`, cualquier fecha futura y CVC. `4000 0000 0000 9995` simula un rechazo.
6. **Salir a producción:** cambiar a claves `sk_live_…`, crear el endpoint de webhook en modo live (su secreto es otro)
   y hacer una compra real de importe bajo seguida de un reembolso desde el panel.

Si el webhook falla (respuesta 500), Stripe reintenta durante 3 días; el error queda en `payment_events.error`.
Un evento ya procesado se responde con `duplicate: true` sin repetir nada.

### Frontend (`apps/web/.env`)

Solo variables públicas (acaban en el bundle). Referencia en [`apps/web/.env.example`](../apps/web/.env.example) y
[11-frontend.md](11-frontend.md).

| Variable | Por defecto | Uso |
|---|---|---|
| `VITE_API_URL` | `/api/v1` | Base de la API (`https://api.tudominio.com/api/v1` en producción) |
| `VITE_SITE_URL` | origen actual | URL canónica del sitio (SEO, `robots.txt`) |
| `VITE_DEV_API_TARGET` | `http://localhost:4000` | Solo desarrollo: destino del proxy de Vite |
| `VITE_ASSETS_URL` | — | Igual que `PUBLIC_ASSETS_URL` de la API. Producción: CSP (`img-src`, `media-src`) |
| `VITE_UPLOAD_ORIGINS` | — | Orígenes del almacenamiento S3, separados por espacios. Producción: CSP para las subidas del panel (`connect-src`) y para el destino de las redirecciones de `/media` (`img-src`, `media-src`) |
| `VITE_SOURCEMAP` | `false` | `true` genera *sourcemaps* para depurar un build (no se publican por defecto) |

En Vercel estas variables sirven tanto al build como al middleware del edge ([12 §6](12-despliegue.md#6-web-vercel)).

### CORS del bucket

El panel sube los archivos directamente al bucket con `PUT` (URL prefirmada). Ambos buckets deben permitir `PUT`
desde el origen de la web (`APP_URL`) con la cabecera `Content-Type`; el público, además, `GET` para portadas y previews.

### Hosting del frontend (Vercel)

`apps/web/vercel.json` (build del monorepo, *fallback* de la SPA, caché de `/assets`) y `apps/web/middleware.js` (generado desde `src/edge/middleware.ts`)
(metadatos SEO por ruta, 404 reales, `/sitemap.xml` desde la API y cabeceras de seguridad con la CSP). Pasos en
[12 §6](12-despliegue.md#6-web-vercel).
