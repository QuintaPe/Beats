import express, { Router } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppContext } from './context.js';
import { uuidv7 } from './lib/crypto.js';
import { loadSession, requireAuth, requireRole } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createLimiters } from './middleware/rateLimit.js';
import { createAdminMiscRouter } from './modules/admin/admin.js';
import { createAccountRouter, createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createAdminBeatsRouter } from './modules/beats/beats.routes.js';
import { createBeatsService } from './modules/beats/beats.service.js';
import { createCatalogRouter } from './modules/catalog/catalog.js';
import { createCheckoutRouter } from './modules/checkout/checkout.routes.js';
import { createCheckoutService } from './modules/checkout/checkout.service.js';
import { createAdminMessagesRouter, createContactRouter } from './modules/contact/contact.js';
import { createDownloadsRouter } from './modules/downloads/downloads.js';
import { createAdminLicensesRouter, createPublicLicensesRouter } from './modules/licenses/licenses.routes.js';
import { createAccountOrdersRouter, createAdminOrdersRouter } from './modules/orders/orders.routes.js';
import { createPaymentsService } from './modules/payments/payments.service.js';
import { createStripeWebhookRouter } from './modules/payments/webhook.routes.js';
import { createSitemapRouter } from './modules/seo/sitemap.js';
import { createShareImageRouter } from './modules/seo/shareImage.js';
import { createMediaRouter } from './modules/media/media.js';
import { createAdminProductsRouter, createPublicProductsRouter } from './modules/products/products.js';
import { createAdminServicesRouter, createPublicServicesRouter } from './modules/services/services.js';
import { createAdminSettingsRouter, createPublicSettingsRouter } from './modules/settings/settings.js';
import { createAdminTaxonomyRouter, createPublicTaxonomyRouter } from './modules/taxonomy/taxonomy.js';
import { createUploadsRouter } from './modules/uploads/uploads.js';

const REQUEST_ID = /^[\w-]{8,64}$/;

/** Construye la aplicación Express sin arrancarla (testable con supertest). */
export function createApp(ctx: AppContext) {
  const { config, logger, db } = ctx;
  const limits = createLimiters(config.rateLimitEnabled);
  const auth = createAuthService(ctx);
  const beats = createBeatsService(ctx);
  const checkout = createCheckoutService(ctx);
  const paymentsService = createPaymentsService(ctx);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : uuidv7();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/health' },
      // Logs compactos: sin cabeceras (evita volcar cookies o datos personales).
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      customProps: (req) => ({ userId: req.user?.id }),
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-Requested-With', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );

  // Webhook de Stripe: necesita el cuerpo sin parsear (firma) y lo llama Stripe, no un navegador → antes de JSON,
  // CSRF y sesión. Su propio límite de tamaño; sin rate limit (Stripe reintenta y su firma ya autentica).
  app.use('/api/v1/payments/webhook/stripe', createStripeWebhookRouter(ctx, paymentsService));

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    await db.execute('SELECT 1');
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  app.use(createSitemapRouter(ctx));
  // Portadas y previews servidas por redirección firmada (sin bucket público): sin sesión ni CSRF, límite propio.
  app.use(createMediaRouter(ctx, limits));
  // Imágenes para compartir en redes: las piden rastreadores, sin sesión ni CSRF (ADR-0016).
  app.use('/api/v1/og', createShareImageRouter(ctx, limits));

  const api = Router();
  api.use(limits.global);
  api.use(csrfProtection(config.corsOrigins));
  api.use(loadSession(config, auth));

  // Público
  api.use('/auth', createAuthRouter(ctx, auth, limits));
  api.use('/account', createAccountRouter(ctx, auth));
  api.use('/account', createAccountOrdersRouter(ctx));
  api.use('/catalog', createCatalogRouter(ctx, limits));
  api.use('/catalog', createPublicTaxonomyRouter(ctx));
  api.use('/licenses', createPublicLicensesRouter(ctx));
  api.use('/site', createPublicSettingsRouter(ctx));
  api.use('/services', createPublicServicesRouter(ctx));
  api.use('/products', createPublicProductsRouter(ctx));
  api.use('/contact', createContactRouter(ctx, limits));
  api.use('/checkout', createCheckoutRouter(ctx, checkout));
  api.use('/downloads', createDownloadsRouter(ctx, limits));

  // Administración: autorización aplicada una sola vez, a todo el subárbol.
  const admin = Router();
  admin.use(requireAuth, requireRole('admin'), limits.admin);
  admin.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  admin.use('/beats', createAdminBeatsRouter(beats));
  admin.use('/', createAdminOrdersRouter(ctx, checkout));
  admin.use('/licenses', createAdminLicensesRouter(ctx));
  admin.use('/services', createAdminServicesRouter(ctx));
  admin.use('/products', createAdminProductsRouter(ctx));
  admin.use('/uploads', createUploadsRouter(ctx));
  admin.use('/messages', createAdminMessagesRouter(ctx));
  admin.use('/settings', createAdminSettingsRouter(ctx));
  admin.use('/', createAdminTaxonomyRouter(ctx));
  admin.use('/', createAdminMiscRouter(ctx));
  api.use('/admin', admin);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return { app, services: { auth, beats, checkout, payments: paymentsService } };
}
