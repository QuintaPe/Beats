import type { Config } from './config/env.js';
import type { Db } from './db/client.js';
import type { Logger } from './lib/logger.js';
import type { AudioProcessor } from './services/audio.js';
import type { Mailer } from './services/mailer.js';
import type { PaymentGateway } from './services/payments.js';
import type { Storage } from './services/storage.js';

/**
 * Dependencias compartidas de la aplicación. Se construyen una vez en `server.ts`
 * (o en las pruebas, con dobles de almacenamiento y transporte SMTP) y se inyectan en los módulos.
 */
export interface AppContext {
  config: Config;
  db: Db;
  logger: Logger;
  storage: Storage;
  mailer: Mailer;
  audio: AudioProcessor;
  payments: PaymentGateway;
}
