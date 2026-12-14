# 03 — Base de datos (Turso / libSQL)

Diseño del esquema. **La fuente de verdad es la migración
[`apps/api/migrations/0001_init.sql`](../apps/api/migrations/0001_init.sql)**; los bloques SQL de este documento
explican el diseño y pueden omitir detalles menores.

Cambios respecto al borrador de la Fase 1, ya aplicados en `0001_init.sql`:

- `beats`: `preview_status` (`none|processing|ready|failed`), `preview_error`, `waveform` (JSON con 200 picos) y
  `CHECK` de tonalidad completa (raíz y modo, o ninguno).
- `media_assets`: tipo `voice_tag`, `created_by`.
- `email_log`: `next_attempt_at` (backoff y *lease* de la cola de correo, ADR-0008).
- `payments.provider` restringido a `stripe` (D-02); `orders.user_id` y `license_grants.user_id` obligatorios (D-03).
- `site_settings.updated_at`; `genres`/`tags` con nombre único sin distinguir mayúsculas.
- Claves foráneas: libSQL las aplica por defecto (verificado en local, también dentro de transacciones y lotes).

`0002_default_catalog_config.sql` carga la configuración comercial inicial (D-13): las 4 licencias
(Basic 29,99 €, Premium 49,99 €, Unlimited 99,99 €, Exclusive 499 €) y 10 géneros. Todo editable desde el panel;
los textos legales de las licencias deben revisarse por un profesional.

## Convenciones

- IDs: `TEXT` con UUID v7 generado en la app (ordenable por tiempo, no enumerable). Números legibles aparte
  (`order_number`, `license_number`).
- Importes en **céntimos enteros** (`INTEGER`) + `currency` ISO 4217. Nunca `REAL` para dinero.
- Fechas: `TEXT` ISO-8601 UTC (`strftime('%Y-%m-%dT%H:%M:%fZ','now')`).
- Booleanos: `INTEGER` 0/1 con `CHECK`.
- Enumerados: `TEXT` con `CHECK (col IN (...))`.
- `PRAGMA foreign_keys = ON` en cada conexión (verificar comportamiento en Turso remoto en la Fase 2).
- Todas las consultas con parámetros (`?`/`:name`) — nunca concatenación de cadenas.
- Snapshots en pedidos: nombre del beat, licencia, condiciones y precio se copian al `order_item`; editar un beat
  o licencia **no altera el historial**.

## Diagrama de relaciones

```
users ─┬─< sessions
       ├─< auth_tokens (reset / verificación)
       ├─< orders ─┬─< order_items ──1:1── license_grants ─< downloads   (línea = licencia de beat o producto, 0005)
       │           └─< payments
       └─< license_grants

genres ─< beats ─┬─< beat_tags >─ tags
                 ├─< beat_files >─ media_assets
                 ├─< beat_licenses >─ licenses ─< license_file_types
                 └─< beat_play_stats

services ─< contact_messages (service_id, ON DELETE SET NULL)

products ─┬─ media_assets (portada, demo, archivo)
          ├─< order_items (product_id)
          └─< license_grants (product_id)

payment_events (webhooks, idempotencia) · contact_messages · email_log · audit_log · site_settings · schema_migrations
```

## Tablas

### Usuarios y autenticación

```sql
CREATE TABLE users (
  id               TEXT PRIMARY KEY,
  email            TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash    TEXT NOT NULL,                       -- scrypt$N$r$p$salt$hash
  name             TEXT NOT NULL,
  role             TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('admin','customer')),
  email_verified_at TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  disabled_at      TEXT,
  deleted_at       TEXT              -- 0007: eliminado con pedidos → anonimizado (D-60)
);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,                    -- SHA-256 del token; el token solo viaja en la cookie
  expires_at   TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  ip           TEXT,
  user_agent   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_sessions_user ON sessions(user_id);

CREATE TABLE auth_tokens (                              -- recuperación de contraseña y verificación de email
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('password_reset','email_verification')),
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
```

