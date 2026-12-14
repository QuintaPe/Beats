# 12 — Despliegue en producción

Guía paso a paso para poner la plataforma en marcha y mantenerla. Decisiones: [ADR-0011](adr/0011-despliegue-vps-pm2-nginx.md)
(API en VPS) y [ADR-0012](adr/0012-metadatos-seo-en-el-edge.md) (web en Vercel con metadatos en el edge).

```
        beats.alejandroquintana.dev (Vercel)            api.beats.alejandroquintana.dev (VPS)
Navegador ──────▶  SPA + middleware (SEO, CSP) ──── fetch ────▶  Nginx (HTTPS) ─▶ PM2: API (127.0.0.1:4001)
    │   portadas y previews: /media/… ── 302 (URL firmada) ──────────┘   │   │   └─▶ Stripe (pagos, webhooks)
    │   descargas con licencia ───────── 302 (URL firmada, 5 min) ──────┘   └─────▶ SMTP · Turso (BD)
    ▼
  Backblaze B2: bucket privado beats-app-prod (originales, portadas, previews) ◀── subidas firmadas del panel
```

## 0. Requisitos previos

| Servicio | Qué hace falta |
|---|---|
| Dominio | `beats.alejandroquintana.dev` (web, Vercel) y `api.beats.alejandroquintana.dev` (API, registro A → `217.154.191.156`). **Deben compartir dominio raíz**: la cookie de sesión es `SameSite=Lax` y solo viaja entre sitios del mismo dominio. La web en `*.vercel.app` con la API en otro dominio **no** funciona para iniciar sesión |
| VPS | El del cliente: AlmaLinux 10 con Node 22, PM2, Nginx + Certbot y ffmpeg ✅ |
| GitHub | Repositorio (privado) desde el que despliegan Vercel y el VPS |
| Turso | Base de datos y token de acceso ([08](08-servicios-externos.md)) |
| Backblaze B2 | Un bucket privado y una clave de aplicación ([§2](#2-almacenamiento-backblaze-b2)) |
| SMTP | Proveedor transaccional con SPF, DKIM y DMARC configurados para el dominio de `MAIL_FROM` |
| Stripe | Cuenta activada para cobros reales (modo *live*) |
| Vercel | Proyecto conectado al repositorio |

## 1. Base de datos (Turso)

```bash
turso db create beats-prod --location mad   # o la región más cercana a la del VPS
turso db show beats-prod --url              # → TURSO_DATABASE_URL
turso db tokens create beats-prod           # → TURSO_AUTH_TOKEN
```

Las migraciones las aplica la API al arrancar (D-33): no hace falta hacerlo a mano.

**Copias de seguridad.** Turso guarda historial para restaurar a un momento anterior (la ventana depende del plan:
compruébala en el panel). Además, una copia diaria propia fuera de Turso, en el VPS o en otro equipo:

```bash
# ~/bin/beats-db-backup (700) + `crontab -e`: 30 3 * * * ~/bin/beats-db-backup. Requiere el CLI de turso autenticado.
#!/bin/sh
set -e
dir=$HOME/backups/beats; mkdir -p "$dir"
turso db shell beats-prod .dump | gzip > "$dir/beats-$(date +%F).sql.gz"
find "$dir" -name 'beats-*.sql.gz' -mtime +30 -delete
```

Restaurar en una BD nueva: `turso db create beats-restore` y `gunzip -c copia.sql.gz | turso db shell beats-restore`;
después se cambia `TURSO_DATABASE_URL` y `pm2 restart beats`. **Prueba la restauración una vez** antes de necesitarla.

> **Estado (2026-12-08):** la copia diaria **aún no está programada** y el CLI de turso no está instalado en el
> servidor. Antes de desplegar las fases 7–10 (migraciones 0004–0006) se hizo una copia puntual de todas las
> tablas con el propio cliente libSQL de la API (`node --env-file=.env` desde `apps/api`, volcado JSON comprimido,
> permisos 600) en `~/backups/beats/pre-fase11-2026-12-08T13-00-09-475Z.json.gz`. Pendiente en la lista de
> puesta en marcha (§ final).

Los archivos de audio no están en la BD: viven en los buckets. Activa el versionado o una réplica del bucket privado
si el proveedor lo ofrece (son los originales que se venden).

## 2. Almacenamiento (Backblaze B2)

Un único bucket **privado** con todo: originales, portadas y previews. Las portadas y previews se sirven por
`https://api.beats.alejandroquintana.dev/media/…`, que redirige a una URL firmada ([ADR-0013](adr/0013-media-por-redireccion-firmada.md));
así no hace falta bucket público, que en B2 exige método de pago.

1. **Bucket** `beats-app-prod`, tipo *Private*, endpoint `s3.us-east-005.backblazeb2.com` ✅ (creado 2026-12-06).
   En *Lifecycle Settings* conviene *Keep prior versions for this number of days: 30*: con *Keep all versions* los
   archivos borrados o sustituidos siguen ocupando espacio de los 10 GB gratuitos para siempre.
2. **Clave de aplicación:** *Application Keys → Add a New Application Key* → acceso solo a `beats-app-prod`,
   *Read and Write* → `keyID` y `applicationKey` (esta solo se ve una vez) al `.env` del VPS.
3. **CORS** (el panel sube los archivos directamente al bucket con `PUT`). La web de B2 solo ofrece reglas de descarga,
   así que se configura con la CLI oficial, con la *Master Application Key* (o una clave con permiso `writeBuckets`):

   ```bash
   pipx install b2            # o: pip install --user b2
   b2 account authorize       # pide keyID y applicationKey
   b2 bucket update --cors-rules '[{
     "corsRuleName": "beatsWeb",
     "allowedOrigins": ["https://beats.alejandroquintana.dev"],
     "allowedOperations": ["s3_put", "s3_get", "s3_head"],
     "allowedHeaders": ["content-type"],
     "exposeHeaders": ["etag"],
     "maxAgeSeconds": 3600
   }]' beats-app-prod allPrivate
   ```

   Las portadas y el audio no necesitan CORS: `<img>` y `<audio>` siguen la redirección sin él.

| Dónde | Variable | Valor |
|---|---|---|
| VPS | `S3_ENDPOINT` / `S3_REGION` | `https://s3.us-east-005.backblazeb2.com` / `us-east-005` |
| VPS | `S3_BUCKET_PUBLIC` = `S3_BUCKET_PRIVATE` | `beats-app-prod` |
| VPS | `S3_FORCE_PATH_STYLE` | `true` (un solo origen para la CSP) |
| VPS | `PUBLIC_ASSETS_URL` | `https://api.beats.alejandroquintana.dev/media` |
| Vercel | `VITE_ASSETS_URL` | `https://api.beats.alejandroquintana.dev/media` |
| Vercel | `VITE_UPLOAD_ORIGINS` | `https://s3.us-east-005.backblazeb2.com` |

Si más adelante se activa un bucket público con CDN (B2 de pago o Cloudflare R2), basta con apuntar
`PUBLIC_ASSETS_URL` y `VITE_ASSETS_URL` al CDN y usar dos buckets; no hay cambios de código.

## 3. Servidor (VPS)

El VPS del cliente (`deploy@217.154.191.156`, AlmaLinux 10) ya tiene Node 22, PM2 con arranque automático
(`pm2 startup`), Nginx + Certbot y el despliegue común `~/bin/deploy.sh`; las demás apps viven en `~/apps/<nombre>`.
Beats se integra igual ([ADR-0011](adr/0011-despliegue-vps-pm2-nginx.md)).

**ffmpeg** ✅ instalado (2026-12-06, ffmpeg 7.1.5 desde RPM Fusion free con el repositorio CRB habilitado):

```bash
sudo dnf config-manager --set-enabled crb
sudo dnf install -y https://mirrors.rpmfusion.org/free/el/rpmfusion-free-release-10.noarch.rpm
sudo dnf install -y ffmpeg
```

Una sola vez, como `deploy`:

```bash
# 1. Código (el repositorio debe estar en GitHub; si es privado, el VPS necesita una deploy key de solo lectura)
git clone <url-del-repositorio> ~/apps/beats

# 2. Configuración y secretos (ver tabla siguiente)
cp ~/apps/beats/apps/api/.env.production.example ~/apps/beats/apps/api/.env
chmod 600 ~/apps/beats/apps/api/.env
nano ~/apps/beats/apps/api/.env

# 3. Build y primer arranque (las migraciones se aplican solas al arrancar)
cd ~/apps/beats && npm install && npm run build
pm2 start ecosystem.config.cjs && pm2 save
curl -s http://127.0.0.1:4001/health        # → {"status":"ok"}

# 4. Nginx y certificado (el DNS de api.beats.alejandroquintana.dev debe apuntar ya al VPS)
sudo cp ~/apps/beats/deploy/nginx-beats-api.conf /etc/nginx/conf.d/beats-api.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.beats.alejandroquintana.dev --redirect

# 5. Rotación de logs de PM2 (recomendado: hoy no está instalada y los logs de todas las apps crecen sin límite)
pm2 install pm2-logrotate && pm2 set pm2-logrotate:max_size 10M && pm2 set pm2-logrotate:retain 10

# 6. Primer administrador
cd ~/apps/beats/apps/api && node --env-file=.env dist/scripts/create-admin.js --email tu@correo.com --name "Tu nombre"
```

### ICU (idiomas de Node)

El Node 22 de AlmaLinux (`nodejs-22.23.5-1.el10_3`) trae **ICU reducida, solo inglés**. Consecuencias, comprobadas el
2026-12-14: las fechas y precios `es-ES` de correos y contratos salen en inglés («December 14, 2026», «€49.99») e
`Intl.Segmenter`, que satori usa para las imágenes para compartir, **mata el proceso con SIGSEGV**: cada rastreador
que pedía una imagen tumbaba la API unos segundos. Se corrige sin cambiar de Node, con los datos completos de ICU de la
**misma versión** (`node -p process.versions.icu`), publicados por unicode-org:

```bash
v=$(node -p process.versions.icu)              # p. ej. 78.3
mkdir -p ~/icu && cd ~/icu
curl -sSLO https://github.com/unicode-org/icu/releases/download/release-$v/icu4c-$v-data-bin-l.zip
curl -sSLO https://github.com/unicode-org/icu/releases/download/release-$v/SHASUM512.txt
grep "icu4c-$v-data-bin-l.zip$" SHASUM512.txt | sha512sum -c -
python3 -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extract('icudt${v%%.*}l.dat')" icu4c-$v-data-bin-l.zip
rm icu4c-*.zip SHASUM512.txt
cd ~/apps/beats && pm2 delete beats && pm2 start ecosystem.config.cjs && pm2 save   # recoge NODE_ICU_DATA
```

`ecosystem.config.cjs` pasa `NODE_ICU_DATA=~/icu` **solo a beats** y solo si existe `icudt<versión mayor>l.dat`: el
resto de apps del VPS no cambia. **Tras actualizar Node con dnf**, si cambia la versión mayor de ICU hay que repetir los
pasos; mientras tanto la API avisa en el log («Node sin datos de ICU para español») y la imagen para compartir responde
503 en vez de tumbar el proceso (se comprueba `Intl.Segmenter` en un proceso aparte antes del primer render).

### Variables de producción (`apps/api/.env`)

Referencia completa en [08](08-servicios-externos.md); lo específico de producción:

| Variable | Valor en producción |
|---|---|
| `NODE_ENV` | `production` (también lo fija `ecosystem.config.cjs`) |
| `HOST` / `PORT` | `127.0.0.1` / `4001` (el 4000 lo usa `panel`): solo Nginx llega a la API |
| `APP_URL` / `API_URL` | `https://beats.alejandroquintana.dev` / `https://api.beats.alejandroquintana.dev` |
| `TRUST_PROXY` | `1` (Nginx) |
| `COOKIE_DOMAIN` | vacío (cookie del host de la API; basta con que web y API compartan dominio raíz) |
| `APP_SECRET` | 32+ bytes aleatorios: `openssl rand -base64 48`. Rotarlo invalida sesiones y enlaces de descarga enviados |
| `RATE_LIMIT` | `on` (en producción no se puede desactivar) |
| `FFMPEG_PATH` | `ffmpeg` (por defecto) |
| `STRIPE_SECRET_KEY` | Clave **restringida** *live* (`rk_live_…`) con escritura en Checkout Sessions y Refunds, o la secreta `sk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` del endpoint del paso 5 |
| `LOG_LEVEL` | `info` |

Las variables se validan al arrancar: si falta alguna o no es válida, la API no arranca y el motivo aparece en
`pm2 logs beats`. PM2 deja de reintentar tras 10 fallos seguidos.

## 4. Desplegar la API

Con el despliegue común del VPS, igual que el resto de apps:

```bash
npm run ci                                   # en local, antes de subir: no hay pruebas en el servidor
git push origin main
ssh deploy@217.154.191.156 beats             # ~/bin/deploy.sh: git reset, npm install, npm run build, pm2 restart beats
```

La API aplica al arrancar las migraciones pendientes (D-33). Las migraciones son aditivas, así que si una versión
falla basta con volver a la anterior: `git revert` del cambio, `git push` y desplegar de nuevo.

Comprobación: `curl https://api.beats.alejandroquintana.dev/health` → `{"status":"ok"}`.

## 5. Stripe (modo live)

1. Dashboard → Desarrolladores → Webhooks → **Añadir endpoint**:
   `https://api.beats.alejandroquintana.dev/api/v1/payments/webhook/stripe`, con los eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `checkout.session.expired`, `charge.refunded` y `charge.dispute.created`.
2. Copia el secreto de firma en `STRIPE_WEBHOOK_SECRET` y reinicia: `pm2 restart beats`.
3. Ajustes → Emails al cliente: activa los **recibos** de pagos y reembolsos (la plataforma no envía facturas propias, D-07).
4. Datos públicos de la empresa (nombre que ve el cliente en Checkout y en el extracto bancario).

## 6. Web (Vercel)

1. *New Project* → el repositorio → **Root Directory: `apps/web`**. `apps/web/vercel.json` ya fija la instalación y el
   build del monorepo, la salida `dist`, el *fallback* de la SPA y la caché de `/assets`.
2. Variables de entorno (Production), las mismas que usa el build y el middleware:

   | Variable | Valor |
   |---|---|
   | `VITE_API_URL` | `https://api.beats.alejandroquintana.dev/api/v1` (absoluta: el middleware la usa para pedir los metadatos) |
   | `VITE_SITE_URL` | `https://beats.alejandroquintana.dev` |
   | `VITE_ASSETS_URL` | `https://api.beats.alejandroquintana.dev/media` (CSP: `img-src`, `media-src`) |
   | `VITE_UPLOAD_ORIGINS` | `https://s3.us-east-005.backblazeb2.com` (CSP: subidas del panel y destino de las redirecciones de `/media`) |

3. Dominios → añade `beats.alejandroquintana.dev` (registro CNAME que indique Vercel).
4. Comprueba tras el despliegue:
   - `curl -sI https://beats.alejandroquintana.dev/beats` → cabecera `content-security-policy`.
   - `curl -s https://beats.alejandroquintana.dev/beats/<slug> | grep og:title` → título del beat (metadatos del edge).
   - `curl -sI https://beats.alejandroquintana.dev/no-existe` → `404`.
   - `https://beats.alejandroquintana.dev/sitemap.xml` y `/robots.txt`.
   - La consola del navegador sin errores de CSP al reproducir, comprar y subir un archivo desde el panel.
   - Vista previa al compartir un beat: [opengraph.xyz](https://www.opengraph.xyz) o el depurador de cada red.

## 7. Prueba de humo en producción (antes de anunciar la web)

Con Stripe en modo **test** primero (claves `sk_test_…` y un endpoint de webhook de test) y repitiendo después en
*live* con una compra real de importe bajo que luego se reembolsa:

- [ ] Registro → llega el correo de verificación → enlace funciona.
- [ ] Recuperación de contraseña de punta a punta.
- [ ] Panel: crear un beat, subir portada, audio y stems; la preview se genera; publicar.
- [ ] La ficha del beat se comparte con portada y título (Open Graph).
- [ ] Compra con tarjeta `4242 4242 4242 4242` (test) → Stripe redirige a `/compra/completada` → "¡Gracias por tu compra!".
- [ ] Llegan los correos de confirmación y de entrega; los enlaces de descarga y el contrato PDF funcionan.
- [ ] Panel → Ventas: el pedido aparece pagado con sus correos enviados.
- [ ] Reembolso desde el panel → el cliente recibe el correo, la licencia aparece anulada y las descargas dejan de funcionar.
- [ ] Exclusiva: comprarla retira el beat de la venta; "Volver a poner a la venta" tras reembolsarla.
- [ ] Pago abandonado (cerrar Stripe Checkout): el carrito sigue y la reserva de una exclusiva se libera.
- [ ] Stripe → Webhooks → el endpoint muestra entregas con `200`.
- [ ] Formulario de contacto → llega al correo del administrador.

Para depurar webhooks en local contra la cuenta de test: `stripe listen --forward-to localhost:4000/api/v1/payments/webhook/stripe`
([08](08-servicios-externos.md)).

## 8. Operación

| Tarea | Cómo |
|---|---|
| Logs de la API | `pm2 logs beats` (JSON; `pm2 logs beats --raw \| npx pino-pretty` para leerlos). Cada error incluye `requestId`, el mismo que ve el usuario |
| Logs de acceso | `/var/log/nginx/access.log` y `error.log` |
| Estado | `pm2 status`, `pm2 monit`; `/health` desde un monitor externo (UptimeRobot, Better Stack…) con aviso por correo |
| Reiniciar | `pm2 restart beats` (parada ordenada: termina correos y previews en curso, hasta 30 s) |
| Volver a una versión | `git revert` + `git push` + `ssh deploy@217.154.191.156 beats` |
| Correos fallidos | Panel → Correos (reintento automático con *backoff*; reenvío manual de la entrega desde la venta) |
| Pagos a revisar | Panel → Ventas, filtro "En revisión" (también llega una alerta por correo) |
| Memoria | El VPS tiene ~850 MB para todas las apps. PM2 reinicia `beats` si pasa de 300 MB; `free -h` y `pm2 status` para vigilarlo. `pm2 status` solo cuenta la RAM física: para comparar apps hay que sumar `VmSwap` de `/proc/<pid>/status`. `satori`, `resvg` y `pdfkit` se cargan la primera vez que se usan, no al arrancar (unos 30 MB menos en reposo; la primera imagen o PDF tras un reinicio tarda algo más) |
| Actualizar dependencias | `npm outdated` / `npm audit` en desarrollo, `npm run ci` y desplegar |
| Rotar secretos | SMTP, B2, Stripe y Turso: cambiar en `apps/api/.env` y `pm2 restart beats`. `APP_SECRET`: cierra todas las sesiones e invalida los enlaces de descarga enviados (las descargas desde la cuenta siguen funcionando) |

La API no guarda estado en el VPS (BD en Turso, archivos en B2): si el servidor se pierde, se recrea con el paso 3 y una
copia de `apps/api/.env` (guárdala cifrada fuera del servidor, p. ej. en un gestor de contraseñas).
