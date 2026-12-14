import { z } from 'zod';

/**
 * Configuración validada al arrancar. Si falta o es incorrecta una variable, el proceso no arranca.
 * Ver docs/08-servicios-externos.md.
 */
const boolString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    /** Interfaz de escucha. En el VPS, 127.0.0.1: solo Nginx (en la misma máquina) llega a la API. */
    HOST: z.string().min(1).default('0.0.0.0'),
    APP_URL: z.url(),
    API_URL: z.url(),
    CORS_EXTRA_ORIGINS: z.string().default(''),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    RATE_LIMIT: z.enum(['on', 'off']).default('on'),

    TURSO_DATABASE_URL: z.string().min(1),
    TURSO_AUTH_TOKEN: z.string().optional(),

    APP_SECRET: z.string().min(32, 'APP_SECRET debe tener al menos 32 caracteres'),
    SESSION_COOKIE_NAME: z.string().regex(/^[a-z_]+$/).default('bt_session'),
    COOKIE_DOMAIN: z.string().optional(),

    S3_ENDPOINT: z.url(),
    S3_REGION: z.string().default('auto'),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_BUCKET_PUBLIC: z.string().min(1),
    S3_BUCKET_PRIVATE: z.string().min(1),
    S3_FORCE_PATH_STYLE: boolString.default(false),
    PUBLIC_ASSETS_URL: z.url(),

    CURRENCY: z.string().length(3).toLowerCase().default('eur'),
    RESERVATION_MINUTES: z.coerce.number().int().min(30).max(24 * 60).default(30),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_SECURE: boolString.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.string().min(3),
    /** Uno o varios buzones separados por comas: todos reciben los avisos de administración. */
    ADMIN_NOTIFICATION_EMAIL: z
      .string()
      .transform((v) => v.split(',').map((e) => e.trim()).filter(Boolean))
      .pipe(z.array(z.email()).min(1))
      .transform((list) => list.join(', ')),

    FFMPEG_PATH: z.string().default('ffmpeg'),

    STRIPE_SECRET_KEY: z.string().regex(/^(sk|rk)_(test|live)_\w+$/, 'Clave secreta de Stripe no válida (sk_test_…, sk_live_… o rk_…)'),
    STRIPE_WEBHOOK_SECRET: z.string().regex(/^whsec_\w+$/, 'Secreto de webhook de Stripe no válido (whsec_…)'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    for (const key of ['APP_URL', 'API_URL', 'PUBLIC_ASSETS_URL'] as const) {
      if (!env[key].startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'En producción debe usar https' });
      }
    }
    if (env.RATE_LIMIT === 'off') {
      ctx.addIssue({ code: 'custom', path: ['RATE_LIMIT'], message: 'No se puede desactivar en producción' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuración no válida:\n${lines.join('\n')}`);
  }
  const env = parsed.data;
  const isProd = env.NODE_ENV === 'production';
  return {
    env: env.NODE_ENV,
    isProd,
    isTest: env.NODE_ENV === 'test',
    port: env.PORT,
    host: env.HOST,
    appUrl: env.APP_URL.replace(/\/$/, ''),
    apiUrl: env.API_URL.replace(/\/$/, ''),
    corsOrigins: [
      new URL(env.APP_URL).origin,
      ...env.CORS_EXTRA_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ],
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    rateLimitEnabled: env.RATE_LIMIT === 'on',
    db: { url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN },
    secret: env.APP_SECRET,
    session: {
      cookieName: env.SESSION_COOKIE_NAME,
      cookieDomain: env.COOKIE_DOMAIN,
      secureCookie: isProd,
      customerTtlDays: 30,
      adminTtlHours: 12,
    },
    storage: {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      publicBucket: env.S3_BUCKET_PUBLIC,
      privateBucket: env.S3_BUCKET_PRIVATE,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      publicBaseUrl: env.PUBLIC_ASSETS_URL.replace(/\/$/, ''),
    },
    commerce: {
      currency: env.CURRENCY,
      reservationMinutes: env.RESERVATION_MINUTES,
      /** Validez de los enlaces de descarga enviados por correo (D-12). */
      downloadLinkDays: 7,
    },
    stripe: {
      secretKey: env.STRIPE_SECRET_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      liveMode: env.STRIPE_SECRET_KEY.includes('_live_'),
    },
    mail: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.MAIL_FROM,
      adminEmail: env.ADMIN_NOTIFICATION_EMAIL,
    },
    ffmpegPath: env.FFMPEG_PATH,
  };
}

export type Config = ReturnType<typeof loadConfig>;
