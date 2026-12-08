import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrator.js';

/** Migración 0006 (Fase 10): el nombre genérico pasa a «MPR Beats»; uno ya personalizado se respeta. */
const SRC = new URL('../migrations/', import.meta.url).pathname;
const dirs: string[] = [];
afterAll(async () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

async function nameAfterMigration(stored: string | null) {
  const dir = await mkdtemp(join(tmpdir(), 'beats-m6-'));
  dirs.push(dir);
  const migDir = join(dir, 'migrations');
  await mkdir(migDir);
  const files = (await readdir(SRC)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files.filter((x) => x < '0006')) await copyFile(join(SRC, f), join(migDir, f));
  const db = createDb({ url: `file:${join(dir, 'm.db')}` });
  await runMigrations(db.client, migDir);
  if (stored !== null) {
    await db.execute({ sql: "INSERT INTO site_settings (key, value) VALUES ('producerName', ?)", args: [JSON.stringify(stored)] });
  }
  for (const f of files.filter((x) => x >= '0006')) await copyFile(join(SRC, f), join(migDir, f));
  await runMigrations(db.client, migDir);
  const row = (await db.execute("SELECT value FROM site_settings WHERE key = 'producerName'")).rows[0];
  db.client.close();
  return row ? JSON.parse(String(row.value)) : null;
}

describe('migración 0006: marca', () => {
  it('cambia el nombre genérico y respeta uno personalizado', async () => {
    expect(await nameAfterMigration('Productor')).toBe('MPR Beats');
    expect(await nameAfterMigration('DJ Prueba')).toBe('DJ Prueba');
    expect(await nameAfterMigration(null)).toBeNull(); // sin fila: la API usa el valor por defecto («MPR Beats»)
  });
});
