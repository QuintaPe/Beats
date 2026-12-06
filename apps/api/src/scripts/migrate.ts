/**
 * Aplica las migraciones pendientes. Solo necesita TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN si es remoto).
 *   npm run db:migrate            (desarrollo, lee .env)
 *   npm run db:migrate:prod       (producción; normalmente no hace falta: la API las aplica al arrancar)
 */
import { createDb } from '../db/client.js';
import { getMigrationStatus, runMigrations } from '../db/migrator.js';

const url = process.env.TURSO_DATABASE_URL;
if (!url) {
  console.error('Falta TURSO_DATABASE_URL');
  process.exit(1);
}

const db = createDb({ url, authToken: process.env.TURSO_AUTH_TOKEN });
try {
  const { all, pending } = await getMigrationStatus(db.client);
  console.log(`Migraciones: ${all.length} en total, ${pending.length} pendientes.`);
  const applied = await runMigrations(db.client);
  for (const v of applied) console.log(`  ✔ ${v}`);
  console.log(applied.length ? 'Base de datos actualizada.' : 'La base de datos ya estaba al día.');
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  db.close();
}