### Catálogo

```sql
CREATE TABLE genres (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, slug TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tags (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, slug TEXT NOT NULL UNIQUE
);

CREATE TABLE media_assets (
  id                TEXT PRIMARY KEY,
  storage_bucket    TEXT NOT NULL CHECK (storage_bucket IN ('public','private')),
  storage_key       TEXT NOT NULL UNIQUE,
  kind              TEXT NOT NULL CHECK (kind IN ('cover','preview','audio','stems','document')),
  mime_type         TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL CHECK (size_bytes > 0),
  original_filename TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','deleted')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE beats (
  id                  TEXT PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  title               TEXT NOT NULL,
  description         TEXT,
  genre_id            TEXT REFERENCES genres(id) ON DELETE SET NULL,
  bpm                 INTEGER NOT NULL CHECK (bpm BETWEEN 40 AND 300),
  key_root            TEXT CHECK (key_root IN ('C','C#','D','D#','E','F','F#','G','G#','A','A#','B')),
  key_mode            TEXT CHECK (key_mode IN ('major','minor')),
  duration_seconds    INTEGER,
  cover_asset_id      TEXT REFERENCES media_assets(id),
  preview_asset_id    TEXT REFERENCES media_assets(id),
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  -- disponibilidad comercial (independiente de status editorial)
  availability        TEXT NOT NULL DEFAULT 'available'
                      CHECK (availability IN ('available','reserved','sold_exclusive')),
  reserved_order_id   TEXT REFERENCES orders(id),
  reserved_until      TEXT,
  is_featured         INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0,1)),
  play_count          INTEGER NOT NULL DEFAULT 0,       -- desnormalizado para ordenar por popularidad
  sales_count         INTEGER NOT NULL DEFAULT 0,
  published_at        TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((availability = 'reserved') = (reserved_order_id IS NOT NULL AND reserved_until IS NOT NULL))
);
CREATE INDEX ix_beats_catalog ON beats(status, published_at DESC);
CREATE INDEX ix_beats_genre   ON beats(genre_id);
CREATE INDEX ix_beats_bpm     ON beats(bpm);

CREATE TABLE beat_tags (
  beat_id TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
  PRIMARY KEY (beat_id, tag_id)
);

CREATE TABLE beat_files (                                -- archivos originales entregables de cada beat
  id        TEXT PRIMARY KEY,
  beat_id   TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  asset_id  TEXT NOT NULL REFERENCES media_assets(id),
  file_type TEXT NOT NULL CHECK (file_type IN ('mp3','wav','stems')),
  UNIQUE (beat_id, file_type)
);

CREATE TABLE beat_play_stats (                           -- agregados diarios (popularidad, gráficas del panel)
  beat_id TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,                                 -- YYYY-MM-DD
  plays   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (beat_id, day)
);
```

Búsqueda por nombre: `title LIKE ? ESCAPE '\'` es suficiente para un catálogo de cientos/pocos miles de beats.
Si crece, se añade una tabla virtual FTS5 (`beats_fts`) en una migración posterior.

### Licencias

```sql
CREATE TABLE licenses (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,                  -- "Premium License"
  slug                 TEXT NOT NULL UNIQUE,
  description          TEXT,                           -- resumen comercial
  terms                TEXT NOT NULL,                  -- condiciones completas (markdown)
  is_exclusive         INTEGER NOT NULL DEFAULT 0 CHECK (is_exclusive IN (0,1)),
  default_price_cents  INTEGER NOT NULL CHECK (default_price_cents >= 0),
  -- límites de uso (NULL = ilimitado)
  max_streams          INTEGER,
  max_sales            INTEGER,
  max_music_videos     INTEGER,
  allows_broadcasting  INTEGER NOT NULL DEFAULT 0,
  sort_order           INTEGER NOT NULL DEFAULT 0,
  is_active            INTEGER NOT NULL DEFAULT 1,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE license_file_types (                       -- qué tipos de archivo entrega cada licencia
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  file_type  TEXT NOT NULL CHECK (file_type IN ('mp3','wav','stems')),
  PRIMARY KEY (license_id, file_type)
);

CREATE TABLE beat_licenses (                            -- licencias ofrecidas para un beat y su precio
  id          TEXT PRIMARY KEY,
  beat_id     TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  license_id  TEXT NOT NULL REFERENCES licenses(id),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  is_enabled  INTEGER NOT NULL DEFAULT 1,
  UNIQUE (beat_id, license_id)
);
```

