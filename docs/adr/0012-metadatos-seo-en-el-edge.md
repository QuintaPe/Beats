# ADR-0012 — Metadatos SEO inyectados en el edge (middleware de Vercel)

**Estado:** Aceptada · **Fecha:** 2026-12-06 · Decisiones D-30 y D-32 · Sustituye el punto "prerender" de [ADR-0009](0009-seo-spa-metadatos-sitemap.md)

## Contexto
La web es una SPA. Google ejecuta JavaScript, pero los rastreadores de redes sociales (WhatsApp, X, Facebook,
Telegram, Discord) no: sin HTML propio por ruta, al compartir un beat no se ve su portada ni su título. ADR-0009 dejó
para la Fase 5 elegir entre prerender en el build o metadatos servidos por el hosting. El frontend se despliega en
Vercel (D-32).

## Decisión
Un **Routing Middleware de Vercel** se ejecuta en cada navegación HTML. El código fuente está en
`apps/web/src/edge/middleware.ts` y se despliega empaquetado en **`apps/web/middleware.js`**: un único archivo JavaScript
sin imports, generado por `npm run build:middleware` y versionado (ver *Consecuencias*). El middleware:
1. Toma el `index.html` del build y pide a la API los datos de la ruta (ajustes del sitio y, en `/beats/:slug`,
   la ficha) con un tiempo máximo de 2,5 s.
2. Sustituye los metadatos por defecto (`data-head="static"`) por título, descripción, canonical, Open Graph, Twitter
   y JSON-LD de la ruta. Los textos salen de `src/lib/routeMeta.ts`, **el mismo módulo** que usan las páginas React,
   así que el HTML inicial y la app nunca discrepan.
3. Devuelve **404 real** para rutas y beats inexistentes (con `noindex`), y `noindex` en las privadas.
4. Añade las cabeceras de seguridad de las páginas, CSP incluida (`src/edge/securityHeaders.ts`, la misma función que
   aplica `vite preview` en los E2E).
5. Sirve `/sitemap.xml` desde la API.

Si la API no responde, se sirve la SPA con los metadatos por defecto: el middleware nunca rompe la web.
Al arrancar, la app retira las etiquetas marcadas con `data-head` porque cada página declara las suyas con `<Seo>`.

## Alternativas
- **Prerender en el build** (navegador headless): los beats publicados después del despliegue no tendrían HTML propio
  hasta el siguiente build; además añade un navegador al proceso de build.
- **Detectar bots por User-Agent** y servirles HTML distinto: frágil y roza el *cloaking*.
- **SSR completo** (React Router en modo framework, Next.js): cambia el modelo de la aplicación entera.

## Consecuencias
- Una petición a la API por navegación HTML (dos en la ficha de un beat). Las respuestas de la API ya llevan
  `Cache-Control` y el volumen es moderado (D-27).
- La lógica del middleware es TypeScript estándar (`Request`/`Response`) en `src/edge/`, con pruebas unitarias; cambiar
  de hosting solo exige adaptar `src/edge/middleware.ts`.
- **Se despliega ya empaquetado** (2026-12-07): con TypeScript 7, Vercel compilaba `middleware.ts` con el `tsconfig` de
  Vite (`noEmit`, tipos `vite/client`) y el middleware quedaba inservible (`500 MIDDLEWARE_INVOCATION_FAILED`). Ahora
  Vercel recibe JavaScript sin imports y no compila nada. `npm run build` lo regenera, una prueba ejecuta el archivo
  generado y `npm run ci` falla si el versionado no coincide con el fuente.
- Ningún error del middleware puede tumbar la web: los fallos de la API (metadatos y sitemap) se capturan.
- En despliegues de *preview* protegidos por Vercel Authentication el middleware no puede leer `index.html` y deja
  pasar la petición sin metadatos (sin efecto en producción).
