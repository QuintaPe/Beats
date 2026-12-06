import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const siteUrl = env.VITE_SITE_URL || 'http://localhost:5173';
  const apiTarget = env.VITE_DEV_API_TARGET || 'http://localhost:4000';
  return {
    plugins: [react(), robotsTxt(siteUrl)],
    server: {
      port: 5173,
      // En desarrollo la API se sirve bajo el mismo origen: cookies y CORS sin configuración extra.
      proxy: {
        '/api': { target: apiTarget, changeOrigin: false },
        '/sitemap.xml': { target: apiTarget },
      },
    },
    build: {
      target: 'es2022',
      sourcemap: true,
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
