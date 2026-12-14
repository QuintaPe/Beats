import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetKind } from '@beats/shared';
import { createUser, hasFfmpeg, imageSize, setupTestApp, synthAudio, type TestApp } from './helpers.js';

let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>['client'];
const TRAP = '01938000-0000-7000-8000-000000000101';
const LIC = {
  basic: '01938000-0000-7000-8000-000000000001',
  premium: '01938000-0000-7000-8000-000000000002',
  unlimited: '01938000-0000-7000-8000-000000000003',
  exclusive: '01938000-0000-7000-8000-000000000004',
};

beforeAll(async () => {
  t = await setupTestApp();
  admin = (await createUser(t, 'admin')).client;
});
afterAll(() => t.close());

/** Flujo real de subida: ticket → PUT directo al bucket (simulado) → confirmación. */
async function upload(kind: AssetKind, body: Buffer, contentType: string, filename = 'file') {
  const ticket = await admin.post('/api/v1/admin/uploads', { kind, filename, contentType, size: body.length });
  expect(ticket.status).toBe(201);
  const url = new URL(ticket.body.uploadUrl);
  const [, scope, ...key] = url.pathname.split('/');
  t.storage.clientPut(scope as 'public' | 'private', key.join('/'), body, contentType);
  const done = await admin.post(`/api/v1/admin/uploads/${ticket.body.assetId}/complete`);
  expect(done.status).toBe(200);
  return ticket.body.assetId as string;
}

async function createBeat(title: string, extra: object = {}) {
  const res = await admin.post('/api/v1/admin/beats', { title, bpm: 140, genreId: TRAP, keyRoot: 'A', keyMode: 'minor', ...extra });
  expect(res.status).toBe(201);
  return res.body.beat;
}

describe('subidas', () => {
  it('rechaza tipos y tamaños no permitidos antes de emitir la URL', async () => {
    const bad = await admin.post('/api/v1/admin/uploads', { kind: 'cover', filename: 'x.exe', contentType: 'application/x-msdownload', size: 10 });
    expect(bad.status).toBe(400);
    const big = await admin.post('/api/v1/admin/uploads', { kind: 'cover', filename: 'x.png', contentType: 'image/png', size: 50 * 1024 * 1024 });
    expect(big.status).toBe(400);
  });

  it('las portadas van al bucket público y el audio al privado', async () => {
    const cover = await admin.post('/api/v1/admin/uploads', { kind: 'cover', filename: 'c.png', contentType: 'image/png', size: 10 });
    const wav = await admin.post('/api/v1/admin/uploads', { kind: 'audio', filename: 'a.wav', contentType: 'audio/wav', size: 10 });
    expect(cover.body.uploadUrl).toContain('/public/cover/');
    expect(wav.body.uploadUrl).toContain('/private/audio/');
  });

  it('no marca como listo un archivo no subido o con tamaño distinto al declarado', async () => {
    const ticket = await admin.post('/api/v1/admin/uploads', { kind: 'cover', filename: 'c.png', contentType: 'image/png', size: 100 });
    expect((await admin.post(`/api/v1/admin/uploads/${ticket.body.assetId}/complete`)).body.error.code).toBe('UPLOAD_MISSING');
    const [, scope, ...key] = new URL(ticket.body.uploadUrl).pathname.split('/');
    t.storage.clientPut(scope as 'public', key.join('/'), Buffer.alloc(5000), 'image/png');
    const res = await admin.post(`/api/v1/admin/uploads/${ticket.body.assetId}/complete`);
    expect(res.body.error.code).toBe('UPLOAD_INVALID');
    expect(t.storage.objects.has(`public:${key.join('/')}`)).toBe(false);
  });
});

