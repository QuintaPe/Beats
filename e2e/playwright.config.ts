import { defineConfig, devices } from '@playwright/test';
import { E2E } from './support/env.ts';

/**
 * Pruebas E2E (docs/13-pruebas.md): API y web compiladas (`npm run build` antes), BD desechable y navegador real.
 * Serie y un solo worker: comparten la BD sembrada al arrancar.
 */
export default defineConfig({
  testDir: './tests',
  outputDir: './.results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { outputFolder: './.report', open: 'never' }]],
  use: {
    baseURL: E2E.web,
    locale: 'es-ES',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] }, grep: /@movil/ },
  ],
  webServer: [
    {
      command: 'node e2e/support/start-api.ts',
      cwd: '..',
      url: `http://localhost:${E2E.apiPort}/health`,
      reuseExistingServer: false,
      stdout: 'ignore', // logs de la API (incluye los 502 esperados de Stripe sin clave); los errores de arranque salen por stderr
      timeout: 60_000,
    },
    {
      command: `npm run preview -w @beats/web -- --port ${E2E.webPort} --strictPort`,
      cwd: '..',
      url: E2E.web,
      reuseExistingServer: false,
      env: {
        VITE_DEV_API_TARGET: `http://localhost:${E2E.apiPort}`,
        VITE_ASSETS_URL: `http://localhost:${E2E.apiPort}/media`,
        VITE_UPLOAD_ORIGINS: E2E.s3,
      },
      timeout: 60_000,
    },
  ],
});
