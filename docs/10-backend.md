# 10 — Guía del backend (`apps/api`)

Estado: **Fase 4 completada** (2026-12-06): catálogo, panel, checkout con Stripe, emisión de licencias, descargas
protegidas, reembolsos y ventas en el panel.

## 1. Puesta en marcha en local

Requisitos: Node ≥ 22, ffmpeg en el `PATH`, la [Stripe CLI](https://docs.stripe.com/stripe-cli) para recibir webhooks
en local (ver [08 §Stripe](08-servicios-externos.md#stripe)) y un SMTP de desarrollo (recomendado [Mailpit](https://mailpit.axllent.org/):
SMTP en `localhost:1025`, bandeja web en `http://localhost:8025`).

```bash
npm install                                  # en la raíz (workspaces)
cp apps/api/.env.example apps/api/.env       # y rellenar APP_SECRET, S3_*, etc.
mkdir -p apps/api/data                       # si usas TURSO_DATABASE_URL=file:./data/dev.db
npm run db:migrate                           # aplica migraciones
npm run create-admin -- --email tu@correo.com --name "Tu Nombre"
npm run dev:api                              # http://localhost:4000  (logs legibles con pino-pretty)
```

Para almacenamiento en local hay dos opciones: un bucket de desarrollo en R2, o MinIO
(`S3_ENDPOINT=http://localhost:9000`, `S3_FORCE_PATH_STYLE=true`). Los buckets deben permitir CORS `PUT` desde el
origen del frontend para las subidas directas del panel.

| Script (raíz) | Qué hace |
|---|---|
| `npm run dev:api` | Compila `@beats/shared` y arranca la API en modo watch |
| `npm run build` | Compila `shared` y la API a `apps/api/dist` |
| `npm test` | Pruebas (Vitest + Supertest) de todos los paquetes |
| `npm run typecheck` | Comprobación de tipos de todos los paquetes |
| `npm run db:migrate` | Migraciones pendientes (usa `apps/api/.env`) |
| `npm run create-admin -- --email … --name …` | Crea/promueve un administrador (pide la contraseña sin mostrarla, o `ADMIN_PASSWORD`) |

Al arrancar, el servidor **aplica las migraciones pendientes** (D-33) y **se niega a arrancar** si falta alguna variable
de entorno o una migración ya aplicada fue modificada, con un mensaje que indica cuál.

## 2. Estructura

```
apps/api/
├── migrations/                 0001_init.sql · 0002_default_catalog_config.sql · 0003_checkout.sql · 0004_services.sql · 0005_products.sql · 0006_brand.sql
├── src/
│   ├── app.ts                  Ensambla Express (middlewares, routers, errores). Sin listen → testable
│   ├── server.ts               Arranque: config, BD, servicios, jobs, cierre ordenado (SIGTERM)
│   ├── context.ts              AppContext: dependencias inyectadas (config, db, logger, storage, mailer, audio, payments)
│   ├── config/env.ts           Variables de entorno validadas con Zod → objeto Config tipado
│   ├── db/                     client.ts (Executor, tx, helpers) · migrator.ts
│   ├── lib/                    errors, crypto (uuidv7, tokens, HMAC), password (scrypt), audit, slug, time…
│   ├── middleware/             auth (sesión/roles/cookies), csrf, rateLimit, errorHandler
│   ├── services/               storage (S3/R2), mailer (cola), audio (ffmpeg), payments (Stripe), brand
│   ├── emails/                 layout.ts (maquetación) · templates.ts (catálogo tipado de correos)
│   ├── jobs/scheduler.ts       Tareas periódicas en proceso
│   ├── modules/
│   │   ├── auth/               registro, login, sesiones, recuperación, verificación, cuenta
│   │   ├── beats/              gestión de beats (repository · service · routes) + previews
│   │   ├── catalog/            catálogo público, detalle, reproducciones
│   │   ├── licenses/           tipos de licencia
│   │   ├── taxonomy/           géneros y etiquetas
│   │   ├── uploads/            subidas prefirmadas y limpieza
│   │   ├── services/           servicios online y presenciales (sin pago: se consultan por contacto)
│   │   ├── products/           productos digitales (drumkits, plantillas): tienda pública y panel
│   │   ├── contact/            formulario (con servicio consultado) y bandeja de mensajes
│   │   ├── settings/           ajustes del sitio y voice tag
│   │   ├── checkout/           presupuesto, sesión de pago, reservas, cancelación, caducidad
│   │   ├── payments/           webhook de Stripe y procesamiento de eventos (venta, caducidad, reembolso, disputa)
│   │   ├── orders/             pedidos y licencias del cliente; ventas, reembolso y reenvío en el panel
│   │   ├── downloads/          descargas protegidas (beats y productos), enlaces firmados y contrato PDF
│   │   └── admin/              usuarios, registro de correos, estadísticas
│   └── scripts/                migrate.ts · create-admin.ts
└── test/                       helpers.ts (dobles de S3 y SMTP) + *.test.ts
```

### Capas

- **Rutas** (`*.routes.ts` o el router del módulo): capa HTTP. Validan la entrada con los esquemas Zod de
  `@beats/shared` (`parse(schema, req.body)`), llaman al servicio y dan forma a la respuesta.
- **Servicios** (`*.service.ts`): reglas de negocio y transacciones. No conocen Express.
- **Repositorios** (`*.repository.ts`): SQL parametrizado. Reciben un `Executor` (cliente o transacción abierta),
  así la misma función sirve dentro y fuera de una transacción.
- Los módulos pequeños (taxonomía, servicios, contacto, ajustes) agrupan las tres capas en un archivo: separarlas no aportaría nada.

## 3. Convenciones

| Tema | Convención |
|---|---|
| Errores | Lanzar `AppError` (o `notFound`, `conflict`…) con un `code` estable. Express 5 propaga los errores async al manejador central |
| Validación | Siempre con esquemas de `@beats/shared`; los objetos de entrada son `strictObject` (campos extra → 400) |
| Actualizaciones parciales | `parsePatch(schema.partial(), body)`, nunca `parse`: con `.partial()` Zod rellena los `.default()` de los campos no enviados y los sobrescribiría. Devuelve solo lo enviado (`test/patch.test.ts`) |
| SQL | Solo parámetros `?`. Las columnas de ordenación salen de mapas cerrados (`ORDER` en catálogo). `LIKE` con `escapeLike` |
| Transacciones | `db.tx(async (tx) => …)`; todo lo que deba ser atómico usa `tx` como `Executor` |
| Auditoría | Toda escritura del panel llama a `audit(tx, …)` dentro de la misma transacción |
| IDs | `uuidv7()`; nunca autoincrementales expuestos |
| Fechas | ISO-8601 UTC (`nowIso()`) |
| Dinero | Céntimos enteros |
| Archivos | Nunca atraviesan Express; claves de objeto generadas por el servidor |

### Cómo añadir…

- **Una migración:** crear `migrations/000N_descripcion.sql` (nunca editar una ya aplicada: el runner lo detecta por
  checksum y aborta). Ejecutar `npm run db:migrate`.
- **Un correo:** declarar sus datos en `EmailTemplates` y su render en `templates` (`src/emails/templates.ts`).
  Enviar con `ctx.mailer.queue('nombre', destinatario, datos)`: el compilador comprueba que los datos encajan.
  Si el correo depende de una transacción (p. ej. una venta), usar `mailer.enqueue(tx, …)` dentro y
  `mailer.send(ids)` después del commit: si la transacción se revierte, el correo no existe.
  Maquetar con las piezas de `src/emails/layout.ts`, que siguen el estilo de la web (ADR-0015): `eyebrow` (etiqueta
  verde) + `h1(texto, palabraEnVerde)`, `pill` para licencias y estados, `table` con total grande, `panel`/`chip` para
  descargas y `button` (primario o `secondary`). La fuente de los títulos se carga desde la web
  (`/fonts/archivo-italic.woff2`, con CORS abierto en `vercel.json`); Gmail y otros clientes que no cargan fuentes
  usan condensadas de sistema, así que el correo debe leerse bien sin ella.
- **Un endpoint de admin:** montarlo bajo el router `admin` de `app.ts`; hereda `requireAuth` + `requireRole('admin')`.

## 4. Piezas clave

### Sesiones (ADR-0002)
Cookie `bt_session` httpOnly, `SameSite=Lax`, `Secure` en producción. En BD solo el SHA-256 del token.
Caducidad deslizante: 30 días (clientes) / 12 h (admins), renovada como mucho cada 5 minutos para no escribir en cada
petición. Cambiar o restablecer la contraseña cierra las demás sesiones.

### Cola de correo (ADR-0008)
`mailer.queue()` inserta en `email_log` y envía en segundo plano. Fallos → reintentos a 1, 5, 15 y 60 min; tras 5
intentos queda `failed` y el admin puede reenviarlo (`POST /admin/emails/:id/retry`). Cada envío "reclama" su fila con
un `UPDATE` condicional, así dos procesos nunca envían el mismo correo. El contenido se borra al enviarse.

### Previews (ADR-0007, decisión D-05)
1. El admin sube el voice tag una vez (`PUT /admin/settings/voice-tag`) y los originales de cada beat.
2. `POST /admin/beats/:id/preview` (opciones: `startSeconds`, `durationSeconds` o `null` para el beat completo,
   `tagIntervalSeconds`) marca `preview_status = processing` y responde 202.
3. Un trabajador en proceso (una preview a la vez) descarga el WAV (o MP3) y el tag del bucket privado, genera con
   ffmpeg un MP3 128 kbps con el tag cada N segundos, calcula la duración del original y la forma de onda (200 picos)
   de la preview, la sube al bucket público y sustituye la anterior.
4. Si falla, `preview_status = failed` con el motivo visible en el panel. Si el servidor se reinicia a mitad, al
   arrancar se marcan como fallidas para reintentarlas.

Si se cambia el audio original, la preview **no** se regenera sola: el panel debe ofrecer "Regenerar preview".

### Reglas de publicación
Un beat solo puede publicarse con: portada, preview lista, al menos una licencia activa y habilitada, y todos los
archivos que exigen sus licencias (p. ej. Premium → MP3 + WAV). Mientras está publicado, se rechazan los cambios que
romperían estas reglas (quitar un archivo necesario, deshabilitar todas las licencias). `GET /admin/beats/:id`
devuelve `publishProblems` para mostrarlos en el panel.

Un **producto** solo puede publicarse con portada, archivo y precio > 0. Publicado, no se le puede quitar la portada
ni el archivo ni dejarlo sin precio (`BREAKS_PUBLISHED`); la demo es opcional. `GET /admin/products/:id` devuelve
también `publishProblems`.

### Borrado frente a archivado
- **Eliminar** solo si el beat nunca se vendió; borra también sus archivos del almacenamiento.
- **Archivar** lo retira del catálogo conservando historial y descargas de los compradores.
- Los productos siguen la misma regla: con ventas solo se archivan (`PRODUCT_HAS_ORDERS`), y quien los compró los
  sigue descargando.
- Las licencias en uso no se borran: se desactivan. La exclusividad de una licencia ya vendida no puede cambiarse.

### Tareas periódicas (`server.ts`)
| Tarea | Frecuencia |
|---|---|
| Reintentos de correo | 30 s |
| Limpieza de sesiones y tokens caducados | 1 h |
| Limpieza de subidas abandonadas (> 24 h en `pending`) | 6 h |
| Caducidad de pedidos pendientes y liberación de reservas (`orders-expiry`) | 1 min |

### Compra (ADR-0006, ADR-0010)
Flujo completo en [05](05-compras-y-licencias.md). Piezas:
- `checkout.service.ts` — `priceItems` (única validación de líneas, usada por el presupuesto, por el checkout y como
  detalle del 409; `priceBeat` y `priceProduct` según el `kind` de la línea, ADR-0014), `createSession` (idempotencia, cancelación del checkout anterior, reserva atómica, sesión de Stripe
  fuera de la transacción), `cancel`, `releaseBeat`.
- `payments.service.ts` — `handle(event)`: registro idempotente en `payment_events`, una transacción por evento,
  revalidación del pago, emisión de licencias, encolado de correos; reembolso automático tras el commit si no cuadra.
- `services/licensePdf.ts` — maqueta del contrato de licencia en PDF (pdfkit, cargado al usarse).
- `services/payments.ts` — interfaz `PaymentGateway` e implementación con Stripe; `mapStripeEvent` traduce los eventos.
- `downloads.ts` — tokens HMAC `grantId.kind.expira.firma`, comprobación de licencia, registro y 302; contrato PDF
  (solo beats). `grantFiles` da los archivos de una compra: los tipos del snapshot en los beats y el archivo actual
  en los productos (`kind = file`).

## 5. Producción

API en el VPS con PM2 y Nginx (ADR-0011): proceso `beats` definido en `ecosystem.config.cjs`, `HOST=127.0.0.1`,
`PORT=4001`, `TRUST_PROXY=1`, secretos en `apps/api/.env`, despliegue con el `deploy.sh` común del VPS y administrador
con `npm run create-admin:prod`. Guía completa en [12](12-despliegue.md).

## 6. Pruebas

`npm test` ejecuta 113 pruebas contra una base libSQL real en archivo temporal (con las migraciones reales), un doble de
S3 en memoria, un transporte SMTP que captura los mensajes y un doble de la pasarela que firma y verifica los webhooks
con la librería real de Stripe. La generación de previews usa **ffmpeg real** (se omite si no está instalado).

| Archivo | Cubre |
|---|---|
| `unit.test.ts` | uuidv7, scrypt, slugs, configuración, escape de plantillas de correo, migraciones (checksum, rollback), formato de texto de los servicios (`parseRichText`) |
| `services.test.ts` | Carga inicial (9 servicios y textos), API pública (activos, orden, categoría, slug), panel (permisos, slug único, regla de precio, ocultar, cambio de categoría, reordenar), contacto con servicio y contacto alternativo, borrado que conserva el nombre en los mensajes |
| `patch.test.ts` | Las actualizaciones parciales (licencia, beat, género, ajustes) no devuelven a sus valores por defecto los campos no enviados |
| `products.test.ts` | Productos: permisos, qué falta para publicar, tipos de archivo, producto publicado protegido, demo pública, sustitución del archivo; catálogo y sitemap; carrito mixto (presupuesto, líneas de Stripe, venta, correo con condiciones y un solo PDF, «Mis compras», descargas por sesión y enlace, sin PDF), ya comprado, borrar con ventas, archivado, reembolso, pago duplicado, carritos antiguos sin `kind` |
| `migration-0005.test.ts` | La migración 0005 sobre ventas reales: conserva filas, orden y datos, `foreign_key_check` vacío, sin tablas `_new`, restricciones vigentes (exclusiva única, RESTRICT, `CHECK` por tipo, producto único por pedido y por cliente) y textos de productos |
| `migration-0006.test.ts` | La migración 0006 cambia el nombre genérico a «MPR Beats» y respeta uno personalizado |
| `auth.test.ts` | Registro, login, logout, verificación, recuperación (un solo uso, último token), cambio de contraseña, RBAC, CSRF, CORS, formato de errores, helmet, rate limit |
| `beats.test.ts` | Subidas (validación, buckets, verificación), CRUD de beats, reglas de publicación, pipeline de preview, catálogo (filtros, orden, escape), reproducciones, precios por beat, licencias desactivadas, exclusiva vendida, archivado y borrado |
| `contact.test.ts` | Contacto (avisos, Reply-To, honeypot, validación), bandeja de mensajes, cola de correo (backoff, fallos, reenvío, sin duplicados), ajustes del sitio |
| `checkout.test.ts` | Presupuesto, compra completa por webhook (licencias, contadores, correos, descargas, enlaces del correo, PDF), webhook duplicado y firma falsa, idempotencia, licencia ya comprada, fallo de Stripe, **dos checkouts simultáneos de la misma exclusiva**, bloqueo durante la reserva (D-08), exclusiva con pagos pendientes ajenos, un checkout por cliente, venta exclusiva y licencias previas (D-09), caducidad (job y webhook), liberación manual, importe que no cuadra, pago duplicado, pago tardío, reembolso y disputa, volver a poner a la venta, tokens alterados o caducados, panel de ventas e historial; eliminar (borrado o anonimizado con compras, nunca con un pago en curso) y desactivar usuarios, sin tocar la propia cuenta ni otros admins (D-60) |
| `media.test.ts` | `/media` (ADR-0013): redirección firmada y cacheable de portadas y previews; nunca originales, objetos pendientes ni claves manipuladas; ventana de firma |

Las pruebas E2E de toda la plataforma (Playwright) están en [13](13-pruebas.md).