describe('gestión de beats', () => {
  it('crea un beat con slug único y las licencias activas por defecto', async () => {
    const a = await createBeat('Noche Fría');
    const b = await createBeat('Noche Fría');
    expect(a.slug).toBe('noche-fria');
    expect(b.slug).toBe('noche-fria-2');
    expect(a.status).toBe('draft');
    expect(a.licenses).toHaveLength(4);
    expect(a.licenses.find((l: { licenseId: string }) => l.licenseId === LIC.exclusive).priceCents).toBe(49900);
  });

  it('valida tonalidad incompleta, BPM fuera de rango y referencias inexistentes', async () => {
    expect((await admin.post('/api/v1/admin/beats', { title: 'X', bpm: 140, keyRoot: 'A' })).status).toBe(400);
    expect((await admin.post('/api/v1/admin/beats', { title: 'X', bpm: 999 })).status).toBe(400);
    const badGenre = await admin.post('/api/v1/admin/beats', { title: 'X', bpm: 100, genreId: '01938000-0000-7000-8000-0000000009ff' });
    expect(badGenre.body.error.code).toBe('INVALID_GENRE');
  });

  it('no permite publicar sin portada, preview ni archivos que exigen las licencias', async () => {
    const beat = await createBeat('Incompleto');
    const res = await admin.post(`/api/v1/admin/beats/${beat.id}/publish`);
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual(
      expect.arrayContaining(['Falta la portada', 'Falta generar la preview', expect.stringContaining('Basic License')]),
    );
  });

  it('pide subir audio y configurar el voice tag antes de generar la preview', async () => {
    const beat = await createBeat('Sin audio');
    expect((await admin.post(`/api/v1/admin/beats/${beat.id}/preview`)).body.error.code).toBe('NO_SOURCE_AUDIO');
  });

  it('etiquetas: crear es idempotente y se asignan al beat', async () => {
    const t1 = await admin.post('/api/v1/admin/tags', { name: 'Oscuro' });
    const t2 = await admin.post('/api/v1/admin/tags', { name: 'Oscuro' });
    expect(t1.body.tag.id).toBe(t2.body.tag.id);
    const beat = await createBeat('Con etiquetas', { tagIds: [t1.body.tag.id] });
    expect(beat.tagIds).toEqual([t1.body.tag.id]);
  });
});