Archivos entregados en una compra = `beat_files` del beat cuyo `file_type` esté en `license_file_types` de la licencia.
El admin no tiene que asociar archivos licencia por licencia en cada beat, y se evita duplicación.

### Pedidos, pagos y licencias emitidas

Desde la migración `0005` (Fase 9, ADR-0014) cada línea de pedido es **una licencia de un beat o un producto
digital** (`kind`). Las tablas `order_items`, `license_grants` y `downloads` se muestran ya con su forma actual.

```sql
CREATE TABLE orders (
  id               TEXT PRIMARY KEY,
  order_number     TEXT NOT NULL UNIQUE,                -- p. ej. BT-2026-000123
  user_id          TEXT NOT NULL REFERENCES users(id),  -- cuenta obligatoria (D-03)
  customer_email   TEXT NOT NULL,
  customer_name    TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','paid','failed','expired','cancelled','refunded','needs_review')),
  currency         TEXT NOT NULL,
  subtotal_cents   INTEGER NOT NULL,
  tax_cents        INTEGER NOT NULL DEFAULT 0,
  total_cents      INTEGER NOT NULL,
  idempotency_key  TEXT NOT NULL UNIQUE,                -- generado por el cliente al pulsar "Pagar"
  expires_at       TEXT NOT NULL,                       -- fin de la reserva
  paid_at          TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX ix_orders_status ON orders(status, created_at DESC);

CREATE TABLE order_items (
  id                 TEXT PRIMARY KEY,
  order_id           TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  kind               TEXT NOT NULL CHECK (kind IN ('beat','product')),
  beat_id            TEXT REFERENCES beats(id) ON DELETE RESTRICT,      -- solo líneas de beat
  license_id         TEXT REFERENCES licenses(id) ON DELETE RESTRICT,   -- solo líneas de beat
  product_id         TEXT REFERENCES products(id) ON DELETE RESTRICT,   -- solo líneas de producto
  title              TEXT NOT NULL,                     -- snapshot: título del beat o del producto
  license_name       TEXT NOT NULL,                     -- snapshot: licencia del beat o tipo de producto («Drumkit»)
  license_terms      TEXT NOT NULL,                     -- snapshot de condiciones (de la licencia o del producto)
  file_types         TEXT NOT NULL DEFAULT '',          -- snapshot «mp3,wav» (vacío en productos)
  is_exclusive       INTEGER NOT NULL DEFAULT 0 CHECK (is_exclusive IN (0,1)),
  unit_price_cents   INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  CHECK ((kind = 'beat' AND beat_id IS NOT NULL AND license_id IS NOT NULL AND product_id IS NULL)
      OR (kind = 'product' AND product_id IS NOT NULL AND beat_id IS NULL AND license_id IS NULL AND is_exclusive = 0)),
  UNIQUE (order_id, beat_id),                           -- un beat una sola vez por pedido
  UNIQUE (order_id, product_id)                         -- un producto una sola vez por pedido
);
CREATE INDEX ix_order_items_product ON order_items(product_id);

CREATE TABLE payments (
  id                    TEXT PRIMARY KEY,
  order_id              TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider              TEXT NOT NULL,                  -- 'stripe' | 'paypal'
  provider_session_id   TEXT UNIQUE,                    -- checkout session
  provider_payment_id   TEXT UNIQUE,                    -- payment intent / capture
  status                TEXT NOT NULL CHECK (status IN ('created','succeeded','failed','refunded','disputed')),
  amount_cents          INTEGER NOT NULL,
  currency              TEXT NOT NULL,
  failure_reason        TEXT,
  checkout_url          TEXT,                           -- 0003: misma URL al repetir con la misma idempotencyKey
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE payment_events (                           -- registro de webhooks; garantiza procesar cada uno una vez
  id                 TEXT PRIMARY KEY,
  provider           TEXT NOT NULL,
  provider_event_id  TEXT NOT NULL,
  type               TEXT NOT NULL,
  payload            TEXT NOT NULL,                     -- JSON
  processed_at       TEXT,
  error              TEXT,
  received_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE license_grants (                           -- licencia efectivamente adquirida
  id              TEXT PRIMARY KEY,
  license_number  TEXT NOT NULL UNIQUE,
  order_item_id   TEXT NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE RESTRICT,
  user_id         TEXT NOT NULL REFERENCES users(id),
  beat_id         TEXT REFERENCES beats(id) ON DELETE RESTRICT,
  license_id      TEXT REFERENCES licenses(id) ON DELETE RESTRICT,
  product_id      TEXT REFERENCES products(id) ON DELETE RESTRICT,
  is_exclusive    INTEGER NOT NULL CHECK (is_exclusive IN (0,1)),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  granted_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at      TEXT,
  CHECK ((beat_id IS NOT NULL AND license_id IS NOT NULL AND product_id IS NULL)
      OR (product_id IS NOT NULL AND beat_id IS NULL AND license_id IS NULL AND is_exclusive = 0))
);
-- ÚLTIMA BARRERA: imposible que existan dos exclusivas activas del mismo beat
CREATE UNIQUE INDEX ux_one_active_exclusive_per_beat
  ON license_grants(beat_id) WHERE is_exclusive = 1 AND status = 'active';
-- Y un cliente no puede tener dos compras activas del mismo producto
CREATE UNIQUE INDEX ux_one_active_product_per_user
  ON license_grants(product_id, user_id) WHERE product_id IS NOT NULL AND status = 'active';
CREATE INDEX ix_grants_user ON license_grants(user_id);

CREATE TABLE downloads (                                -- registro de cada descarga
  id                TEXT PRIMARY KEY,
  license_grant_id  TEXT NOT NULL REFERENCES license_grants(id) ON DELETE RESTRICT,
  beat_file_id      TEXT REFERENCES beat_files(id),     -- archivo de un beat
  asset_id          TEXT REFERENCES media_assets(id),   -- o archivo de un producto (el vigente al descargar)
  user_id           TEXT REFERENCES users(id),
  ip                TEXT,
  user_agent        TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_downloads_grant ON downloads(license_grant_id);
```

