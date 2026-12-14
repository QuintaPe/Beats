import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { securityHeaders } from './src/edge/securityHeaders';

/** robots.txt generado en el build con la URL real del sitio (el sitemap lo sirve la API). */
function robotsTxt(siteUrl: string): Plugin {
  return {
    name: 'beats-robots',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nDisallow: /admin\nDisallow: /cuenta\nAllow: /\n\nSitemap: ${siteUrl.replace(/\/$/, '')}/sitemap.xml\n`,
      });
    },
  };
}

/**
 * Precarga de las fuentes de la primera pantalla (texto latino y cursiva de los titulares): sin esperar a que el CSS
 * las descubra, el titular de la portada no salta de la fuente de reserva a Archivo.
 */
function preloadFonts(): Plugin {
  const wanted = /^assets\/(archivo-latin-wdth-normal|archivo-display-black-italic)-[\w-]+\.woff2$/;
  return {
    name: 'beats-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, ctx) =>
        Object.keys(ctx.bundle ?? {})
          .filter((f) => wanted.test(f))
          .map((f) => ({ tag: 'link', injectTo: 'head' as const, attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: '' } })),
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const siteUrl = env.VITE_SITE_URL || 'http://localhost:5173';
  const apiTarget = env.VITE_DEV_API_TARGET || 'http://localhost:4000';
  return {
    plugins: [react(), robotsTxt(siteUrl), preloadFonts()],
    server: {
      port: 5173,
      // En desarrollo la API se sirve bajo el mismo origen: cookies y CORS sin configuración extra.
      proxy: {
        '/api': { target: apiTarget, changeOrigin: false },
        '/sitemap.xml': { target: apiTarget },
      },
    },
    // `vite preview` (E2E): mismo proxy que en desarrollo y las mismas cabeceras que en producción (middleware de Vercel).
    preview: { port: 4173, headers: securityHeaders(env) },
    build: {
      target: 'es2022',
      // Sin sourcemaps públicos en producción; `VITE_SOURCEMAP=true` los genera para depurar un build concreto.
      sourcemap: env.VITE_SOURCEMAP === 'true',
      rollupOptions: {
        output: {
          manualChunks: (id) => (id.includes('node_modules/react') || id.includes('node_modules/scheduler') ? 'react' : undefined),
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
    },
  };
});
