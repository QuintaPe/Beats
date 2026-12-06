# 12 — Despliegue en producción

Guía paso a paso para poner la plataforma en marcha y mantenerla. Decisiones: [ADR-0011](adr/0011-despliegue-vps-systemd-caddy.md)
(API en VPS) y [ADR-0012](adr/0012-metadatos-seo-en-el-edge.md) (web en Vercel con metadatos en el edge).

```
                    tudominio.com (Vercel)                       api.tudominio.com (VPS)
Navegador ──────▶  SPA + middleware (SEO, CSP) ──── fetch ────▶  Caddy (HTTPS) ─▶ Node API (127.0.0.1:4000)
    │                                                                 │   │   │
    │ portadas y previews                                             │   │   └─▶ Stripe (pagos, webhooks)
    └────────────▶ CDN del bucket público (R2)  ◀── subidas ──────────┘   └─────▶ SMTP (Nodemailer)
                   bucket privado (originales, URLs firmadas 5 min)  ◀──────────── Turso (BD)
```

## 0. Requisitos previos

| Servicio | Qué hace falta |
|---|---|
| Dominio | `tudominio.com` (web) y `api.tudominio.com` (API). **Deben compartir dominio raíz**: la cookie de sesión es `SameSite=Lax` y solo viaja entre sitios del mismo dominio. La web en `*.vercel.app` con la API en otro dominio **no** funciona para iniciar sesión |
| VPS | Debian 12 / Ubuntu 24.04, 1 vCPU y 1 GB de RAM bastan (ffmpeg es el pico). IP fija |
| Turso | Base de datos y token de acceso ([08](08-servicios-externos.md)) |
| Cloudflare R2 (o S3) | Dos buckets (público con dominio propio de CDN, privado) y una clave de acceso |
| SMTP | Proveedor transaccional con SPF, DKIM y DMARC configurados para el dominio de `MAIL_FROM` |
| Stripe | Cuenta activada para cobros reales (modo *live*) |
| Vercel | Proyecto conectado al repositorio |

## 1. Base de datos (Turso)

```bash
turso db create beats-prod --location mad   # o la región más cercana a la del VPS
turso db show beats-prod --url              # → TURSO_DATABASE_URL
turso db tokens create beats-prod           # → TURSO_AUTH_TOKEN
```

Las migraciones se aplican desde el VPS en cada despliegue (paso 4), no hace falta hacerlo a mano.

**Copias de seguridad.** Turso guarda historial para restaurar a un momento anterior (la ventana depende del plan:
compruébala en el panel). Además, una copia diaria propia fuera de Turso, en el VPS o en otro equipo:

```bash
# /etc/cron.daily/beats-db-backup (root, 700). Requiere el CLI de turso autenticado para ese usuario.
#!/bin/sh
set -e
dir=/var/backups/beats; mkdir -p "$dir"
turso db shell beats-prod .dump | gzip > "$dir/beats-$(date +%F).sql.gz"
find "$dir" -name 'beats-*.sql.gz' -mtime +30 -delete
```

Restaurar en una BD nueva: `turso db create beats-restore` y `gunzip -c copia.sql.gz | turso db shell beats-restore`;
después se cambia `TURSO_DATABASE_URL` y se reinicia la API. **Prueba la restauración una vez** antes de necesitarla.

Los archivos de audio no están en la BD: viven en los buckets. Activa el versionado o una réplica del bucket privado
si el proveedor lo ofrece (son los originales que se venden).

## 2. Almacenamiento (R2)

