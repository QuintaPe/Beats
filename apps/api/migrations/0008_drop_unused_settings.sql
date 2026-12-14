-- D-61: Ajustes sin uso. La descripción de la portada y el título y texto de «Sobre nosotros» ya no se editan: la web
-- usa sus textos fijos (lib/routeMeta.ts, features/about/story.ts). Se borran los valores guardados.
DELETE FROM site_settings WHERE key IN ('heroTagline', 'aboutTitle', 'aboutBody');
