# 04 — API REST

Base: `/api/v1`. JSON en todas las respuestas. Autenticación por cookie de sesión httpOnly.

Leyenda: ✅ implementado · 🔒 requiere sesión · 🛡️ requiere rol `admin`.

## Convenciones

- **Cabeceras obligatorias** en `POST/PUT/PATCH/DELETE`: `X-Requested-With: <cualquier valor>` (protección CSRF) y
  `Content-Type: application/json`. El frontend debe usar `credentials: 'include'`.
- **Errores** con formato único:
  ```json
  { "error": { "code": "BEAT_NOT_AVAILABLE", "message": "Texto para el usuario", "details": [], "requestId": "…" } }
  ```
  | HTTP | Cuándo | Códigos habituales |
  |---|---|---|
  | 400 | Validación | `VALIDATION_ERROR` (con `details: [{path, message}]`), `INVALID_JSON`, `WEAK_PASSWORD`, `INVALID_TOKEN` |
  | 401 | Sin sesión / credenciales | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
  | 403 | Sin permiso / CSRF | `FORBIDDEN`, `ACCOUNT_DISABLED`, `CSRF_HEADER`, `CSRF_ORIGIN` |
  | 404 | No existe | `NOT_FOUND`, `ROUTE_NOT_FOUND` |
  | 409 | Conflicto de estado | `EMAIL_IN_USE`, `DUPLICATE`, `BREAKS_PUBLISHED`, `BEAT_HAS_SALES`, `LICENSE_IN_USE`, `PREVIEW_IN_PROGRESS`… |
  | 413 | Cuerpo > 100 kB | `PAYLOAD_TOO_LARGE` |
  | 422 | Regla de negocio | `NOT_PUBLISHABLE` (con lista en `details`), `INVALID_ASSET`, `UPLOAD_INVALID`, `NO_VOICE_TAG`… |
  | 429 | Rate limit | `RATE_LIMITED` |
  | 500 | Inesperado | `INTERNAL_ERROR` (sin detalles; buscar el `requestId` en los logs) |
- **Paginación:** `?page=1&pageSize=24` (máx. 100) → `{ items, page, pageSize, total }`.
- **Tipos:** todas las formas de entrada y salida están en `@beats/shared` (esquemas Zod y tipos `BeatListItem`,
  `BeatDetail`, `AdminBeat`, `LicenseDTO`, `PublicUser`…).
- **Trazabilidad:** cada respuesta lleva `X-Request-Id` (se acepta uno entrante).

## Salud

| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/health` (fuera de `/api/v1`) | Comprueba la BD. Para el *health check* del hosting |

## Portadas y previews

| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/media/<clave>` (fuera de `/api/v1`) | Solo objetos públicos `ready` de `media_assets` → `302` a una URL firmada estable durante la hora (`Cache-Control: public, max-age=<resto de la hora>`); cualquier otra clave → `404`. Límite propio: 1500 / 5 min / IP. ADR-0013 |

## Autenticación y cuenta

| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | POST | `/auth/register` | `{name, email, password}` → 201 + cookie + correo de bienvenida con verificación |
| ✅ | POST | `/auth/login` | `{email, password}` → cookie. Rate limit por IP y por correo |
| ✅ | POST | `/auth/logout` | Borra la sesión en servidor y la cookie |
| ✅ | GET | `/auth/me` | `{ user }` o `{ user: null }` |
| ✅ | POST | `/auth/forgot-password` | `{email}` → siempre 200 (sin enumeración) |
| ✅ | POST | `/auth/reset-password` | `{token, password}` → token de un solo uso; cierra todas las sesiones |
| ✅ | POST | `/auth/verify-email` | `{token}` |
| ✅ | POST | `/auth/resend-verification` 🔒 | Reenvía el correo de verificación |
| ✅ | PATCH | `/account/profile` 🔒 | `{name}` |
| ✅ | POST | `/account/password` 🔒 | `{currentPassword, newPassword}`; cierra las demás sesiones |

Enlaces que generan los correos (rutas que debe implementar el frontend): `/verificar-email?token=…`,
`/restablecer-contrasena?token=…`, `/recuperar-contrasena`, `/admin/mensajes/:id`.

## Catálogo público

| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/catalog/beats` | Filtros: `q` (título o etiqueta), `genre` (slug), `tag` (slug), `bpmMin`, `bpmMax`, `keyRoot` (`C`…`B`, `C#`), `keyMode` (`major`/`minor`), `availableOnly=true`, `sort=newest\|popular\|price_asc\|price_desc`, paginación. Cada `BeatListItem` trae `wavePeaks`: 48 picos (máximo de cada tramo de los 200 de la preview) para dibujar la onda en listas y reproductor; `null` sin preview |
| ✅ | GET | `/catalog/beats/featured` | Hasta 8 destacados disponibles |
| ✅ | GET | `/catalog/beats/:slug` | `BeatDetail`: licencias ofrecidas con `purchasable` calculado en servidor, forma de onda, moneda |
| ✅ | POST | `/catalog/beats/:id/play` | Cuenta una reproducción (1 por IP, beat y 10 min; el exceso se ignora con 204) |
| ✅ | GET | `/catalog/genres` · `/catalog/tags` · `/catalog/keys` | Valores de filtro con beats publicados (con `beatCount`) |
| ✅ | GET | `/licenses` | Licencias activas con condiciones (página comparativa). `fileTypes` en orden MP3 · WAV · Stems |
| ✅ | GET | `/site/settings` | Nombre del sitio («MPR Beats» por defecto), descripción de la portada (`heroTagline`), "Sobre nosotros", redes y textos de servicios y productos. Fuera de `settings`, `shareImageUrl`: la imagen general para redes (ADR-0016) |
| ✅ | GET | `/services` | Servicios activos (`?category=online\|studio`), ordenados por categoría y `sortOrder`. `Cache-Control: no-cache` |
| ✅ | GET | `/services/:slug` | Ficha de un servicio activo (404 si no existe o está oculto) |
| ✅ | GET | `/products` | Productos publicados (`?type=drumkit\|vocal_template\|other`) → `ProductDTO[]` (portada y demo públicas; del archivo solo el tamaño). `Cache-Control: no-cache` |
| ✅ | GET | `/products/:slug` | Ficha de un producto publicado (404 si no existe, es borrador o está archivado) |
| ✅ | POST | `/contact` | `{name, email, subject, message, serviceId?, replyContact?, website?}` (`website` = honeypot oculto) → 202. Un `serviceId` que ya no existe no impide el envío: se guarda sin servicio |
| ✅ | GET | `/sitemap.xml` | Fuera de `/api/v1`. Páginas públicas, beats y productos publicados (`APP_URL` como base). Caché 1 h. ADR-0009 |
| ✅ | GET | `/og/beats/:slug.jpg` · `/og/products/:slug.jpg` (y `.png`, URL antiguas) | Imagen para compartir en redes (JPEG 1200×630, < 300 KB para WhatsApp) de un beat o producto publicado: portada centrada sobre su color difuminado, título, datos y precio. Sin sesión; caché 1 día (`?v=` cambia al editar). Límite 120 / 5 min / IP. La ficha (`BeatDetail`, `ProductDTO`) trae su URL absoluta en `shareImageUrl`. `/og/site.jpg`: imagen general de la web (marca, portadas de los 5 últimos beats y lema) para las páginas sin imagen propia. ADR-0016

**Caché HTTP de las lecturas públicas:** listados del catálogo `max-age` 15–30 s (con `stale-while-revalidate`);
ajustes del sitio, licencias, géneros, etiquetas y tonalidades `no-cache` (el navegador revalida con ETag y recibe
304 si nada cambió), para que lo que se edita en el panel se vea al momento. Sesión y panel: `no-store`.

`popular` ordena por `reproducciones + ventas × 25`. Los beats vendidos en exclusiva se listan (con
`availability: "sold_exclusive"` y `priceFromCents: null`) salvo que se pida `availableOnly=true`.

## Compra y descargas

Detalle del flujo, reservas y casos límite en [05](05-compras-y-licencias.md) y [ADR-0010](adr/0010-pasarela-webhooks-y-reglas-de-reserva.md).

| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | POST | `/checkout/quote` | `{items}` (1–20) con líneas `{kind: "beat", beatId, licenseId}` o `{kind: "product", productId}`; sin `kind` es un beat (carritos guardados antes de la Fase 9). Cada beat y cada producto una sola vez → `{quote}` con precios y disponibilidad reales; cada línea trae `kind`, `title`, `slug`, `licenseName` (licencia o tipo de producto) y `problem` (`NOT_FOUND`, `NOT_PUBLISHED`, `LICENSE_UNAVAILABLE`, `SOLD_EXCLUSIVE`, `RESERVED`, `ALREADY_OWNED`) o `null`, con su mensaje según el tipo de línea. Público |
| ✅ | POST | `/checkout/session` 🔒 | `{items, idempotencyKey (UUID)}` → 201 `{orderId, url}` (URL de Stripe Checkout). 409 `CART_CHANGED` (con el presupuesto actualizado en `details`), 409 `EXCLUSIVE_UNAVAILABLE`, 409 `IDEMPOTENCY_CONFLICT`, 502 `PAYMENT_PROVIDER_ERROR` |
| ✅ | GET | `/checkout/orders/:id` 🔒 | `{order}` del propio cliente (página de compra completada, con *polling*) |
| ✅ | POST | `/checkout/orders/:id/cancel` 🔒 | Cancela un pedido pendiente propio y libera sus reservas (vuelta desde Stripe sin pagar). 204 |
| ✅ | POST | `/payments/webhook/stripe` | Webhook firmado: cuerpo *raw*, sin CSRF ni sesión. 400 firma no válida; 500 si falla el procesamiento (Stripe reintenta) |
| ✅ | GET | `/account/orders` 🔒 | Historial: pagados, reembolsados, en revisión y el pendiente en curso |
| ✅ | GET | `/account/licenses` 🔒 | «Mis compras»: licencias de beats y productos (`kind`), con sus archivos descargables (`files`) y, en los productos, sus condiciones de uso (`terms`) |
| ✅ | GET | `/downloads/:grantId/:kind` 🔒 | Beats: `kind` = `mp3` · `wav` · `stems`; productos: `file` (su archivo actual). Registra la descarga y 302 a URL firmada (5 min). `pdf` → contrato de licencia, solo en beats (404 en productos). 404 si no es del usuario, 403 `LICENSE_REVOKED` |
| ✅ | GET | `/downloads/link/:token` | Enlace del correo (HMAC, 7 días), sin sesión. Si caducó o la licencia está anulada, redirige a `/cuenta?aviso=…` |

Las descargas usan el limitador `downloads` (30/hora por IP).

## Administración 🛡️ — prefijo `/admin`

