-- 0001_init — Esquema inicial. Ver docs/03-base-de-datos.md
-- Convenciones: IDs UUIDv7 (TEXT), importes en céntimos, fechas ISO-8601 UTC.

-- ── Usuarios y autenticación ───────────────────────────────────────
CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  name              TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('admin','customer')),
  email_verified_at TEXT,
  disabled_at       TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  expires_at   TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  ip           TEXT,
  user_agent   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_sessions_user ON sessions(user_id);
CREATE INDEX ix_sessions_expires ON sessions(expires_at);

CREATE TABLE auth_tokens (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('password_reset','email_verification')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_auth_tokens_user ON auth_tokens(user_id, type);

-- ── Catálogo ───────────────────────────────────────────────────────
CREATE TABLE genres (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug       TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tags (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE
);

CREATE TABLE media_assets (
  id                TEXT PRIMARY KEY,
  storage_bucket    TEXT NOT NULL CHECK (storage_bucket IN ('public','private')),
  storage_key       TEXT NOT NULL UNIQUE,
  kind              TEXT NOT NULL CHECK (kind IN ('cover','preview','audio','stems','voice_tag','document')),
  mime_type         TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL CHECK (size_bytes > 0),
  original_filename TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','deleted')),
  created_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_media_assets_status ON media_assets(status, created_at);

CREATE TABLE beats (
  id                 TEXT PRIMARY KEY,
  slug               TEXT NOT NULL UNIQUE,
  title              TEXT NOT NULL,
  description        TEXT,
  genre_id           TEXT REFERENCES genres(id) ON DELETE SET NULL,
  bpm                INTEGER NOT NULL CHECK (bpm BETWEEN 40 AND 300),
  key_root           TEXT CHECK (key_root IN ('C','C#','D','D#','E','F','F#','G','G#','A','A#','B')),
  key_mode           TEXT CHECK (key_mode IN ('major','minor')),
  duration_seconds   INTEGER,
  cover_asset_id     TEXT REFERENCES media_assets(id),
  preview_asset_id   TEXT REFERENCES media_assets(id),
  preview_status     TEXT NOT NULL DEFAULT 'none' CHECK (preview_status IN ('none','processing','ready','failed')),
  preview_error      TEXT,
  waveform           TEXT,                                 -- JSON: picos normalizados 0..1
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  availability       TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available','reserved','sold_exclusive')),
  reserved_order_id  TEXT REFERENCES orders(id),
  reserved_until     TEXT,
  is_featured        INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0,1)),
  play_count         INTEGER NOT NULL DEFAULT 0,
  sales_count        INTEGER NOT NULL DEFAULT 0,
  published_at       TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((key_root IS NULL) = (key_mode IS NULL)),
  CHECK ((availability = 'reserved') = (reserved_order_id IS NOT NULL AND reserved_until IS NOT NULL))
);
CREATE INDEX ix_beats_catalog ON beats(status, published_at DESC);
CREATE INDEX ix_beats_genre ON beats(genre_id);
CREATE INDEX ix_beats_bpm ON beats(bpm);
CREATE INDEX ix_beats_featured ON beats(is_featured, status);

CREATE TABLE beat_tags (
  beat_id TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (beat_id, tag_id)
);
CREATE INDEX ix_beat_tags_tag ON beat_tags(tag_id);

CREATE TABLE beat_files (
  id        TEXT PRIMARY KEY,
  beat_id   TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  asset_id  TEXT NOT NULL REFERENCES media_assets(id),
  file_type TEXT NOT NULL CHECK (file_type IN ('mp3','wav','stems')),
  UNIQUE (beat_id, file_type)
);

CREATE TABLE beat_play_stats (
  beat_id TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  plays   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (beat_id, day)
);

-- ── Licencias ──────────────────────────────────────────────────────
CREATE TABLE licenses (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  slug                TEXT NOT NULL UNIQUE,
  description         TEXT NOT NULL DEFAULT '',
  terms               TEXT NOT NULL,
  is_exclusive        INTEGER NOT NULL DEFAULT 0 CHECK (is_exclusive IN (0,1)),
  default_price_cents INTEGER NOT NULL CHECK (default_price_cents >= 0),
  max_streams         INTEGER,
  max_sales           INTEGER,
  max_music_videos    INTEGER,
  allows_broadcasting INTEGER NOT NULL DEFAULT 0 CHECK (allows_broadcasting IN (0,1)),
  sort_order          INTEGER NOT NULL DEFAULT 0,
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE license_file_types (
  license_id TEXT NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  file_type  TEXT NOT NULL CHECK (file_type IN ('mp3','wav','stems')),
  PRIMARY KEY (license_id, file_type)
);

CREATE TABLE beat_licenses (
  id          TEXT PRIMARY KEY,
  beat_id     TEXT NOT NULL REFERENCES beats(id) ON DELETE CASCADE,
  license_id  TEXT NOT NULL REFERENCES licenses(id),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  is_enabled  INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0,1)),
  UNIQUE (beat_id, license_id)
);
CREATE INDEX ix_beat_licenses_license ON beat_licenses(license_id);

