import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrator.js';

/**
 * Migración 0005 (ADR-0014): reconstruye order_items, license_grants y downloads. Se aplica sobre una base con
 * ventas ya registradas (hasta la 0004) y se comprueba que no se pierde ni cambia nada y que las restricciones siguen.
 */
const SRC = new URL('../migrations/', import.meta.url).pathname;
let dir: string;
let db: Db;

const exec = (sql: string, args: (string | number | null)[] = []) => db.execute({ sql, args });
const ids = { user: 'u1', beat: 'b1', beat2: 'b2', asset: 'a1', file: 'f1', order: 'o1' };

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'beats-m5-'));
  const migDir = join(dir, 'migrations');
  await mkdir(migDir);
  const files = (await readdir(SRC)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files.filter((x) => x < '0005')) await copyFile(join(SRC, f), join(migDir, f));
  db = createDb({ url: `file:${join(dir, 'm.db')}` });
  await runMigrations(db.client, migDir);

  // Ventas anteriores a la migración: dos líneas (una exclusiva), dos licencias (una revocada) y una descarga.
  const [basic, exclusive] = (await exec("SELECT id FROM licenses ORDER BY is_exclusive, sort_order")).rows.map((r) => String(r.id));
  await exec("INSERT INTO users (id, email, password_hash, name) VALUES (?, 'c@test.dev', 'x', 'Cliente')", [ids.user]);
  await exec("INSERT INTO beats (id, slug, title, bpm, status, availability) VALUES (?, 'uno', 'Uno', 90, 'published', 'available')", [ids.beat]);
  await exec("INSERT INTO beats (id, slug, title, bpm, status, availability) VALUES (?, 'dos', 'Dos', 90, 'published', 'sold_exclusive')", [ids.beat2]);
  await exec("INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, status) VALUES (?, 'private', 'audio/x.mp3', 'audio', 'audio/mpeg', 10, 'ready')", [ids.asset]);
  await exec("INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, 'mp3')", [ids.file, ids.beat, ids.asset]);
  await exec(
    `INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency, subtotal_cents, total_cents, idempotency_key, expires_at)
     VALUES (?, 'P1', ?, 'c@test.dev', 'Cliente', 'paid', 'eur', 52998, 52998, 'k1', '2030-01-01')`,
    [ids.order, ids.user],
  );
  await exec(`INSERT INTO order_items (id, order_id, beat_id, license_id, beat_title, license_name, license_terms, file_types, is_exclusive, unit_price_cents)
              VALUES ('i2', ?, ?, ?, 'Dos', 'Exclusive', 'Condiciones E', 'mp3,wav,stems', 1, 49900)`, [ids.order, ids.beat2, exclusive!]);
  await exec(`INSERT INTO order_items (id, order_id, beat_id, license_id, beat_title, license_name, license_terms, file_types, is_exclusive, unit_price_cents)
              VALUES ('i1', ?, ?, ?, 'Uno', 'Basic', 'Condiciones B', 'mp3', 0, 2999)`, [ids.order, ids.beat, basic!]);
  await exec(`INSERT INTO license_grants (id, license_number, order_item_id, user_id, beat_id, license_id, is_exclusive, status)
              VALUES ('g2', 'LIC-2', 'i2', ?, ?, ?, 1, 'active')`, [ids.user, ids.beat2, exclusive!]);
  await exec(`INSERT INTO license_grants (id, license_number, order_item_id, user_id, beat_id, license_id, is_exclusive, status, revoked_at)
              VALUES ('g1', 'LIC-1', 'i1', ?, ?, ?, 0, 'revoked', '2026-01-01')`, [ids.user, ids.beat, basic!]);
  await exec("INSERT INTO downloads (id, license_grant_id, beat_file_id, user_id, ip) VALUES ('d1', 'g2', ?, ?, 'h')", [ids.file, ids.user]);

  await copyFile(join(SRC, '0005_products.sql'), join(migDir, '0005_products.sql'));
  expect(await runMigrations(db.client, migDir)).toEqual(['0005_products']);
});

afterAll(async () => {
  db.close();
  await rm(dir, { recursive: true, force: true });
});

