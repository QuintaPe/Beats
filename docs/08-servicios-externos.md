# 08 — Servicios externos y configuración

## Servicios necesarios

| Servicio | Uso | Propuesta | Entorno de desarrollo |
|---|---|---|---|
| Turso | Base de datos | Turso (requisito) | BD Turso de desarrollo o archivo local `file:dev.db` con el mismo cliente |
| Almacenamiento de objetos | Portadas, previews, originales | Cloudflare R2 | Bucket de desarrollo en R2 o MinIO local (S3-compatible) |
| Pasarela de pago | Cobros y webhooks | Stripe | Modo test + `stripe listen` para reenviar webhooks a localhost |
| SMTP | Correos transaccionales | Brevo / Postmark / SES | Mailpit o Ethereal (captura de correos sin enviarlos) |
| ffmpeg | Generación de previews y forma de onda | Binario en el servidor | Instalado localmente |
| Hosting web | SPA estática | Cloudflare Pages | `vite dev` |
| Hosting API | Proceso Node persistente | Render / Railway / Fly.io | `tsx watch` |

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
| `SESSION_COOKIE_NAME`, `COOKIE_DOMAIN` | No | Cookie de sesión; dominio raíz compartido en producción (`.tudominio.com`) |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Sí | Credenciales R2/S3 |
| `S3_BUCKET_PUBLIC`, `S3_BUCKET_PRIVATE`, `PUBLIC_ASSETS_URL` | Sí | Buckets y URL pública (CDN) del bucket público |
| `S3_FORCE_PATH_STYLE` | No | `true` para MinIO |
| `CURRENCY`, `RESERVATION_MINUTES` | No | `eur`, 30 min (mínimo 30, exigido por Stripe) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Host sí | Servidor SMTP |
| `MAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | Sí | Remitente y buzón del administrador |
| `FFMPEG_PATH` | No | Ruta de ffmpeg (por defecto `ffmpeg`) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Fase 4 | Pagos |

### Frontend (`apps/web/.env`, Fase 3)

```bash
VITE_API_URL=http://localhost:4000/api/v1
VITE_SITE_URL=http://localhost:5173
```
