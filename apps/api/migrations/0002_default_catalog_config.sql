-- 0002_default_catalog_config — Configuración comercial inicial (decisión D-13).
-- No son datos de prueba: son los tipos de licencia y géneros con los que arranca la tienda.
-- Todo es editable desde el panel de administración. Los textos legales deben revisarse por un profesional.

INSERT INTO licenses (id, name, slug, description, terms, is_exclusive, default_price_cents,
                      max_streams, max_sales, max_music_videos, allows_broadcasting, sort_order) VALUES
('01938000-0000-7000-8000-000000000001', 'Basic License', 'basic',
 'MP3 de alta calidad para lanzar tu primer tema.',
 '## Basic License (no exclusiva)

- Archivo entregado: MP3 (320 kbps).
- Hasta 50.000 reproducciones en plataformas de streaming.
- Hasta 2.000 ventas o descargas de la obra derivada.
- 1 videoclip musical.
- Sin derechos de emisión en radio o televisión.
- Crédito obligatorio: "Prod. by [Productor]".
- El productor conserva la titularidad del instrumental y puede seguir licenciándolo a terceros.
- La licencia no es transferible ni sublicenciable.',
 0, 2999, 50000, 2000, 1, 0, 10),
('01938000-0000-7000-8000-000000000002', 'Premium License', 'premium',
 'MP3 y WAV sin compresión para un resultado profesional.',
 '## Premium License (no exclusiva)

- Archivos entregados: MP3 y WAV.
- Hasta 500.000 reproducciones en plataformas de streaming.
- Hasta 10.000 ventas o descargas de la obra derivada.
- Hasta 3 videoclips musicales.
- Emisión en radio permitida (hasta 2 emisoras).
- Crédito obligatorio: "Prod. by [Productor]".
- El productor conserva la titularidad del instrumental y puede seguir licenciándolo a terceros.
- La licencia no es transferible ni sublicenciable.',
 0, 4999, 500000, 10000, 3, 1, 20),
('01938000-0000-7000-8000-000000000003', 'Unlimited License', 'unlimited',
 'MP3, WAV y stems con uso comercial ilimitado.',
 '## Unlimited License (no exclusiva)

- Archivos entregados: MP3, WAV y stems (pistas separadas).
- Reproducciones, ventas y videoclips ilimitados.
- Emisión en radio y televisión permitida.
- Crédito obligatorio: "Prod. by [Productor]".
- El productor conserva la titularidad del instrumental y puede seguir licenciándolo a terceros.
- Si el instrumental se vende en exclusiva más adelante, esta licencia sigue siendo válida en sus mismos términos.
- La licencia no es transferible ni sublicenciable.',
 0, 9999, NULL, NULL, NULL, 1, 30),
('01938000-0000-7000-8000-000000000004', 'Exclusive License', 'exclusive',
 'Derechos exclusivos: el beat se retira de la venta.',
 '## Exclusive License

- Archivos entregados: MP3, WAV y stems (pistas separadas).
- Uso comercial ilimitado en todos los medios.
- El instrumental se retira inmediatamente de la venta y no se licenciará a nadie más.
- Las licencias no exclusivas vendidas antes de esta compra siguen siendo válidas en sus propios términos.
- Crédito obligatorio: "Prod. by [Productor]".
- El productor conserva la autoría y los derechos morales; el reparto de derechos editoriales se acordará por escrito.',
 1, 49900, NULL, NULL, NULL, 1, 40);

INSERT INTO license_file_types (license_id, file_type) VALUES
('01938000-0000-7000-8000-000000000001', 'mp3'),
('01938000-0000-7000-8000-000000000002', 'mp3'),
('01938000-0000-7000-8000-000000000002', 'wav'),
('01938000-0000-7000-8000-000000000003', 'mp3'),
('01938000-0000-7000-8000-000000000003', 'wav'),
('01938000-0000-7000-8000-000000000003', 'stems'),
('01938000-0000-7000-8000-000000000004', 'mp3'),
('01938000-0000-7000-8000-000000000004', 'wav'),
('01938000-0000-7000-8000-000000000004', 'stems');

INSERT INTO genres (id, name, slug, sort_order) VALUES
('01938000-0000-7000-8000-000000000101', 'Trap', 'trap', 10),
('01938000-0000-7000-8000-000000000102', 'Hip Hop', 'hip-hop', 20),
('01938000-0000-7000-8000-000000000103', 'Drill', 'drill', 30),
('01938000-0000-7000-8000-000000000104', 'R&B', 'rnb', 40),
('01938000-0000-7000-8000-000000000105', 'Reggaetón', 'reggaeton', 50),
('01938000-0000-7000-8000-000000000106', 'Afrobeat', 'afrobeat', 60),
('01938000-0000-7000-8000-000000000107', 'Boom Bap', 'boom-bap', 70),
('01938000-0000-7000-8000-000000000108', 'Lo-fi', 'lo-fi', 80),
('01938000-0000-7000-8000-000000000109', 'Pop', 'pop', 90),
('01938000-0000-7000-8000-000000000110', 'Dancehall', 'dancehall', 100);