> Nota: `beats.reserved_order_id` referencia `orders`, que se crea después; en SQLite las FK se resuelven en tiempo
> de ejecución, por lo que el orden de creación no rompe la migración.

### Servicios (migración 0004, Fase 7)

Servicios online y presenciales: se muestran con su precio y se consultan por el formulario de contacto, **sin pago
en la web** (docs/14). `price_cents` es opcional: sin precio fijo se muestra solo `price_label` («Consultar»,
«Presupuesto personalizado»); con precio, `price_label` lo acompaña («por canción»).

```sql
CREATE TABLE services (
  id          TEXT PRIMARY KEY,
  category    TEXT NOT NULL CHECK (category IN ('online','studio')),
  title       TEXT NOT NULL,
  subtitle    TEXT NOT NULL DEFAULT '',                 -- «2 canciones completas»
  slug        TEXT NOT NULL UNIQUE,
  price_cents INTEGER CHECK (price_cents IS NULL OR price_cents >= 0),
  price_label TEXT NOT NULL DEFAULT '',
  summary     TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL DEFAULT '',                 -- formato simple: «## », «- », «1. » (parseRichText)
  note        TEXT NOT NULL DEFAULT '',
  ideal_for   TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL DEFAULT 0,               -- orden dentro de la categoría (de 10 en 10)
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1,
  created_at, updated_at,
  CHECK (price_cents IS NOT NULL OR price_label <> '')  -- sin precio, siempre hay un texto que mostrar
);
CREATE INDEX ix_services_category ON services(category, is_active, sort_order);
```

