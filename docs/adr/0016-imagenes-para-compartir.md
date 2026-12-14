# ADR-0016 — Imágenes para compartir en redes generadas por la API

**Estado:** Aceptada · **Fecha:** 2026-12-14 · Relacionada con [ADR-0012](0012-metadatos-seo-en-el-edge.md) (metadatos en
el edge), [ADR-0013](0013-media-por-redireccion-firmada.md) (portadas) y [ADR-0015](0015-identidad-visual-mpr.md)
(identidad visual).

## Contexto
Al pegar el enlace de un beat o de un producto en WhatsApp, Instagram o X, la vista previa usaba la portada tal cual
(`og:image` = portada cuadrada). Las redes recortan esa imagen a 1,91:1, no se ve la marca y no dice nada del beat. Los
clientes de MPR Beats llegan sobre todo desde Instagram, así que esa tarjeta es la primera impresión.

## Decisión
La **API genera una imagen de 1200×630** por beat y por producto publicado, con la identidad de la web.

**Diseño centrado (revisión 2026-12-14, «música, no aparato»):** de fondo, la propia portada muy difuminada y oscurecida
(cada beat tiene su color); en el centro, la portada con esquinas redondeadas y, debajo, el título en cursiva negra
condensada (una línea grande o hasta dos más pequeñas, y la portada encoge), los datos en una línea de texto («108 BPM ·
Cm · Afrobeat»; en productos, tipo y formato) y el precio en una píldora verde («desde 29,99 €»). La marca, pequeña y
centrada, arriba; la web no va en la imagen (ya sale en la tarjeta). **Nada va cerca de los bordes** porque cada red
recorta a su manera: WhatsApp de escritorio quita unos 100 px de cada lado (medido sobre una captura: se ve de x≈102 a
x≈1090), así que el título tiene un ancho máximo de 900 px; con el diseño anterior, portada a la izquierda y texto a
la derecha, el título salía cortado, y con marca y web en las esquinas, cortadas de forma desigual. Las miniaturas
son cuadradas. La URL lleva una versión de diseño (`DESIGN_VERSION`) para que las redes pidan la imagen nueva. Sustituye al diseño de «display» (cajas con rótulos en
mayúsculas monoespaciadas, LED y forma de onda), que chocaba con el rediseño de la web.

- **Rutas:** `GET /api/v1/og/beats/:slug.jpg` y `GET /api/v1/og/products/:slug.jpg` (las URL en `.png` de antes del 2026-12-14 ya no responden), solo publicados. Sin sesión ni
  CSRF (las piden los rastreadores), límite propio de 120 peticiones / 5 min / IP.
- **Versión en la URL:** la ficha (`BeatDetail`, `ProductDTO`) incluye `shareImageUrl` absoluta con `?v=` derivado de
  `updated_at`. Si se edita el beat, cambia la URL y las redes piden la imagen nueva. La web la usa como `og:image`
  (con `og:image:width/height/alt`), tanto en el navegador como en el middleware del edge.
- **Imagen general de la web (2026-12-14):** `GET /api/v1/og/site.jpg` para la portada y las páginas sin imagen
  propia (catálogo, productos, servicios, contacto, licencias, sobre nosotros). La marca grande arriba, en el centro
  las portadas de los **5 últimos beats publicados** en fila (escalonadas, sobre las mismas portadas difuminadas) y
  debajo «Servicios musicales y producción» con una píldora verde «Escucha los beats». Sin beats con portada, solo la
  marca y el lema. `GET /site/settings` devuelve su URL en `shareImageUrl`, con `?v=` derivado del nombre del sitio y
  de las portadas y fechas de edición de esos beats: al publicar o editar uno, las redes piden la nueva. Solo la usa el
  middleware del edge (los rastreadores no ejecutan JavaScript); las páginas privadas y los 404 siguen sin imagen.
- **Render:** [satori](https://github.com/vercel/satori) compone el SVG a partir de un árbol de nodos (sin React) y
  [resvg-js](https://github.com/yisibl/resvg-js) lo rasteriza a PNG. La portada (JPEG, PNG, WebP o AVIF) se descarga del
  almacenamiento y, en una sola pasada del **ffmpeg** que la API ya usa para el audio, se saca un JPEG cuadrado de 600 px y el fondo (1200×630 con desenfoque gaussiano); si falla,
  la imagen sale con la «M» de la marca en su lugar (nunca un error).
- **Formato JPEG (2026-12-14):** el PNG con la portada pesaba ~310 KB y **WhatsApp no mostraba la vista previa** (pedía
  la imagen y la descartaba; su límite práctico ronda los 300 KB). El PNG de resvg se convierte con ffmpeg a JPEG
  (`-q:v 3`): ~70 KB sin diferencia visible. Si ffmpeg falla, se sirve el PNG.
- **Fuentes:** `apps/api/assets/og/` guarda instancias estáticas de Archivo (negra cursiva y negrita, condensadas; y
  regular y seminegrita de ancho normal, para el contrato PDF, sacadas de la fuente variable de Google Fonts) e IBM
  Plex Mono, generadas con fonttools desde los paquetes de Fontsource (licencia OFL, incluida en la carpeta). satori no
  admite fuentes variables ni woff2.
- **Caché:** `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` y, en memoria, los 64 últimos
  renders (cada uno cuesta unos cientos de ms de CPU).

## Alternativas descartadas
- **Generarla en el edge de Vercel (`@vercel/og`):** añade una función nueva al despliegue de la web y obliga a que la
  función pida la portada firmada y los datos a la API; la API ya tiene datos, almacenamiento y ffmpeg.
- **Generarla al publicar y guardarla en el bucket:** habría que regenerarla al cambiar título, precio, licencias o el
  nombre de la marca. Con la versión en la URL y la caché, generarla bajo demanda es más simple y siempre está al día.
- **Componerla solo con ffmpeg (`drawtext`):** sin maquetación (ajuste de líneas, tamaños según el título) y frágil.

## Consecuencias
- Dos dependencias nuevas en la API: `satori` (JavaScript) y `@resvg/resvg-js` (binario nativo precompilado; npm instala
  el de linux-x64-gnu en el VPS). El despliegue no cambia (`npm install` + build), pero la carpeta `apps/api/assets/`
  debe llegar al servidor (está versionada).
- El ffmpeg del servidor debe leer WebP y AVIF para las portadas en esos formatos (el de RPM Fusion lo hace); si no,
  esas imágenes salen sin portada.
- La imagen se cachea en las redes por URL: un cambio de nombre de la marca en Ajustes no se refleja hasta que se
  edite el beat o el producto (o caduque la caché de la red).