describe('migración 0005: ventas con beats y productos', () => {
  it('conserva todas las filas, su orden y sus datos', async () => {
    const items = (await exec('SELECT id, kind, title, license_name, license_terms, file_types, is_exclusive, unit_price_cents, product_id FROM order_items ORDER BY rowid')).rows;
    expect(items.map((r) => ({ ...r }))).toEqual([
      { id: 'i2', kind: 'beat', title: 'Dos', license_name: 'Exclusive', license_terms: 'Condiciones E', file_types: 'mp3,wav,stems', is_exclusive: 1, unit_price_cents: 49900, product_id: null },
      { id: 'i1', kind: 'beat', title: 'Uno', license_name: 'Basic', license_terms: 'Condiciones B', file_types: 'mp3', is_exclusive: 0, unit_price_cents: 2999, product_id: null },
    ]);
    const grants = (await exec('SELECT id, status, revoked_at, is_exclusive FROM license_grants ORDER BY rowid')).rows.map((r) => ({ ...r }));
    expect(grants).toEqual([
      { id: 'g2', status: 'active', revoked_at: null, is_exclusive: 1 },
      { id: 'g1', status: 'revoked', revoked_at: '2026-01-01', is_exclusive: 0 },
    ]);
    expect({ ...(await exec('SELECT license_grant_id, beat_file_id, asset_id FROM downloads')).rows[0] }).toEqual({ license_grant_id: 'g2', beat_file_id: ids.file, asset_id: null });
    expect((await exec('PRAGMA foreign_key_check')).rows).toHaveLength(0);
    // Las claves foráneas apuntan a las tablas definitivas, no a las temporales «_new».
    const schema = (await exec("SELECT group_concat(sql, ' ') AS s FROM sqlite_master")).rows[0]!.s as string;
    expect(schema).not.toMatch(/_new/);
  });

  it('mantiene las restricciones: exclusividad, RESTRICT, coherencia del tipo de línea y producto único por cliente', async () => {
    const [basic] = (await exec('SELECT id FROM licenses WHERE is_exclusive = 0 LIMIT 1')).rows.map((r) => String(r.id));
    // Otra exclusiva activa del mismo beat: rechazada.
    await exec(`INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency, subtotal_cents, total_cents, idempotency_key, expires_at)
                VALUES ('o3', 'P3', ?, 'c@test.dev', 'Cliente', 'paid', 'eur', 1, 1, 'k3', '2030-01-01')`, [ids.user]);
    await exec(`INSERT INTO order_items (id, order_id, kind, beat_id, license_id, title, license_name, license_terms, unit_price_cents)
                VALUES ('i3', 'o3', 'beat', ?, ?, 'Uno', 'Basic', 'x', 1)`, [ids.beat, basic!]);
    await expect(exec(`INSERT INTO license_grants (id, license_number, order_item_id, user_id, beat_id, license_id, is_exclusive)
                       VALUES ('g3', 'LIC-3', 'i3', ?, ?, ?, 1)`, [ids.user, ids.beat2, basic!])).rejects.toThrow(/UNIQUE/);
    // No se borra lo vendido.
    await expect(exec('DELETE FROM order_items WHERE id = ?', ['i1'])).rejects.toThrow(/FOREIGN KEY/);
    await expect(exec('DELETE FROM beats WHERE id = ?', [ids.beat])).rejects.toThrow(/FOREIGN KEY/);
    // Una línea de producto no puede llevar beat.
    await exec("INSERT INTO products (id, type, title, slug, price_cents) VALUES ('p1', 'drumkit', 'Kit', 'kit', 1500)");
    await expect(exec(`INSERT INTO order_items (id, order_id, kind, beat_id, product_id, title, license_name, license_terms, unit_price_cents)
                       VALUES ('i4', ?, 'product', ?, 'p1', 'Kit', 'Drumkit', '', 1500)`, [ids.order, ids.beat])).rejects.toThrow(/CHECK/);
    await exec(`INSERT INTO order_items (id, order_id, kind, product_id, title, license_name, license_terms, unit_price_cents)
                VALUES ('i4', ?, 'product', 'p1', 'Kit', 'Drumkit', '', 1500)`, [ids.order]);
    await exec(`INSERT INTO license_grants (id, license_number, order_item_id, user_id, product_id, is_exclusive) VALUES ('g4', 'LIC-4', 'i4', ?, 'p1', 0)`, [ids.user]);
    // El mismo producto dos veces en el mismo pedido, o dos licencias activas del mismo producto: rechazado.
    await expect(exec(`INSERT INTO order_items (id, order_id, kind, product_id, title, license_name, license_terms, unit_price_cents)
                       VALUES ('i5', ?, 'product', 'p1', 'Kit', 'Drumkit', '', 1500)`, [ids.order])).rejects.toThrow(/UNIQUE/);
    await exec(`INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency, subtotal_cents, total_cents, idempotency_key, expires_at)
                VALUES ('o2', 'P2', ?, 'c@test.dev', 'Cliente', 'paid', 'eur', 1500, 1500, 'k2', '2030-01-01')`, [ids.user]);
    await exec(`INSERT INTO order_items (id, order_id, kind, product_id, title, license_name, license_terms, unit_price_cents)
                VALUES ('i6', 'o2', 'product', 'p1', 'Kit', 'Drumkit', '', 1500)`);
    await expect(exec(`INSERT INTO license_grants (id, license_number, order_item_id, user_id, product_id, is_exclusive) VALUES ('g6', 'LIC-6', 'i6', ?, 'p1', 0)`, [ids.user])).rejects.toThrow(/UNIQUE/);
    // Una descarga necesita archivo de beat o de producto.
    await expect(exec("INSERT INTO downloads (id, license_grant_id) VALUES ('d2', 'g4')")).rejects.toThrow(/CHECK/);
  });

  it('carga los textos de la página de productos', async () => {
    const keys = (await exec("SELECT key FROM site_settings WHERE key LIKE 'products%' ORDER BY key")).rows.map((r) => r.key);
    expect(keys).toEqual(['productsDrumkitsText', 'productsInfo', 'productsIntro', 'productsTemplatesText']);
  });
});