`0004` carga los 9 servicios del cliente y los textos de las páginas de servicios en `site_settings`
(`servicesOnlineIntro`, `servicesOnlineInfo`, `servicesStudioIntro`, `servicesStudioInfo`, `contactCtaTitle`,
`contactCtaBody`; con `ON CONFLICT DO NOTHING`).

### Productos digitales (migración 0005, Fase 9)

Drumkits, plantillas vocales y otros productos con **pago y descarga** como los beats, pero sin exclusividad ni
reservas (ADR-0014). Los archivos reutilizan los tipos de `media_assets` que ya existían: la demo es `preview`
(bucket público) y el archivo que se entrega es `document` (bucket privado, ZIP de hasta 2 GB).

```sql
CREATE TABLE products (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL CHECK (type IN ('drumkit','vocal_template','other')),
  title           TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,
  summary         TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',             -- formato de parseRichText
  contents        TEXT NOT NULL DEFAULT '',             -- «Qué incluye»
  delivery_format TEXT NOT NULL DEFAULT '',             -- «ZIP · WAV 24 bits»
  requirements    TEXT NOT NULL DEFAULT '',
  terms           TEXT NOT NULL DEFAULT '',             -- condiciones de uso; se copian a cada venta
  price_cents     INTEGER NOT NULL CHECK (price_cents >= 0),   -- > 0 para publicar (lo comprueba la API)
  cover_asset_id  TEXT REFERENCES media_assets(id),     -- obligatorio para publicar
  demo_asset_id   TEXT REFERENCES media_assets(id),     -- opcional
  file_asset_id   TEXT REFERENCES media_assets(id),     -- obligatorio para publicar
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  is_featured     INTEGER NOT NULL DEFAULT 0,
  sales_count     INTEGER NOT NULL DEFAULT 0,
  published_at    TEXT,
  created_at, updated_at
);
CREATE INDEX ix_products_status ON products(status, is_featured, published_at DESC);
```

`0005` también carga los textos de la página de productos en `site_settings` (`productsIntro`,
`productsDrumkitsText`, `productsTemplatesText`, `productsInfo`; con `ON CONFLICT DO NOTHING`). No crea productos.

### Comunicación, auditoría y ajustes

```sql
CREATE TABLE contact_messages (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread','read','archived')),
  ip_hash    TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- 0004: servicio consultado y contacto alternativo
  service_id    TEXT REFERENCES services(id) ON DELETE SET NULL,
  service_title TEXT,                                   -- copia del nombre: se conserva si el servicio se borra o renombra
  reply_contact TEXT                                    -- «Instagram o teléfono» (opcional, D-39)
);
CREATE INDEX ix_contact_status ON contact_messages(status, created_at DESC);
CREATE INDEX ix_contact_service ON contact_messages(service_id, created_at DESC);

CREATE TABLE email_log (                                -- trazabilidad y reintentos de correo
  id          TEXT PRIMARY KEY,
  template    TEXT NOT NULL,
  to_email    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('queued','sent','failed')),
  attempts    INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT,
  order_id    TEXT REFERENCES orders(id),
  payload     TEXT,                                     -- JSON con los datos para reconstruir el correo
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at     TEXT
);

CREATE TABLE audit_log (                                -- acciones sensibles del admin
  id          TEXT PRIMARY KEY,
  actor_id    TEXT REFERENCES users(id),
  action      TEXT NOT NULL,                            -- 'beat.update', 'license.price_change'…
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  data        TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE site_settings (                            -- textos "Sobre nosotros", redes, email admin…
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE schema_migrations (
  version    TEXT PRIMARY KEY,                          -- '0001_init'
  checksum   TEXT NOT NULL,                             -- detecta migraciones editadas tras aplicarse
  applied_at TEXT NOT NULL
);
```