### Beats
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/admin/beats` | `q`, `status`, paginación → `AdminBeat[]` |
| ✅ | POST | `/admin/beats` | `{title, bpm, genreId?, keyRoot?, keyMode?, description?, tagIds?, isFeatured?, slug?}` → borrador con todas las licencias activas a su precio por defecto |
| ✅ | GET | `/admin/beats/:id` | `{ beat, publishProblems }` |
| ✅ | PATCH | `/admin/beats/:id` | Campos parciales |
| ✅ | DELETE | `/admin/beats/:id` | Solo si nunca se vendió (si no, 409 `BEAT_HAS_SALES` → archivar) |
| ✅ | PUT | `/admin/beats/:id/licenses` | `{licenses: [{licenseId, priceCents, isEnabled}]}` (lista completa) |
| ✅ | PUT | `/admin/beats/:id/cover` | `{assetId}` de un asset `cover` listo |
| ✅ | PUT/DELETE | `/admin/beats/:id/files/:fileType` | `mp3` · `wav` · `stems`; `PUT` con `{assetId}` |
| ✅ | POST | `/admin/beats/:id/preview` | `{startSeconds?, durationSeconds?, tagIntervalSeconds?}` → 202, generación en segundo plano (consultar `previewStatus`) |
| ✅ | POST | `/admin/beats/:id/publish` · `/unpublish` · `/archive` | Cambios de estado (publicar valida requisitos) |
| ✅ | POST | `/admin/beats/:id/release-reservation` | Cancela el pedido que reserva la exclusiva y libera el beat. 409 `NOT_RESERVED` |
| ✅ | POST | `/admin/beats/:id/restore-availability` | Vuelve a poner a la venta un beat `sold_exclusive` si no queda ninguna exclusiva activa (tras un reembolso). 422 `EXCLUSIVE_ACTIVE` |

### Subidas
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | POST | `/admin/uploads` | `{kind: cover\|audio\|stems\|voice_tag\|preview\|document, filename, contentType, size}` → `UploadTicket` (`uploadUrl` PUT, 15 min) |
| ✅ | POST | `/admin/uploads/:assetId/complete` | Verifica tamaño y tipo en el bucket y marca el asset como listo |

Límites (`UPLOAD_RULES` en `@beats/shared`): portada 5 MB (JPEG/PNG/WebP/AVIF), audio 300 MB (MP3/WAV),
stems 2 GB (ZIP), voice tag 10 MB, demo de producto (`preview`) 30 MB (MP3, pública), archivo de producto
(`document`) 2 GB (ZIP, privado).

### Licencias, géneros y etiquetas
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET/POST | `/admin/licenses` | Listado (incluye inactivas) / crear |
| ✅ | GET/PATCH/DELETE | `/admin/licenses/:id` | `GET` incluye `usage {offers, sold}`; `DELETE` solo si no está en uso |
| ✅ | GET/POST | `/admin/genres` · `/admin/tags` | Listado con `beatCount` / crear (etiquetas: idempotente por nombre) |
| ✅ | PATCH/DELETE | `/admin/genres/:id` · `/admin/tags/:id` | Editar / eliminar |

> **Actualizaciones parciales** (todos los `PATCH` y el `PUT /admin/settings`): solo cambian los campos enviados.
> `parsePatch` descarta los valores por defecto que Zod rellenaría en los campos ausentes.

### Servicios (Fase 7)
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET/POST | `/admin/services` | Listado (incluye ocultos) / crear (al final de su categoría; slug automático si no se envía) |
| ✅ | PUT | `/admin/services/order` | `{ids}`: todos los servicios de **una** categoría en el nuevo orden; si no, 400 `INVALID_ORDER` |
| ✅ | GET/PATCH/DELETE | `/admin/services/:id` | Sin `priceCents` es obligatorio `priceLabel` (400). Cambiar de categoría lo lleva al final. Al borrar, los mensajes conservan el nombre del servicio |

### Productos (Fase 9)
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET/POST | `/admin/products` | Listado (`q`, `status`, paginación) → `AdminProduct[]` / crear borrador (`ProductInput`; slug automático si no se envía) |
| ✅ | GET/PATCH/DELETE | `/admin/products/:id` | `{product, publishProblems}`. Un producto publicado no puede quedar sin precio (422 `BREAKS_PUBLISHED`). `DELETE` solo si nunca se vendió (409 `PRODUCT_HAS_ORDERS` → archivar) |
| ✅ | PUT/DELETE | `/admin/products/:id/assets/:slot` | `slot` = `cover` · `demo` · `file`; `PUT` con `{assetId}` de un asset listo del tipo correcto (422 `INVALID_ASSET`, 409 `ASSET_IN_USE`). El archivo sustituido se borra del almacenamiento. Portada y archivo no se pueden quitar de un producto publicado |
| ✅ | POST | `/admin/products/:id/publish` · `/unpublish` · `/archive` | Publicar exige portada, archivo y precio > 0 (422 `NOT_PUBLISHABLE` con la lista en `details`) |

Los textos de la página `/productos` (`productsIntro`, `productsDrumkitsText`, `productsTemplatesText`,
`productsInfo`) son ajustes del sitio: se leen en `/site/settings` y se guardan con `PUT /admin/settings`.

### Mensajes, usuarios, correos, ajustes y resumen
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/admin/messages` | `status`, `serviceId`, paginación; incluye contador `unread`. Cada mensaje trae `serviceId`, `serviceTitle` y `replyContact` |
| ✅ | GET/PATCH | `/admin/messages/:id` | Detalle / `{status: unread\|read\|archived}` |
| ✅ | GET | `/admin/users` · `/admin/users/:id` | Búsqueda, rol; pedidos y gasto total; `disabled` y `deleted` |
| ✅ | PATCH | `/admin/users/:id` | `{ disabled: boolean }`: desactivar (cierra sus sesiones) o reactivar. 409 `OWN_ACCOUNT` / `ADMIN_ACCOUNT` |
| ✅ | DELETE | `/admin/users/:id` | Sin pedidos se borra (`{ result: 'deleted' }`); con pedidos se anonimiza (`'anonymized'`, D-60). 409 `PAYMENT_IN_PROGRESS` con un pago en curso; 409 `OWN_ACCOUNT` / `ADMIN_ACCOUNT` |
| ✅ | GET | `/admin/emails` | Registro de correos (`status`) |
| ✅ | POST | `/admin/emails/:id/retry` | Reenviar un correo fallido |
| ✅ | GET/PUT | `/admin/settings` | Ajustes del sitio (+ voice tag configurado) |
| ✅ | PUT | `/admin/settings/voice-tag` | `{assetId}` de un asset `voice_tag` |
| ✅ | GET | `/admin/stats` | Beats y productos por estado, ventas e ingresos 30 días (también por tipo de línea: `salesByKind`), reproducciones por día, top beats, productos más vendidos, mensajes sin leer |

### Ventas
| | Método | Ruta | Descripción |
|---|---|---|---|
| ✅ | GET | `/admin/orders` | `q` (nº de pedido, nombre o correo), `status`, paginación. Sin `status` oculta los abandonados (`cancelled`, `expired`) |
| ✅ | GET | `/admin/orders/:id` | Pedido con líneas (beats y productos, `kind`), pagos (ids de Stripe), licencias con nº de descargas y correos |
| ✅ | POST | `/admin/orders/:id/refund` | `{reason}` → 202. Pide a Stripe el reembolso completo; las licencias se anulan al llegar `charge.refunded` |
| ✅ | POST | `/admin/orders/:id/resend-delivery` | Reenvía el correo de entrega con enlaces nuevos (solo pedidos pagados). 202 |
