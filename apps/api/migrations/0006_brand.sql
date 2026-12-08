-- Fase 10: marca MPR Beats (D-17). El nombre del sitio pasa a «MPR Beats» solo si sigue siendo el genérico de
-- la instalación («Productor»); si ya se cambió en Ajustes, se respeta. Sin fila, la API usa el mismo valor por
-- defecto (DEFAULT_SITE_NAME en @beats/shared).
UPDATE site_settings SET value = '"MPR Beats"', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE key = 'producerName' AND value = '"Productor"';
