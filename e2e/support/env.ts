import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Configuración compartida por el arranque de la API, el de la web y las pruebas. */
export const E2E = {
  apiPort: 4010,
  webPort: 4173,
  web: 'http://localhost:4173',
  /** Almacenamiento S3 simulado (servidor local de start-api.ts): solo responde a URLs firmadas. */
  s3Port: 4012,
  s3: 'http://localhost:4012',
  dir: join(tmpdir(), 'beats-e2e'),
  webhookSecret: 'whsec_e2elocal',
  admin: { email: 'admin@e2e.test', password: 'Admin-e2e-2026!' },
  /** Con una clave de test real de Stripe, el checkout crea sesiones reales. */
  stripeKey: process.env.E2E_STRIPE_SECRET_KEY ?? '',
};

export const dbUrl = () => `file:${join(E2E.dir, 'e2e.db')}`;

export function apiEnv(): Record<string, string> {
  return {
    // development: en producción la API exige https y cookies Secure, imposibles en localhost.
    NODE_ENV: 'development',
    PORT: String(E2E.apiPort),
    APP_URL: E2E.web,
    API_URL: E2E.web, // la API se sirve por el proxy de la web (mismo origen)
    LOG_LEVEL: 'warn',
    RATE_LIMIT: 'off', // los límites se prueban en la API (auth.test.ts); aquí provocarían falsos fallos
    TURSO_DATABASE_URL: dbUrl(),
    APP_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e-xx',
    S3_ENDPOINT: E2E.s3,
    S3_ACCESS_KEY_ID: 'e2e',
    S3_SECRET_ACCESS_KEY: 'e2e',
    S3_BUCKET_PUBLIC: 'public',
    S3_BUCKET_PRIVATE: 'private',
    S3_FORCE_PATH_STYLE: 'true',
    // Como en producción con Backblaze (ADR-0013): portadas y previews por la redirección firmada de /media.
    PUBLIC_ASSETS_URL: `http://localhost:${E2E.apiPort}/media`,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '2525',
    MAIL_FROM: 'Beats E2E <no-reply@e2e.test>',
    ADMIN_NOTIFICATION_EMAIL: 'avisos@e2e.test',
    STRIPE_SECRET_KEY: E2E.stripeKey || 'sk_test_e2elocalonly',
    STRIPE_WEBHOOK_SECRET: E2E.webhookSecret,
  };
}
