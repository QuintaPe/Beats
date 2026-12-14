# Registro de decisiones arquitectónicas (ADR)

Cada decisión importante se documenta en un archivo `NNNN-titulo.md` con: contexto, decisión, alternativas y consecuencias.
Estados: **Propuesta** → **Aceptada** / **Rechazada** / **Sustituida por ADR-XXXX**.

| ADR | Título | Estado |
|---|---|---|
| [0001](0001-monorepo-npm-workspaces.md) | Monorepo con npm workspaces y esquemas compartidos | Aceptada |
| [0002](0002-sesiones-opacas.md) | Sesiones opacas en servidor en lugar de JWT | Aceptada |
| [0003](0003-sql-sin-orm-y-migraciones.md) | SQL parametrizado sin ORM y runner de migraciones propio | Aceptada |
| [0004](0004-css-modules-y-tokens.md) | CSS Modules + design tokens | Aceptada |
| [0005](0005-almacenamiento-s3-urls-firmadas.md) | Almacenamiento S3-compatible con URLs firmadas | Aceptada |
| [0006](0006-exclusividad-reserva-atomica.md) | Exclusividad mediante reserva atómica y confirmación por webhook | Aceptada |
| [0007](0007-previews-ffmpeg-en-proceso.md) | Generación de previews con ffmpeg en el proceso de la API | Aceptada |
| [0008](0008-cola-de-correo-persistente.md) | Cola de correo persistente en la base de datos | Aceptada |
| [0009](0009-seo-spa-metadatos-sitemap.md) | SEO de la SPA: metadatos por ruta, sitemap en la API y prerender en la Fase 5 | Aceptada |
| [0010](0010-pasarela-webhooks-y-reglas-de-reserva.md) | Pasarela de pago tras una interfaz, procesamiento de webhooks y reglas de reserva | Aceptada |
| [0011](0011-despliegue-vps-pm2-nginx.md) | API en el VPS propio con PM2 y Nginx | Aceptada |
| [0012](0012-metadatos-seo-en-el-edge.md) | Metadatos SEO inyectados en el edge (middleware de Vercel) | Aceptada |
| [0013](0013-media-por-redireccion-firmada.md) | Portadas y previews por redirección firmada (sin bucket público) | Aceptada |
| [0014](0014-pedidos-con-beats-y-productos.md) | Pedidos con licencias de beats y productos digitales | Aceptada |
| [0015](0015-identidad-visual-mpr.md) | Identidad visual de MPR Beats: panel de estudio con el verde de la marca | Aceptada |
| [0016](0016-imagenes-para-compartir.md) | Imágenes para compartir en redes generadas por la API | Aceptada |
| [0017](0017-transiciones-entre-paginas.md) | Transiciones entre páginas con View Transitions | Aceptada |
