-- Fase 9: productos digitales con pago y descarga (ADR-0014).
--
-- 1. Tabla `products`.
-- 2. Ventas con dos tipos de línea (licencia de beat o producto). SQLite no permite quitar un NOT NULL ni cambiar un
--    CHECK con ALTER TABLE, y dentro de la transacción de la migración no se pueden desactivar las claves foráneas:
--    se reconstruye la cadena completa order_items <- license_grants <- downloads (nada más la referencia), copiando
--    todas las filas en su orden (rowid) y recreando sus índices.
-- 3. Textos de la página de productos (redacción del cliente), editables desde el panel.
-- Los archivos de los productos usan los tipos 'preview' (demo MP3) y 'document' (ZIP) que media_assets ya admite.

CREATE TABLE products (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL CHECK (type IN ('drumkit','vocal_template','other')),
  title           TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,
  summary         TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  contents        TEXT NOT NULL DEFAULT '',
  delivery_format TEXT NOT NULL DEFAULT '',
  requirements    TEXT NOT NULL DEFAULT '',
  terms           TEXT NOT NULL DEFAULT '',
  price_cents     INTEGER NOT NULL CHECK (price_cents >= 0),
  cover_asset_id  TEXT REFERENCES media_assets(id),
  demo_asset_id   TEXT REFERENCES media_assets(id),
  file_asset_id   TEXT REFERENCES media_assets(id),
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  is_featured     INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0,1)),
  sales_count     INTEGER NOT NULL DEFAULT 0 CHECK (sales_count >= 0),
  published_at    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_products_status ON products(status, is_featured, published_at DESC);

-- ── Reconstrucción de las ventas ──────────────────────────────────
CREATE TABLE order_items_new (
  id               TEXT PRIMARY KEY,
  order_id         TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  kind             TEXT NOT NULL CHECK (kind IN ('beat','product')),
  beat_id          TEXT REFERENCES beats(id) ON DELETE RESTRICT,
  license_id       TEXT REFERENCES licenses(id) ON DELETE RESTRICT,
  product_id       TEXT REFERENCES products(id) ON DELETE RESTRICT,
  title            TEXT NOT NULL,                       -- copia: título del beat o del producto
  license_name     TEXT NOT NULL,                       -- copia: licencia del beat o tipo del producto
  license_terms    TEXT NOT NULL,                       -- copia: condiciones vendidas
  file_types       TEXT NOT NULL DEFAULT '',
  is_exclusive     INTEGER NOT NULL DEFAULT 0 CHECK (is_exclusive IN (0,1)),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  CHECK ((kind = 'beat' AND beat_id IS NOT NULL AND license_id IS NOT NULL AND product_id IS NULL)
      OR (kind = 'product' AND product_id IS NOT NULL AND beat_id IS NULL AND license_id IS NULL AND is_exclusive = 0)),
  UNIQUE (order_id, beat_id),
  UNIQUE (order_id, product_id)
);

CREATE TABLE license_grants_new (
  id             TEXT PRIMARY KEY,
  license_number TEXT NOT NULL UNIQUE,
  order_item_id  TEXT NOT NULL UNIQUE REFERENCES order_items_new(id) ON DELETE RESTRICT,
  user_id        TEXT NOT NULL REFERENCES users(id),
  beat_id        TEXT REFERENCES beats(id) ON DELETE RESTRICT,
  license_id     TEXT REFERENCES licenses(id) ON DELETE RESTRICT,
  product_id     TEXT REFERENCES products(id) ON DELETE RESTRICT,
  is_exclusive   INTEGER NOT NULL CHECK (is_exclusive IN (0,1)),
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  granted_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at     TEXT,
  CHECK ((beat_id IS NOT NULL AND license_id IS NOT NULL AND product_id IS NULL)
      OR (product_id IS NOT NULL AND beat_id IS NULL AND license_id IS NULL AND is_exclusive = 0))
);

CREATE TABLE downloads_new (
  id               TEXT PRIMARY KEY,
  license_grant_id TEXT NOT NULL REFERENCES license_grants_new(id) ON DELETE RESTRICT,
  beat_file_id     TEXT REFERENCES beat_files(id),       -- descarga de un archivo de beat
  asset_id         TEXT REFERENCES media_assets(id),     -- descarga del archivo de un producto
  user_id          TEXT REFERENCES users(id),
  ip               TEXT,
  user_agent       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (beat_file_id IS NOT NULL OR asset_id IS NOT NULL)
);