-- ── Pedidos, pagos y licencias emitidas ────────────────────────────
CREATE TABLE orders (
  id              TEXT PRIMARY KEY,
  order_number    TEXT NOT NULL UNIQUE,
  user_id         TEXT NOT NULL REFERENCES users(id),
  customer_email  TEXT NOT NULL,
  customer_name   TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','paid','failed','expired','cancelled','refunded','needs_review')),
  currency        TEXT NOT NULL,
  subtotal_cents  INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents       INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents     INTEGER NOT NULL CHECK (total_cents >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  expires_at      TEXT NOT NULL,
  paid_at         TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX ix_orders_status ON orders(status, created_at DESC);

CREATE TABLE order_items (
  id               TEXT PRIMARY KEY,
  order_id         TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  beat_id          TEXT NOT NULL REFERENCES beats(id) ON DELETE RESTRICT,
  license_id       TEXT NOT NULL REFERENCES licenses(id) ON DELETE RESTRICT,
  beat_title       TEXT NOT NULL,
  license_name     TEXT NOT NULL,
  license_terms    TEXT NOT NULL,
  file_types       TEXT NOT NULL,
  is_exclusive     INTEGER NOT NULL CHECK (is_exclusive IN (0,1)),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  UNIQUE (order_id, beat_id)
);
CREATE INDEX ix_order_items_beat ON order_items(beat_id);
CREATE INDEX ix_order_items_license ON order_items(license_id);

CREATE TABLE payments (
  id                  TEXT PRIMARY KEY,
  order_id            TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  provider            TEXT NOT NULL CHECK (provider IN ('stripe')),
  provider_session_id TEXT UNIQUE,
  provider_payment_id TEXT UNIQUE,
  status              TEXT NOT NULL CHECK (status IN ('created','succeeded','failed','refunded','disputed')),
  amount_cents        INTEGER NOT NULL,
  currency            TEXT NOT NULL,
  failure_reason      TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_payments_order ON payments(order_id);

CREATE TABLE payment_events (
  id                TEXT PRIMARY KEY,
  provider          TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  type              TEXT NOT NULL,
  payload           TEXT NOT NULL,
  processed_at      TEXT,
  error             TEXT,
  received_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE license_grants (
  id             TEXT PRIMARY KEY,
  license_number TEXT NOT NULL UNIQUE,
  order_item_id  TEXT NOT NULL UNIQUE REFERENCES order_items(id) ON DELETE RESTRICT,
  user_id        TEXT NOT NULL REFERENCES users(id),
  beat_id        TEXT NOT NULL REFERENCES beats(id) ON DELETE RESTRICT,
  license_id     TEXT NOT NULL REFERENCES licenses(id) ON DELETE RESTRICT,
  is_exclusive   INTEGER NOT NULL CHECK (is_exclusive IN (0,1)),
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  granted_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at     TEXT
);
-- Última barrera: nunca dos exclusivas activas del mismo beat.
CREATE UNIQUE INDEX ux_one_active_exclusive_per_beat
  ON license_grants(beat_id) WHERE is_exclusive = 1 AND status = 'active';
CREATE INDEX ix_license_grants_user ON license_grants(user_id);

CREATE TABLE downloads (
  id               TEXT PRIMARY KEY,
  license_grant_id TEXT NOT NULL REFERENCES license_grants(id) ON DELETE RESTRICT,
  beat_file_id     TEXT NOT NULL REFERENCES beat_files(id),
  user_id          TEXT REFERENCES users(id),
  ip               TEXT,
  user_agent       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_downloads_grant ON downloads(license_grant_id);

-- ── Comunicación, auditoría y ajustes ──────────────────────────────
CREATE TABLE contact_messages (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread','read','archived')),
  ip_hash    TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_contact_status ON contact_messages(status, created_at DESC);

CREATE TABLE email_log (
  id         TEXT PRIMARY KEY,
  template   TEXT NOT NULL,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('queued','sent','failed')),
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_attempt_at TEXT,
  order_id   TEXT REFERENCES orders(id),
  payload    TEXT,                                          -- se borra al enviarse (puede contener enlaces sensibles)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at    TEXT
);
CREATE INDEX ix_email_log_status ON email_log(status, next_attempt_at);

CREATE TABLE audit_log (
  id         TEXT PRIMARY KEY,
  actor_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  data       TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ix_audit_entity ON audit_log(entity, entity_id);

CREATE TABLE site_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