## Integridad y protección frente a duplicados

| Riesgo | Protección |
|---|---|
| Dos exclusivas del mismo beat | Reserva atómica con `UPDATE … WHERE availability='available'` (+ sin pagos pendientes ajenos del beat) + índice único parcial en `license_grants` |
| Doble clic en "Pagar" | `orders.idempotency_key UNIQUE` → se devuelve el mismo pedido/sesión de pago |
| Webhook recibido dos veces | `payment_events(provider, provider_event_id) UNIQUE`; procesamiento dentro de transacción |
| Licencia emitida dos veces | `license_grants.order_item_id UNIQUE` |
| Beat o producto repetido en pedido | `order_items UNIQUE(order_id, beat_id)` y `UNIQUE(order_id, product_id)` |
| Producto comprado dos veces | Comprobación en el presupuesto y al confirmar el pago (el duplicado se reembolsa) + índice único parcial `ux_one_active_product_per_user` |
| Línea incoherente (beat sin licencia, producto con beat…) | `CHECK` por `kind` en `order_items` y `license_grants` |
| Perder historial al borrar | `ON DELETE RESTRICT` en todo lo vendido; beats vendidos solo se archivan |
| Cambios de precio retroactivos | Snapshots en `order_items` |
| Migraciones alteradas | `schema_migrations.checksum` |

## Migraciones

- Archivos `apps/api/migrations/NNNN_descripcion.sql`, **inmutables** una vez aplicados en producción.
- `npm run db:migrate` aplica las pendientes en orden, cada una dentro de una transacción (`batch` en modo `write`),
  y registra versión + checksum.
- Sin migraciones "down": para revertir se crea una nueva migración (más seguro en producción).

| Migración | Contenido |
|---|---|
| `0001_init.sql` | Esquema inicial |
| `0002_default_catalog_config.sql` | Licencias y géneros iniciales (D-13) |
| `0003_checkout.sql` | `payments.checkout_url`; índices para el checkout (`orders(status, expires_at)`, `license_grants(beat_id, license_id, user_id)`, `beats(reserved_order_id)`) |
| `0004_services.sql` | Tabla `services` con los 9 servicios del cliente; `contact_messages.service_id/service_title/reply_contact`; textos de las páginas de servicios en `site_settings` |
| `0005_products.sql` | Tabla `products`; `order_items`, `license_grants` y `downloads` admiten productos (`kind`, `product_id`, `title`, `downloads.asset_id`); textos de la página de productos |
| `0006_brand.sql` | Marca (Fase 10): el nombre del sitio pasa a «MPR Beats» solo si sigue siendo el genérico «Productor» |

**Cómo se reconstruyen tablas referenciadas (0005).** SQLite no permite quitar un `NOT NULL` ni cambiar un `CHECK`
con `ALTER TABLE`, y dentro de la transacción de la migración no se pueden desactivar las claves foráneas.
Reconstruir solo `order_items` falla al confirmar (la tabla está referenciada). Por eso se reconstruye **toda la
cadena** `order_items ← license_grants ← downloads`, que nada más referencia: se crean las tablas `_new`, se copian
las filas en su orden (`ORDER BY rowid`), se borran de la hoja a la raíz, se renombran y se recrean los índices. Al
renombrar, SQLite reescribe las referencias. Lo comprueba `apps/api/test/migration-0005.test.ts` con datos de venta
reales: filas, orden, `foreign_key_check` vacío y restricciones vigentes.