describe.skipIf(!hasFfmpeg)('flujo completo: subir, generar preview, publicar y vender en el catálogo', () => {
  let beatId: string;
  let slug: string;

  it('configura voice tag, archivos y portada', async () => {
    const tag = await upload('voice_tag', await synthAudio('mp3', 1.5, 880), 'audio/mpeg', 'tag.mp3');
    expect((await admin.put('/api/v1/admin/settings/voice-tag', { assetId: tag })).status).toBe(204);

    const tagRes = await admin.post('/api/v1/admin/tags', { name: 'Melódico' });
    const beat = await createBeat('Luz de Neón', { tagIds: [tagRes.body.tag.id], isFeatured: true, description: 'Trap melódico' });
    beatId = beat.id;
    slug = beat.slug;

    const cover = await upload('cover', Buffer.from('fake-png-bytes'), 'image/png', 'cover.png');
    const wav = await upload('audio', await synthAudio('wav', 45), 'audio/wav', 'master.wav');
    const mp3 = await upload('audio', await synthAudio('mp3', 45), 'audio/mpeg', 'master.mp3');
    const stems = await upload('stems', Buffer.from('PK-fake-zip'), 'application/zip', 'stems.zip');

    expect((await admin.put(`/api/v1/admin/beats/${beatId}/cover`, { assetId: cover })).status).toBe(200);
    // Un WAV no puede asignarse como MP3
    expect((await admin.put(`/api/v1/admin/beats/${beatId}/files/mp3`, { assetId: wav })).body.error.code).toBe('INVALID_ASSET');
    await admin.put(`/api/v1/admin/beats/${beatId}/files/wav`, { assetId: wav });
    await admin.put(`/api/v1/admin/beats/${beatId}/files/mp3`, { assetId: mp3 });
    const res = await admin.put(`/api/v1/admin/beats/${beatId}/files/stems`, { assetId: stems });
    expect(res.body.beat.files.map((f: { fileType: string }) => f.fileType)).toEqual(['mp3', 'stems', 'wav']);
  });

  it('genera la preview protegida en segundo plano', async () => {
    const res = await admin.post(`/api/v1/admin/beats/${beatId}/preview`, { durationSeconds: 30, tagIntervalSeconds: 15 });
    expect(res.status).toBe(202);
    expect(res.body.beat.previewStatus).toBe('processing');
    expect((await admin.post(`/api/v1/admin/beats/${beatId}/preview`)).body.error.code).toBe('PREVIEW_IN_PROGRESS');
    await t.settle();

    const { body } = await admin.get(`/api/v1/admin/beats/${beatId}`);
    expect(body.beat.previewStatus).toBe('ready');
    expect(body.beat.durationSeconds).toBe(45);
    expect(body.beat.previewUrl).toMatch(/^http:\/\/cdn\.test\/preview\//);
    expect(body.publishProblems).toEqual([]);
    const previewKey = body.beat.previewUrl.replace('http://cdn.test/', '');
    expect(t.storage.objects.get(`public:${previewKey}`)?.contentType).toBe('audio/mpeg');
  });

  it('publica y aparece en el catálogo con precios y disponibilidad', async () => {
    expect((await admin.post(`/api/v1/admin/beats/${beatId}/publish`)).body.beat.status).toBe('published');

    const list = await request(t.app).get('/api/v1/catalog/beats');
    expect(list.status).toBe(200);
    const item = list.body.items.find((b: { id: string }) => b.id === beatId);
    expect(item).toMatchObject({ slug, priceFromCents: 2999, availability: 'available', isFeatured: true });
    expect(item.tags).toEqual([{ name: 'Melódico', slug: 'melodico' }]);
    expect(item.coverUrl).toMatch(/^http:\/\/cdn\.test\/cover\//);
    // La lista lleva la forma de onda reducida (máximos por tramo) de la preview real.
    expect(item.wavePeaks).toHaveLength(48);
    expect(Math.max(...item.wavePeaks)).toBeLessThanOrEqual(1);
    // Nunca se exponen las claves del bucket privado
    expect(JSON.stringify(list.body)).not.toContain('audio/');

    const detail = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    expect(detail.body.beat.licenses).toHaveLength(4);
    expect(detail.body.beat.licenses.every((l: { purchasable: boolean }) => l.purchasable)).toBe(true);
    expect(detail.body.beat.waveform.length).toBeGreaterThan(50);
    expect(detail.body.beat.currency).toBe('eur');

    expect((await request(t.app).get('/api/v1/catalog/beats/featured')).body.items[0].id).toBe(beatId);
    expect((await request(t.app).get('/api/v1/catalog/genres')).body.items).toEqual([
      expect.objectContaining({ slug: 'trap', beatCount: 1 }),
    ]);
    expect((await request(t.app).get('/api/v1/catalog/keys')).body.items).toEqual([{ keyRoot: 'A', keyMode: 'minor' }]);
  });

  it('genera la imagen para compartir en redes (Open Graph) del beat publicado', async () => {
    const detail = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    const shareUrl: string = detail.body.beat.shareImageUrl;
    expect(shareUrl).toMatch(new RegExp(`/api/v1/og/beats/${slug}\\.jpg\\?v=[0-9a-f]{10}$`));

    const path = new URL(shareUrl).pathname + new URL(shareUrl).search;
    const res = await request(t.app).get(path).buffer(true);
    expect(res.status).toBe(200);
    // JPEG (WhatsApp descarta vistas previas de más de ~300 KB) de 1200×630; sin ffmpeg, PNG.
    expect(res.headers['content-type']).toBe(hasFfmpeg ? 'image/jpeg' : 'image/png');
    expect(res.headers['cache-control']).toContain('max-age=86400');
    const img = res.body as Buffer;
    expect(imageSize(img)).toEqual([1200, 630]);
    if (hasFfmpeg) expect(img.length).toBeLessThan(300 * 1024);
    // Las URL antiguas en .png siguen respondiendo.
    expect((await request(t.app).get(path.replace('.jpg?', '.png?'))).status).toBe(200);

    // Al editar el beat cambia la versión de la URL (los rastreadores piden la nueva).
    await admin.patch(`/api/v1/admin/beats/${beatId}`).send({ description: 'Nueva descripción' });
    const again = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    expect(again.body.beat.shareImageUrl).not.toBe(shareUrl);

    expect((await request(t.app).get('/api/v1/og/beats/no-existe.jpg')).status).toBe(404);
    expect((await request(t.app).get('/api/v1/og/beats/..%2Fetc.png')).status).toBe(404);
  });

  it('genera la imagen general de la web con las portadas de los últimos beats', async () => {
    const shareUrl: string = (await request(t.app).get('/api/v1/site/settings')).body.shareImageUrl;
    expect(shareUrl).toMatch(/\/api\/v1\/og\/site\.jpg\?v=[0-9a-f]{10}$/);
    const res = await request(t.app).get(new URL(shareUrl).pathname + new URL(shareUrl).search).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(imageSize(res.body as Buffer)).toEqual([1200, 630]);
    expect((res.body as Buffer).length).toBeLessThan(300 * 1024);
    expect((await request(t.app).get('/api/v1/og/site.gif')).status).toBe(404);

    // Al editar uno de los últimos beats cambia la versión de la URL.
    await admin.patch(`/api/v1/admin/beats/${beatId}`).send({ description: 'Otra descripción' });
    expect((await request(t.app).get('/api/v1/site/settings')).body.shareImageUrl).not.toBe(shareUrl);
  });

  it('filtra y ordena el catálogo', async () => {
    const q = (qs: string) => request(t.app).get(`/api/v1/catalog/beats?${qs}`).then((r) => r.body);
    expect((await q('q=neón')).total).toBe(1);
    expect((await q('q=melód')).total).toBe(1); // por etiqueta
    expect((await q('q=%25')).total).toBe(0); // comodín escapado
    expect((await q('genre=trap&bpmMin=130&bpmMax=150&keyRoot=A&keyMode=minor')).total).toBe(1);
    expect((await q('bpmMin=150')).total).toBe(0);
    expect((await q('genre=drill')).total).toBe(0);
    expect((await q('sort=popular&pageSize=1')).items).toHaveLength(1);
    expect((await request(t.app).get('/api/v1/catalog/beats?bpmMin=150&bpmMax=100')).status).toBe(400);
    expect((await request(t.app).get('/api/v1/catalog/beats?sort=DROP')).status).toBe(400);
  });

  it('el sitemap incluye las páginas públicas y los beats publicados', async () => {
    const res = await request(t.app).get('/sitemap.xml');
    expect(res.headers['content-type']).toContain('application/xml');
    expect(res.text).toContain(`<loc>http://localhost:5173/beats/${slug}</loc>`);
    expect(res.text).toContain('<loc>http://localhost:5173/contacto</loc>');
    expect(res.text).toContain('<loc>http://localhost:5173/servicios-online</loc>');
    expect(res.text).toContain('<loc>http://localhost:5173/estudio</loc>');
  });

  it('los borradores no son visibles públicamente', async () => {
    const draft = await createBeat('Borrador secreto');
    expect((await request(t.app).get(`/api/v1/catalog/beats/${draft.slug}`)).status).toBe(404);
    expect((await request(t.app).get(`/api/v1/og/beats/${draft.slug}.png`)).status).toBe(404);
  });

  it('cuenta reproducciones', async () => {
    const res = await request(t.app).post(`/api/v1/catalog/beats/${beatId}/play`).set('X-Requested-With', 'fetch');
    expect(res.status).toBe(204);
    expect((await admin.get(`/api/v1/admin/beats/${beatId}`)).body.beat.playCount).toBe(1);
    expect((await admin.get('/api/v1/admin/stats')).body.last30Days.topBeats[0]).toMatchObject({ id: beatId, plays: 1 });
  });

  it('impide cambios que dejarían inválido un beat publicado', async () => {
    const removeWav = await admin.delete(`/api/v1/admin/beats/${beatId}/files/wav`);
    expect(removeWav.status).toBe(409);
    expect(removeWav.body.error.code).toBe('BREAKS_PUBLISHED');
    const noLicenses = await admin.put(`/api/v1/admin/beats/${beatId}/licenses`, { licenses: [] });
    expect(noLicenses.body.error.code).toBe('BREAKS_PUBLISHED');
  });

  it('el precio por beat sobrescribe el de la licencia y se refleja en el catálogo', async () => {
    const res = await admin.put(`/api/v1/admin/beats/${beatId}/licenses`, {
      licenses: [
        { licenseId: LIC.basic, priceCents: 1999 },
        { licenseId: LIC.exclusive, priceCents: 79900 },
        { licenseId: LIC.premium, priceCents: 3999, isEnabled: false },
      ],
    });
    expect(res.status).toBe(200);
    const detail = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    expect(detail.body.beat.priceFromCents).toBe(1999);
    expect(detail.body.beat.licenses.map((l: { slug: string }) => l.slug)).toEqual(['basic', 'exclusive']);
  });

  it('una licencia desactivada desaparece de las ofertas', async () => {
    await admin.patch(`/api/v1/admin/licenses/${LIC.basic}`, { isActive: false });
    const detail = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    expect(detail.body.beat.licenses.map((l: { slug: string }) => l.slug)).toEqual(['exclusive']);
    expect((await request(t.app).get('/api/v1/licenses')).body.items.map((l: { slug: string }) => l.slug)).not.toContain('basic');
    await admin.patch(`/api/v1/admin/licenses/${LIC.basic}`, { isActive: true });
  });

  it('un beat vendido en exclusiva se muestra pero no se puede comprar', async () => {
    await t.db.execute({ sql: "UPDATE beats SET availability = 'sold_exclusive' WHERE id = ?", args: [beatId] });
    const detail = await request(t.app).get(`/api/v1/catalog/beats/${slug}`);
    expect(detail.body.beat.availability).toBe('sold_exclusive');
    expect(detail.body.beat.priceFromCents).toBeNull();
    expect(detail.body.beat.licenses.every((l: { purchasable: boolean }) => !l.purchasable)).toBe(true);
    expect((await request(t.app).get('/api/v1/catalog/beats?availableOnly=true')).body.total).toBe(0);
    await t.db.execute({ sql: "UPDATE beats SET availability = 'available' WHERE id = ?", args: [beatId] });
  });

  it('archivar lo retira del catálogo; eliminar borra también sus archivos', async () => {
    await admin.post(`/api/v1/admin/beats/${beatId}/archive`);
    expect((await request(t.app).get(`/api/v1/catalog/beats/${slug}`)).status).toBe(404);
    const before = t.storage.objects.size;
    expect((await admin.delete(`/api/v1/admin/beats/${beatId}`)).status).toBe(204);
    expect(t.storage.objects.size).toBe(before - 5); // portada, preview, wav, mp3, stems
  });
});

describe('licencias', () => {
  it('CRUD con validación y protección de licencias en uso', async () => {
    const created = await admin.post('/api/v1/admin/licenses', {
      name: 'Lease Trial',
      terms: 'Condiciones de prueba suficientemente largas para validar.',
      defaultPriceCents: 999,
      fileTypes: ['mp3', 'mp3'],
    });
    expect(created.status).toBe(201);
    expect(created.body.license).toMatchObject({ slug: 'lease-trial', fileTypes: ['mp3'], isExclusive: false });
    const id = created.body.license.id;

    expect((await admin.post('/api/v1/admin/licenses', { name: 'X', terms: 'corto', defaultPriceCents: 1.5, fileTypes: [] })).status).toBe(400);

    const beat = await createBeat('Usa la licencia');
    expect(beat.licenses.some((l: { licenseId: string }) => l.licenseId === id)).toBe(true);
    expect((await admin.delete(`/api/v1/admin/licenses/${id}`)).body.error.code).toBe('LICENSE_IN_USE');
    await admin.delete(`/api/v1/admin/beats/${beat.id}`);
    expect((await admin.delete(`/api/v1/admin/licenses/${id}`)).status).toBe(204);
  });
});
