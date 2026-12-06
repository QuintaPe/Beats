# ADR-0009 — SEO de la SPA: metadatos por ruta, sitemap en la API y prerender en la Fase 5

**Estado:** Aceptada; el punto del prerender lo sustituye [ADR-0012](0012-metadatos-seo-en-el-edge.md) · **Fecha:** 2026-12-06

## Contexto
El frontend es una SPA (React + Vite) desplegada como estáticos. D-19 decidió "SPA + prerender de rutas públicas"
porque las fichas de beats deben indexarse bien y verse correctamente al compartirse en redes (los rastreadores de
redes sociales no ejecutan JavaScript). El sitemap necesita la lista de beats publicados, que solo conoce la API.

## Decisión
- **Metadatos por ruta** con el soporte nativo de React 19 (`<title>`, `<meta>`, `<link>` dentro de componentes):
  componente `<Seo>` con título, descripción, canonical, Open Graph/Twitter y `noindex` en páginas privadas.
  Sin dependencias como react-helmet.
- **Datos estructurados** JSON-LD `Product` + `AggregateOffer` en la ficha del beat.
- **`sitemap.xml` servido por la API** (`GET /sitemap.xml`, fuera de `/api/v1`, caché 1 h) con las páginas estáticas
  y los beats publicados; el hosting de la web reescribe `/sitemap.xml` hacia la API. En desarrollo, el proxy de Vite.
- **`robots.txt` generado en el build** de la web a partir de `VITE_SITE_URL`.
- **El prerender se implementa en la Fase 5** (rendimiento y producción), cuando se elija el hosting: generar HTML
  estático de las rutas públicas en el build, o servir un HTML con metadatos para los rastreadores. Hasta entonces
  Google indexa la SPA (ejecuta JS); las vistas previas en redes usarán los metadatos del `index.html`.

## Alternativas
- SSR (React Router en modo framework, Next.js): resuelve todo pero cambia el modelo de despliegue y añade un servidor
  de render; desproporcionado para el tamaño del catálogo.
- Generar el sitemap en el build de la web: quedaría desactualizado al publicar un beat hasta el siguiente despliegue.

## Consecuencias
Configuración extra en el hosting (reescritura de `/sitemap.xml` y, en la Fase 5, el prerender). Los componentes de
página ya declaran sus metadatos, así que el prerender podrá reutilizarlos sin cambios.