INSERT INTO order_items_new (id, order_id, kind, beat_id, license_id, product_id, title, license_name, license_terms,
                             file_types, is_exclusive, unit_price_cents)
  SELECT id, order_id, 'beat', beat_id, license_id, NULL, beat_title, license_name, license_terms,
         file_types, is_exclusive, unit_price_cents
  FROM order_items ORDER BY rowid;

INSERT INTO license_grants_new (id, license_number, order_item_id, user_id, beat_id, license_id, product_id,
                                is_exclusive, status, granted_at, revoked_at)
  SELECT id, license_number, order_item_id, user_id, beat_id, license_id, NULL, is_exclusive, status, granted_at, revoked_at
  FROM license_grants ORDER BY rowid;

INSERT INTO downloads_new (id, license_grant_id, beat_file_id, asset_id, user_id, ip, user_agent, created_at)
  SELECT id, license_grant_id, beat_file_id, NULL, user_id, ip, user_agent, created_at
  FROM downloads ORDER BY rowid;

DROP TABLE downloads;
DROP TABLE license_grants;
DROP TABLE order_items;
ALTER TABLE order_items_new RENAME TO order_items;
ALTER TABLE license_grants_new RENAME TO license_grants;
ALTER TABLE downloads_new RENAME TO downloads;

CREATE INDEX ix_order_items_beat ON order_items(beat_id);
CREATE INDEX ix_order_items_license ON order_items(license_id);
CREATE INDEX ix_order_items_product ON order_items(product_id);
-- Última barrera: nunca dos exclusivas activas del mismo beat, ni dos veces el mismo producto para un cliente.
CREATE UNIQUE INDEX ux_one_active_exclusive_per_beat
  ON license_grants(beat_id) WHERE is_exclusive = 1 AND status = 'active';
CREATE UNIQUE INDEX ux_one_active_product_per_user
  ON license_grants(user_id, product_id) WHERE product_id IS NOT NULL AND status = 'active';
CREATE INDEX ix_license_grants_user ON license_grants(user_id);
CREATE INDEX ix_license_grants_beat_license ON license_grants(beat_id, license_id, user_id);
CREATE INDEX ix_downloads_grant ON downloads(license_grant_id);

-- ── Textos de la página de productos ──────────────────────────────
INSERT INTO site_settings (key, value) VALUES ('productsIntro', '"Además de nuestros servicios de producción y grabación, ofrecemos productos digitales pensados para productores musicales y artistas que quieren mejorar su flujo de trabajo.\n\nTodos los productos digitales se entregan online, sin necesidad de acudir al estudio."') ON CONFLICT(key) DO NOTHING;
INSERT INTO site_settings (key, value) VALUES ('productsDrumkitsText', '"Colecciones de sonidos seleccionados y organizados para facilitar la creación de instrumentales. Nuestros drumkits están orientados a productores de música urbana, trap y sonidos actuales.\n\n## Según el producto, podrás encontrar\n- 808s.\n- Kicks.\n- Snares y claps.\n- Rims.\n- Hi-hats y open hats.\n- Percusiones.\n- Risers y efectos.\n- Otros sonidos diseñados para producción musical.\n\nLos archivos se organizan por categorías para que puedas incorporarlos fácilmente a tus proyectos.\n\nFormato de entrega: archivos digitales WAV organizados en carpetas y comprimidos en ZIP."') ON CONFLICT(key) DO NOTHING;
INSERT INTO site_settings (key, value) VALUES ('productsTemplatesText', '"Proyectos de FL Studio preparados para facilitar la grabación y el procesamiento de voces. Podrás encontrar cadenas vocales organizadas, efectos configurados y proyectos preparados para que puedas utilizarlos como punto de partida en tus propias canciones.\n\n## Según la plantilla, puede incluir\n- Cadenas de efectos vocales.\n- Configuración de ecualización y compresión.\n- Afinación y procesamiento vocal.\n- Reverbs y delays.\n- Organización de canales y buses.\n- Ajustes de grabación y monitorización.\n\nFormato de entrega: proyecto de FL Studio y archivos adicionales necesarios, cuando corresponda.\n\nLos plugins de terceros pueden requerir instalación y licencia propia. Consulta los requisitos de cada producto antes de comprarlo."') ON CONFLICT(key) DO NOTHING;
INSERT INTO site_settings (key, value) VALUES ('productsInfo', '"- La entrega se realiza mediante descarga digital.\n- Comprueba la compatibilidad y los requisitos de software antes de comprar.\n- Los productos digitales no incluyen automáticamente soporte técnico individual ni instalación remota."') ON CONFLICT(key) DO NOTHING;
