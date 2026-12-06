-- Fase 4: compra.
-- URL de la sesión de pago: un reintento con la misma idempotencyKey devuelve la misma sesión.
ALTER TABLE payments ADD COLUMN checkout_url TEXT;

-- Búsquedas frecuentes del checkout y del job de caducidad.
CREATE INDEX ix_orders_pending_expiry ON orders(status, expires_at);
CREATE INDEX ix_license_grants_beat_license ON license_grants(beat_id, license_id, user_id);
CREATE INDEX ix_beats_reserved_order ON beats(reserved_order_id);
