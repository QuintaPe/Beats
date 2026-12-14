/**
 * Entorno para las capturas del manual (lo arranca generar.sh): API local compilada con una BD desechable, 5 beats
 * y 2 productos de ejemplo (material de demo.sh), servicios de la migración 0004 y un almacenamiento S3 simulado.
 * Puertos propios (4020 API, 4022 S3, 4183 web) para no chocar con el desarrollo ni con las E2E.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { apiEnv } from '../../../e2e/support/env.ts';

const DEMO = new URL('../.cache/demo/', import.meta.url).pathname;
const DIR = join(tmpdir(), 'beats-manual');
const M = { api: 4020, s3: 4022, web: 4183 };

const dist = new URL('../../../apps/api/dist/', import.meta.url);
const { runMigrations } = await import(new URL('db/migrator.js', dist).href);
const { hashPassword } = await import(new URL('lib/password.js', dist).href);
const { createAudioProcessor } = await import(new URL('services/audio.js', dist).href);

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
Object.assign(process.env, apiEnv(), {
  PORT: String(M.api),
  APP_URL: `http://localhost:${M.web}`,
  API_URL: `http://localhost:${M.web}`,
  TURSO_DATABASE_URL: `file:${join(DIR, 'db.db')}`,
  S3_ENDPOINT: `http://localhost:${M.s3}`,
  PUBLIC_ASSETS_URL: `http://localhost:${M.api}/media`,
  MAIL_FROM: 'MPR Beats <no-reply@ejemplo.com>',
  ADMIN_NOTIFICATION_EMAIL: 'avisos@ejemplo.com',
});

const db = createClient({ url: process.env.TURSO_DATABASE_URL! });
await runMigrations(db);
const exec = (sql: string, args: (string | number | null)[] = []) => db.execute({ sql, args });
const id = () => randomUUID();
const audio = createAudioProcessor('ffmpeg');

const asset = async (bucket: string, key: string, kind: string, mime: string, name: string | null = null, size = 4200000) => {
  const a = id();
  await exec(`INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, original_filename, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'ready')`, [a, bucket, key, kind, mime, size, name]);
  return a;
};
const set = (key: string, value: unknown) => exec('INSERT INTO site_settings (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);

await set('producerName', 'MPR Beats');
await set('aboutTitle', 'Sobre nosotros');
await set('aboutBody', 'Aquí va la presentación del estudio: trayectoria, estilo y artistas con los que ha trabajado. Este texto se edita desde Panel → Ajustes.');
await set('instagramUrl', 'https://instagram.com/');
await set('youtubeUrl', 'https://youtube.com/');
await set('voiceTagAssetId', await asset('private', 'voice_tag/tag.wav', 'voice_tag', 'audio/wav', 'voice-tag.wav', 72000));

const tags: Record<string, string> = {};
for (const t of ['Oscuro', 'Melódico', 'Verano', 'Chill', 'Percusivo']) {
  tags[t] = id();
  await exec('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)', [tags[t]!, t, t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]);
}
const genre = async (slug: string) => String((await exec('SELECT id FROM genres WHERE slug = ?', [slug])).rows[0]!.id);
const licenses = (await exec('SELECT id, default_price_cents FROM licenses')).rows;

const BEATS: [string, string, string, number, string, string, number, string[]][] = [
  ['neon-drift', 'Neon Drift', 'trap', 140, 'F#', 'minor', 1, ['Oscuro', 'Percusivo']],
  ['golden-hour', 'Golden Hour', 'rnb', 90, 'A#', 'major', 1, ['Melódico', 'Chill']],
  ['lluvia-lenta', 'Lluvia Lenta', 'lo-fi', 82, 'A', 'minor', 0, ['Chill', 'Melódico']],
  ['calor', 'Calor', 'reggaeton', 95, 'G', 'minor', 0, ['Verano', 'Percusivo']],
  ['ritual', 'Ritual', 'afrobeat', 108, 'C', 'minor', 0, ['Verano', 'Melódico']],
];
for (const [i, [slug, title, g, bpm, root, mode, featured, tg]] of BEATS.entries()) {
  const b = id();
  const { peaks, durationSeconds } = await audio.analyze(join(DEMO, slug, 'master.mp3'));
  await exec(
    `INSERT INTO beats (id, slug, title, description, genre_id, bpm, key_root, key_mode, duration_seconds, cover_asset_id, preview_asset_id,
                        preview_status, waveform, status, is_featured, published_at, play_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, 'published', ?, ?, ?)`,
    [b, slug, title, `${title}: instrumental de ejemplo a ${bpm} BPM.`, await genre(g), bpm, root, mode, durationSeconds,
      await asset('public', `cover/${slug}.jpg`, 'cover', 'image/jpeg', `${slug}.jpg`), await asset('public', `preview/${slug}.mp3`, 'preview', 'audio/mpeg', 'preview.mp3'),
      JSON.stringify(peaks), featured, new Date(Date.now() - i * 3 * 86_400_000).toISOString(), 40 + (5 - i) * 23],
  );
  for (const t of tg) await exec('INSERT INTO beat_tags (beat_id, tag_id) VALUES (?, ?)', [b, tags[t]!]);
  for (const [t, mime, kind] of [['mp3', 'audio/mpeg', 'audio'], ['wav', 'audio/wav', 'audio'], ['stems', 'application/zip', 'stems']] as const) {
    await exec('INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, ?)', [id(), b, await asset('private', `beats/${b}/${t}`, kind, mime, `${slug}.${t === 'stems' ? 'zip' : t}`), t]);
  }
  for (const l of licenses) await exec('INSERT INTO beat_licenses (id, beat_id, license_id, price_cents) VALUES (?, ?, ?, ?)', [id(), b, String(l.id), Number(l.default_price_cents)]);
  for (let d = 0; d < 30; d++) {
    const day = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    await exec('INSERT INTO beat_play_stats (beat_id, day, plays) VALUES (?, ?, ?)', [b, day, Math.round(2 + Math.abs(Math.sin(d / 3 + i)) * (12 - i * 2))]);
  }
}
const PRODUCTS: [string, string, string, string, string, number, number][] = [
  ['drumkit-mpr-vol-1', 'drumkit', 'Drumkit MPR Vol. 1', 'Kicks, snares, hi-hats y loops para trap y drill.',
    '- 25 kicks\n- 20 snares y claps\n- 30 hi-hats y percusiones\n- 10 loops de batería', 2499, 1],
  ['plantilla-vocal-rnb', 'vocal_template', 'Plantilla vocal R&B', 'Cadena de voz lista para FL Studio: limpieza, compresión y efectos.',
    '- Proyecto de FL Studio con la cadena completa\n- Ajustes para voz principal, dobles y coros\n- Guía en PDF', 1999, 0],
];
for (const [i, [slug, type, title, summary, contents, price, featured]] of PRODUCTS.entries()) {
  await exec(
    `INSERT INTO products (id, type, slug, title, summary, description, contents, delivery_format, requirements, terms, price_cents,
                           cover_asset_id, demo_asset_id, file_asset_id, status, is_featured, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`,
    [id(), type, slug, title, summary, `${summary} Producto de ejemplo para el manual.`, contents, 'ZIP · WAV 24 bits',
      type === 'vocal_template' ? 'FL Studio 21 o superior con sus plugins nativos.' : '',
      'Uso libre de royalties en tus producciones. Prohibida la reventa o redistribución de los archivos.', price,
      await asset('public', `cover/${slug}.jpg`, 'cover', 'image/jpeg', `${slug}.jpg`),
      await asset('public', `preview/${slug}.mp3`, 'preview', 'audio/mpeg', 'demo.mp3'),
      await asset('private', `documents/${slug}.zip`, 'document', 'application/zip', `${slug}.zip`, 185_000_000),
      featured, new Date(Date.now() - i * 86_400_000).toISOString()],
  );
}
await exec('INSERT INTO users (id, email, password_hash, name, role, email_verified_at) VALUES (?, ?, ?, ?, ?, ?)', [
  id(), 'admin@ejemplo.com', await hashPassword('Manual-2026-admin!'), 'Administrador', 'admin', new Date().toISOString(),
]);
const service = async (slug: string) => (await exec('SELECT id, title FROM services WHERE slug = ?', [slug])).rows[0];
const msgs: [string, string, string, string, number, string | null, string | null][] = [
  ['Laura M.', 'laura@ejemplo.com', 'Grabar tres temas en el estudio', '¡Hola! Quiero grabar tres canciones en el estudio. ¿Qué fechas tenéis libres este mes?', 1, 'emergente', '@laura.music'],
  ['Dani R.', 'dani@ejemplo.com', 'Mezcla de un single', 'Tengo las pistas grabadas en casa y necesito la mezcla y el master. ¿Cómo os las envío?', 3, 'mezcla-y-master-online', null],
  ['Sara P.', 'sara@ejemplo.com', 'Duda sobre la licencia', '¿La licencia Premium permite subir el tema a Spotify?', 26, null, null],
];
for (const [n, e, s, m, h, slug, reply] of msgs) {
  const sv = slug ? await service(slug) : undefined;
  await exec('INSERT INTO contact_messages (id, name, email, subject, message, service_id, service_title, reply_contact, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id(), n, e, s, m, sv ? String(sv.id) : null, sv ? String(sv.title) : null, reply, new Date(Date.now() - h * 3_600_000).toISOString()]);
}
db.close();
writeFileSync(join(DIR, 'ready'), '1');

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.searchParams.has('X-Amz-Signature')) return void res.writeHead(403).end();
  const slug = url.pathname.split('/').pop()!.replace(/\.\w+$/, '');
  const isAudio = url.pathname.endsWith('.mp3');
  try {
    const body = readFileSync(join(DEMO, slug, isAudio ? 'master.mp3' : 'cover.jpg')); // por clave: <tipo>/<slug>.<ext>
    res.writeHead(200, { 'content-type': isAudio ? 'audio/mpeg' : 'image/jpeg', 'content-length': body.length }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(M.s3, '127.0.0.1');

await import(new URL('server.js', dist).href);