1. Bucket público con dominio de CDN (p. ej. `cdn.tudominio.com`) → `PUBLIC_ASSETS_URL` y `VITE_ASSETS_URL`.
2. Bucket privado, sin acceso público.
3. CORS de ambos buckets: `PUT` desde `https://tudominio.com` con cabecera `Content-Type` (subidas del panel);
   el público, además, `GET` ([08](08-servicios-externos.md#cors-del-bucket)).
4. Clave con permiso de lectura/escritura solo sobre esos dos buckets.

## 3. Servidor (VPS)

Una sola vez, como root:

```bash
# Sistema al día, actualizaciones de seguridad automáticas y cortafuegos
apt update && apt upgrade -y
apt install -y unattended-upgrades ufw git curl ffmpeg debian-keyring debian-archive-keyring apt-transport-https
ufw default deny incoming && ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable
# SSH solo con clave: PasswordAuthentication no y PermitRootLogin prohibit-password en /etc/ssh/sshd_config

# Node.js 22 LTS (NodeSource) y Caddy (repositorio oficial)
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt install -y nodejs
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy

# Usuario sin privilegios y código
useradd --system --create-home --home-dir /srv/beats --shell /bin/bash beats
sudo -u beats git clone <url-del-repositorio> /srv/beats

# Configuración y secretos
install -d -m 750 -o root -g beats /etc/beats
install -m 640 -o root -g beats /srv/beats/apps/api/.env.example /etc/beats/api.env
nano /etc/beats/api.env      # ver tabla siguiente

# Permiso para reiniciar el servicio desde el script de despliegue
echo 'beats ALL=(root) NOPASSWD: /usr/bin/systemctl restart beats-api, /usr/bin/systemctl is-active beats-api' > /etc/sudoers.d/beats
chmod 440 /etc/sudoers.d/beats

# Servicio y proxy
cp /srv/beats/deploy/beats-api.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable beats-api
cp /srv/beats/deploy/Caddyfile /etc/caddy/Caddyfile   # cambia api.tudominio.com por el dominio real
```

El DNS de `api.tudominio.com` (registro A/AAAA) debe apuntar al VPS **antes** de recargar Caddy: así obtiene el
certificado. Después: `systemctl reload caddy`.

### Variables de producción (`/etc/beats/api.env`)

Formato `CLAVE=valor`, una por línea y **sin comillas** (lo leen systemd y `node --env-file`). Referencia completa en
[08](08-servicios-externos.md); lo específico de producción:

| Variable | Valor en producción |
|---|---|
| `NODE_ENV` | `production` (también lo fija la unidad systemd) |
| `HOST` / `PORT` | `127.0.0.1` / `4000`: solo Caddy llega a la API |
| `APP_URL` / `API_URL` | `https://tudominio.com` / `https://api.tudominio.com` |
| `TRUST_PROXY` | `1` (Caddy) |
| `COOKIE_DOMAIN` | vacío (cookie del host de la API; basta con que web y API compartan dominio raíz) |
| `APP_SECRET` | 32+ bytes aleatorios: `openssl rand -base64 48`. Rotarlo invalida sesiones y enlaces de descarga enviados |
| `RATE_LIMIT` | `on` (en producción no se puede desactivar) |
| `STRIPE_SECRET_KEY` | Clave **restringida** *live* (`rk_live_…`) con escritura en Checkout Sessions y Refunds, o la secreta `sk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` del endpoint del paso 5 |
| `LOG_LEVEL` | `info` |

Las variables se validan al arrancar: si falta alguna o no es válida, la API no arranca y el motivo aparece en
`journalctl -u beats-api`.

## 4. Desplegar la API

Primer despliegue y siguientes, como `beats`:

```bash
sudo -iu beats
/srv/beats/deploy/deploy.sh v1.0.0      # etiqueta, rama o commit
```

El script ([deploy/deploy.sh](../deploy/deploy.sh)): descarga la versión, `npm ci`, compila, ejecuta las pruebas de la
API, aplica las migraciones, reinicia el servicio y comprueba `/health`. Si la API no responde en 20 s, vuelve
automáticamente a la versión anterior (las migraciones son aditivas, la versión anterior funciona con el esquema nuevo).

Primer administrador (una vez):

```bash
cd /srv/beats/apps/api && node --env-file=/etc/beats/api.env dist/scripts/create-admin.js --email tu@correo.com --name "Tu nombre"
```

Comprobación: `curl https://api.tudominio.com/health` → `{"status":"ok"}`.

## 5. Stripe (modo live)

1. Dashboard → Desarrolladores → Webhooks → **Añadir endpoint**:
   `https://api.tudominio.com/api/v1/payments/webhook/stripe`, con los eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `checkout.session.expired`, `charge.refunded` y `charge.dispute.created`.
2. Copia el secreto de firma en `STRIPE_WEBHOOK_SECRET` y reinicia: `sudo systemctl restart beats-api`.
3. Ajustes → Emails al cliente: activa los **recibos** de pagos y reembolsos (la plataforma no envía facturas propias, D-07).
4. Datos públicos de la empresa (nombre que ve el cliente en Checkout y en el extracto bancario).

## 6. Web (Vercel)

1. *New Project* → el repositorio → **Root Directory: `apps/web`**. `apps/web/vercel.json` ya fija la instalación y el
   build del monorepo, la salida `dist`, el *fallback* de la SPA y la caché de `/assets`.
2. Variables de entorno (Production), las mismas que usa el build y el middleware:

   | Variable | Valor |
   |---|---|
   | `VITE_API_URL` | `https://api.tudominio.com/api/v1` (absoluta: el middleware la usa para pedir los metadatos) |
   | `VITE_SITE_URL` | `https://tudominio.com` |
   | `VITE_ASSETS_URL` | URL del CDN del bucket público (CSP: `img-src`, `media-src`) |
   | `VITE_UPLOAD_ORIGINS` | Endpoints S3 de los dos buckets, separados por espacios (CSP: `connect-src` del panel) |

3. Dominios → añade `tudominio.com` (y `www` redirigiendo a él).
4. Comprueba tras el despliegue:
   - `curl -sI https://tudominio.com/beats` → cabecera `content-security-policy`.
   - `curl -s https://tudominio.com/beats/<slug> | grep og:title` → título del beat (metadatos del edge).
   - `curl -sI https://tudominio.com/no-existe` → `404`.
   - `https://tudominio.com/sitemap.xml` y `/robots.txt`.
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
| Logs de la API | `journalctl -u beats-api -f` (JSON; `| npx pino-pretty` para leerlos). Cada error incluye `requestId`, el mismo que ve el usuario |
| Logs de acceso | `/var/log/caddy/beats-api.log` |
| Estado | `systemctl status beats-api`; `/health` desde un monitor externo (UptimeRobot, Better Stack…) con aviso por correo |
| Reiniciar | `sudo systemctl restart beats-api` (parada ordenada: termina correos y previews en curso) |
| Volver a una versión | `deploy/deploy.sh <etiqueta-anterior>` |
| Correos fallidos | Panel → Correos (reintento automático con *backoff*; reenvío manual de la entrega desde la venta) |
| Pagos a revisar | Panel → Ventas, filtro "En revisión" (también llega una alerta por correo) |
| Actualizar dependencias | `npm outdated` / `npm audit` en desarrollo, `npm run ci` y desplegar una etiqueta nueva |
| Rotar secretos | SMTP, R2, Stripe y Turso: cambiar en `/etc/beats/api.env` y reiniciar. `APP_SECRET`: cierra todas las sesiones e invalida los enlaces de descarga enviados (las descargas desde la cuenta siguen funcionando) |

Un VPS sin estado propio: si se pierde, se recrea con los pasos 3 y 4 y la copia de `/etc/beats/api.env`
(guárdala cifrada fuera del servidor, p. ej. en un gestor de contraseñas).
