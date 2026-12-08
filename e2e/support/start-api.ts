/**
 * Arranque de la API para los E2E: BD nueva con las migraciones reales, beats de prueba publicados (con sus archivos
 * en el bucket privado simulado), un administrador y la API compilada (apps/api/dist). Lo lanza Playwright (webServer).
 * Los datos son de PRUEBA y viven en un directorio temporal que se borra en cada ejecución.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { apiEnv, dbUrl, E2E } from './env.ts';

const dist = new URL('../../apps/api/dist/', import.meta.url);
const { runMigrations } = await import(new URL('db/migrator.js', dist).href);
const { hashPassword } = await import(new URL('lib/password.js', dist).href);

rmSync(E2E.dir, { recursive: true, force: true });
mkdirSync(E2E.dir, { recursive: true });
Object.assign(process.env, apiEnv());

const db = createClient({ url: dbUrl() });
await runMigrations(db);

// Fixtures del almacenamiento: portada PNG y, si hay ffmpeg, un MP3.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
writeFileSync(join(E2E.dir, 'cover.png'), Buffer.from(PNG, 'base64'));
try {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=20', join(E2E.dir, 'preview.mp3')]);
} catch {
  console.warn('[e2e] ffmpeg no disponible: se omitirá la prueba del reproductor');
}

const id = () => randomUUID();
const exec = (sql: string, args: (string | number | null)[] = []) => db.execute({ sql, args });
const asset = async (bucket: 'public' | 'private', key: string, kind: string, mime: string) => {
  const a = id();
  await exec(`INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, status) VALUES (?, ?, ?, ?, ?, 4200000, 'ready')`, [a, bucket, key, kind, mime]);
  return a;
};

const licenses = (await exec('SELECT id, default_price_cents FROM licenses')).rows;
const genre = async (slug: string) => {
  const row = (await exec('SELECT id FROM genres WHERE slug = ?', [slug])).rows[0];
  return row ? String(row.id) : null;
};
const BEATS: [string, string, number, number][] = [
  ['Midnight Drill', 'drill', 142, 1],
  ['Golden Hour', 'rnb', 92, 1],
  ['Neon Rain', 'trap', 150, 0],
  ['Concrete Jungle', 'boom-bap', 88, 0],
  ['Lost Signal', 'trap', 138, 0],
];
for (const [i, [title, g, bpm, featured]] of BEATS.entries()) {
  const b = id();
  const slug = title.toLowerCase().replace(/\s+/g, '-');
  const cover = await asset('public', `covers/${slug}.png`, 'cover', 'image/png');
  const preview = await asset('public', `previews/${slug}.mp3`, 'preview', 'audio/mpeg');
  const wave = JSON.stringify(Array.from({ length: 200 }, (_, k) => +(0.3 + 0.6 * Math.abs(Math.sin(k / 7 + i))).toFixed(3)));
  await exec(
    `INSERT INTO beats (id, slug, title, genre_id, bpm, key_root, key_mode, duration_seconds, cover_asset_id, preview_asset_id,
                        preview_status, waveform, status, is_featured, published_at)
     VALUES (?, ?, ?, ?, ?, 'A', 'minor', 20, ?, ?, 'ready', ?, 'published', ?, ?)`,
    [b, slug, title, await genre(g), bpm, cover, preview, wave, featured, new Date(Date.now() - i * 86_400_000).toISOString()],
  );
  for (const [t, mime, kind] of [['mp3', 'audio/mpeg', 'audio'], ['wav', 'audio/wav', 'audio'], ['stems', 'application/zip', 'stems']]) {
    await exec('INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, ?)', [id(), b, await asset('private', `beats/${b}/${t}`, kind!, mime!), t!]);
  }
  for (const l of licenses) {
    await exec('INSERT INTO beat_licenses (id, beat_id, license_id, price_cents) VALUES (?, ?, ?, ?)', [id(), b, String(l.id), Number(l.default_price_cents)]);
  }
}
// Un producto digital publicado (Fase 9) con portada, demo y archivo.
await exec(
  `INSERT INTO products (id, type, slug, title, summary, contents, delivery_format, terms, price_cents, cover_asset_id, demo_asset_id,
                         file_asset_id, status, published_at)
   VALUES (?, 'drumkit', 'drumkit-e2e', 'Drumkit E2E', '50 sonidos de prueba.', '- 20 kicks\n- 30 hi-hats', 'ZIP · WAV 24 bits',
           'Uso libre de royalties. Prohibida la reventa de los sonidos.', 1999, ?, ?, ?, 'published', ?)`,
  [
    id(),
    await asset('public', 'covers/drumkit-e2e.png', 'cover', 'image/png'),
    await asset('public', 'previews/drumkit-e2e.mp3', 'preview', 'audio/mpeg'),
    await asset('private', 'documents/drumkit-e2e.zip', 'document', 'application/zip'),
    new Date().toISOString(),
  ],
);
await exec('INSERT INTO users (id, email, password_hash, name, role, email_verified_at) VALUES (?, ?, ?, ?, ?, ?)', [
  id(), E2E.admin.email, await hashPassword(E2E.admin.password), 'Admin E2E', 'admin', new Date().toISOString(),
]);
db.close();

// Almacenamiento simulado: destino de las redirecciones firmadas de /media. Como S3, rechaza las URLs sin firma.
createServer((req, res) => {
  const url = new URL(req.url ?? '/', E2E.s3);
  if (!url.searchParams.has('X-Amz-Signature')) return void res.writeHead(403).end();
  const file = join(E2E.dir, url.pathname.endsWith('.mp3') ? 'preview.mp3' : 'cover.png');
  if (!existsSync(file)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': file.endsWith('.mp3') ? 'audio/mpeg' : 'image/png' }).end(readFileSync(file));
}).listen(E2E.s3Port, '127.0.0.1');

await import(new URL('server.js', dist).href);
