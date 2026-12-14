import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import type { AppContext } from './context.js';
import { createDb } from './db/client.js';
import { runMigrations } from './db/migrator.js';
import { startJobs } from './jobs/scheduler.js';
import { createLogger } from './lib/logger.js';
import { authRepository } from './modules/auth/auth.repository.js';
import { expireStaleOrders } from './modules/checkout/checkout.repository.js';
import { cleanupPendingUploads } from './modules/uploads/uploads.js';
import { createAudioProcessor } from './services/audio.js';
import { createBrandProvider } from './services/brand.js';
import { createMailer, createSmtpTransport } from './services/mailer.js';
import { createStripeGateway } from './services/payments.js';
import { createS3Storage } from './services/storage.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);
  const db = createDb(config.db);

  // Migraciones pendientes al arrancar (D-33): una sola instancia y migraciones aditivas, así que cada despliegue deja
  // la BD al día sin pasos manuales. Si una migración ya aplicada fue modificada (checksum), no arranca.
  const applied = await runMigrations(db.client);
  if (applied.length) logger.info({ applied }, 'Migraciones aplicadas');

  const transport = createSmtpTransport(config.mail);
  const ctx: AppContext = {
    config,
    db,
    logger,
    storage: createS3Storage(config.storage),
    audio: createAudioProcessor(config.ffmpegPath),
    payments: createStripeGateway(config.stripe),
    mailer: createMailer({ db, transport, from: config.mail.from, logger, getBrand: createBrandProvider(db, config.appUrl) }),
  };

  const { app, services } = createApp(ctx);
  await services.beats.recoverInterruptedPreviews();

  ctx.mailer.verify().catch((err) => logger.warn({ err }, 'No se pudo verificar la conexión SMTP; los correos se reintentarán'));

  const stopJobs = startJobs(
    [
      { name: 'email-queue', everyMs: 30_000, run: () => ctx.mailer.processDue() },
      { name: 'orders-expiry', everyMs: 60_000, run: () => expireStaleOrders(db) },
      { name: 'auth-cleanup', everyMs: 60 * 60_000, run: () => authRepository.deleteExpired(db) },
      { name: 'uploads-cleanup', everyMs: 6 * 60 * 60_000, run: () => cleanupPendingUploads(ctx) },
    ],
    logger,
  );

  const server = app.listen(config.port, config.host, () => logger.info({ host: config.host, port: config.port, env: config.env }, 'API escuchando'));

  // Node con ICU reducida (solo inglés): fechas y precios de correos y contratos saldrían en inglés y no habría
  // imágenes para compartir. Se corrige con NODE_ICU_DATA (docs/12-despliegue.md § ICU).
  if (Intl.DateTimeFormat.supportedLocalesOf('es').length === 0) {
    logger.warn({ icu: process.versions.icu }, 'Node sin datos de ICU para español: define NODE_ICU_DATA con los datos completos');
  }

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'Cerrando…');
    stopJobs();
    server.close();
    const timeout = new Promise((r) => setTimeout(r, 25_000).unref());
    await Promise.race([Promise.all([ctx.mailer.idle(), services.beats.idle()]), timeout]);
    transport.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => logger.error({ err }, 'Promesa rechazada sin capturar'));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
