import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@libsql/client';
import { sha256 } from '../lib/crypto.js';
import { rows } from './client.js';

/**
 * Runner de migraciones (ADR-0003).
 * - Archivos `NNNN_nombre.sql` aplicados en orden, cada uno en su propia transacción.
 * - Se guarda el checksum: si una migración aplicada se edita, se aborta (las migraciones son inmutables).
 */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

interface Migration {
  version: string;
  sql: string;
  checksum: string;
}

async function loadMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
  return Promise.all(
    files.map(async (f) => {
      const sql = await readFile(join(dir, f), 'utf8');
      return { version: f.replace(/\.sql$/, ''), sql, checksum: sha256(sql) };
    }),
  );
}

async function ensureTable(client: Client) {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`,
  );
}

export async function getMigrationStatus(client: Client, dir = MIGRATIONS_DIR) {
  await ensureTable(client);
  const all = await loadMigrations(dir);
  const applied = new Map(
    rows<{ version: string; checksum: string }>(
      await client.execute('SELECT version, checksum FROM schema_migrations'),
    ).map((r) => [r.version, r.checksum]),
  );
  for (const m of all) {
    const sum = applied.get(m.version);
    if (sum && sum !== m.checksum) {
      throw new Error(`La migración ${m.version} ha cambiado después de aplicarse. Crea una migración nueva.`);
    }
  }
  return { all, pending: all.filter((m) => !applied.has(m.version)) };
}

export async function runMigrations(client: Client, dir = MIGRATIONS_DIR): Promise<string[]> {
  const { pending } = await getMigrationStatus(client, dir);
  for (const m of pending) {
    const tx = await client.transaction('write');
    try {
      await tx.executeMultiple(m.sql);
      await tx.execute({
        sql: 'INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)',
        args: [m.version, m.checksum, new Date().toISOString()],
      });
      await tx.commit();
    } catch (err) {
      await tx.rollback().catch(() => undefined);
      throw new Error(`Error aplicando ${m.version}: ${(err as Error).message}`, { cause: err });
    } finally {
      tx.close();
    }
  }
  return pending.map((m) => m.version);
}
