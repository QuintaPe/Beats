import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetKind } from '@beats/shared';
import { first } from '../src/db/client.js';
import { uuidv7 } from '../src/lib/crypto.js';
import { signDownloadToken } from '../src/modules/downloads/downloads.js';
import { client, createUser, hasFfmpeg, setupTestApp, type TestApp } from './helpers.js';

/** Productos digitales (Fase 9, ADR-0014): panel, catálogo, compra (también mezclada con beats), descarga y reembolso. */
const BASIC = '01938000-0000-7000-8000-000000000001';
const WEBHOOK = '/api/v1/payments/webhook/stripe';

let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>['client'];
beforeAll(async () => {
  t = await setupTestApp();
  admin = (await createUser(t, 'admin')).client;
});
afterAll(() => t.close());

async function upload(kind: AssetKind, body: Buffer, contentType: string, filename = 'archivo') {
  const ticket = await admin.post('/api/v1/admin/uploads', { kind, filename, contentType, size: body.length });
  expect(ticket.status).toBe(201);
  const [, scope, ...key] = new URL(ticket.body.uploadUrl).pathname.split('/');
  t.storage.clientPut(scope as 'public' | 'private', key.join('/'), body, contentType);
  expect((await admin.post(`/api/v1/admin/uploads/${ticket.body.assetId}/complete`)).status).toBe(200);
  return { assetId: ticket.body.assetId as string, scope, key: key.join('/') };
}

const kitInput = {
  type: 'drumkit',
  title: 'Trap Essentials Vol. 1',
  summary: '120 sonidos para trap.',
  contents: '- 808s\n- Kicks',
  deliveryFormat: 'ZIP · WAV 24 bits',
  requirements: 'Cualquier DAW.',
  terms: 'Uso libre de royalties en tus producciones. Prohibida la reventa de los sonidos.',
  priceCents: 1999,
};

/** Producto publicado con portada, demo y archivo subidos por el flujo real. */
async function publishedProduct(overrides: Partial<typeof kitInput> = {}) {
  const created = await admin.post('/api/v1/admin/products', { ...kitInput, ...overrides });
  expect(created.status).toBe(201);
  const id = created.body.product.id as string;
  const cover = await upload('cover', Buffer.alloc(300), 'image/png', 'portada.png');
  const file = await upload('document', Buffer.alloc(4000), 'application/zip', 'kit.zip');
  expect((await admin.put(`/api/v1/admin/products/${id}/assets/cover`, { assetId: cover.assetId })).status).toBe(200);
  expect((await admin.put(`/api/v1/admin/products/${id}/assets/file`, { assetId: file.assetId })).status).toBe(200);
  expect((await admin.post(`/api/v1/admin/products/${id}/publish`)).status).toBe(200);
  return { id, slug: created.body.product.slug as string, file };
}

async function publishedBeat() {
  const id = uuidv7();
  const asset = uuidv7();
  await t.db.execute({
    sql: "INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, status) VALUES (?, 'private', ?, 'audio', 'audio/mpeg', 1000, 'ready')",
    args: [asset, `beats/${id}/mp3`],
  });
  await t.db.execute({ sql: "INSERT INTO beats (id, slug, title, bpm, status, published_at) VALUES (?, ?, 'Beat mixto', 140, 'published', ?)", args: [id, `b-${id}`, new Date().toISOString()] });
  await t.db.execute({ sql: "INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, 'mp3')", args: [uuidv7(), id, asset] });
  await t.db.execute({ sql: 'INSERT INTO beat_licenses (id, beat_id, license_id, price_cents) VALUES (?, ?, ?, 2999)', args: [uuidv7(), id, BASIC] });
  return id;
}

let evt = 0;
async function webhook(type: string, object: object) {
  const { body, signature } = t.payments.sign({ id: `evt_prod_${++evt}`, object: 'event', type, data: { object } });
  const res = await request(t.app).post(WEBHOOK).set('Content-Type', 'application/json').set('Stripe-Signature', signature).send(body);
  await t.settle();
  return res;
}

async function pay(orderId: string) {
  const [sessionId, s] = [...t.payments.sessions.entries()].find(([, x]) => x.orderId === orderId)!;
  return webhook('checkout.session.completed', {
    id: sessionId,
    object: 'checkout.session',
    client_reference_id: orderId,
    metadata: { orderId },
    payment_intent: `pi_${orderId}`,
    payment_status: 'paid',
    amount_total: s.lines.reduce((n, l) => n + l.amountCents, 0),
    currency: 'eur',
  });
}

describe('productos: panel', () => {
  it('solo el administrador; borrador sin archivos no se publica y dice qué falta', async () => {
    expect((await client(t.app).post('/api/v1/admin/products', kitInput)).status).toBe(401);
    const customer = (await createUser(t, 'customer')).client;
    expect((await customer.get('/api/v1/admin/products')).status).toBe(403);

    const created = await admin.post('/api/v1/admin/products', { ...kitInput, priceCents: 0 });
    expect(created.body.product).toMatchObject({ status: 'draft', slug: 'trap-essentials-vol-1', cover: null, file: null });
    expect(created.body.publishProblems).toEqual(['Falta la portada', 'Falta el archivo que se entrega', 'El precio debe ser mayor que 0']);
    const res = await admin.post(`/api/v1/admin/products/${created.body.product.id}/publish`);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('NOT_PUBLISHABLE');
    // Un borrador no es público.
    expect((await client(t.app).get('/api/v1/products/trap-essentials-vol-1')).status).toBe(404);
  });

  it('valida el tipo de cada archivo y protege un producto publicado', async () => {
    const { id } = await publishedProduct({ title: 'Kit de prueba' });
    const png = await upload('cover', Buffer.alloc(200), 'image/png');
    const wrong = await admin.put(`/api/v1/admin/products/${id}/assets/file`, { assetId: png.assetId });
    expect(wrong.body.error.code).toBe('INVALID_ASSET');
    expect((await admin.delete(`/api/v1/admin/products/${id}/assets/file`)).body.error.code).toBe('BREAKS_PUBLISHED');
    expect((await admin.patch(`/api/v1/admin/products/${id}`, { priceCents: 0 })).body.error.code).toBe('BREAKS_PUBLISHED');
    // Editar solo el título no toca el resto (parsePatch).
    const renamed = await admin.patch(`/api/v1/admin/products/${id}`, { title: 'Kit renombrado' });
    expect(renamed.body.product).toMatchObject({ title: 'Kit renombrado', priceCents: 1999, terms: kitInput.terms, status: 'published' });
    // La demo es opcional: se pone y se quita aunque esté publicado, y es pública.
    const demo = await upload('preview', Buffer.alloc(500), 'audio/mpeg', 'demo.mp3');
    const withDemo = await admin.put(`/api/v1/admin/products/${id}/assets/demo`, { assetId: demo.assetId });
    expect(withDemo.body.product.demoUrl).toContain(demo.key);
    expect(demo.scope).toBe('public');
    expect((await admin.delete(`/api/v1/admin/products/${id}/assets/demo`)).body.product.demo).toBeNull();
    // Sustituir el archivo borra el anterior del almacenamiento.
    const before = (await admin.get(`/api/v1/admin/products/${id}`)).body.product.file.assetId;
    const v2 = await upload('document', Buffer.alloc(5000), 'application/zip', 'kit-v2.zip');
    await admin.put(`/api/v1/admin/products/${id}/assets/file`, { assetId: v2.assetId });
    const old = first<{ status: string }>(await t.db.execute({ sql: 'SELECT status FROM media_assets WHERE id = ?', args: [before] }));
    expect(old?.status).toBe('deleted');
  });
});

describe('productos: catálogo', () => {
  it('lista y ficha pública solo de publicados, con el archivo privado fuera de la respuesta', async () => {
    const { slug, file } = await publishedProduct({ title: 'Plantilla Vocal Pro', type: 'vocal_template' });
    const list = await client(t.app).get('/api/v1/products?type=vocal_template');
    expect(list.status).toBe(200);
    expect(list.body.items.map((p: { slug: string }) => p.slug)).toEqual([slug]);
    const detail = await client(t.app).get(`/api/v1/products/${slug}`);
    expect(detail.body.product).toMatchObject({ title: 'Plantilla Vocal Pro', priceCents: 1999, currency: 'eur', fileSizeBytes: 4000 });
    expect(JSON.stringify(detail.body)).not.toContain(file.key);
    // Imagen para compartir en redes: JPEG generado por la API (si la portada no se puede leer, sale sin ella).
    const share = new URL(detail.body.product.shareImageUrl);
    expect(share.pathname).toBe(`/api/v1/og/products/${slug}.jpg`);
    const png = await request(t.app).get(share.pathname + share.search).buffer(true);
    expect([png.status, png.headers['content-type']]).toEqual([200, hasFfmpeg ? 'image/jpeg' : 'image/png']);
    expect((await client(t.app).get('/api/v1/sitemap.xml')).status).toBe(404); // el sitemap vive fuera de /api/v1
    expect((await request(t.app).get('/sitemap.xml')).text).toContain(`/productos/${slug}</loc>`);
  });
});

describe('productos: compra', () => {
  it('carrito mixto (beat + producto) → un pago, licencias de ambos, correos con condiciones y descargas', async () => {
    const product = await publishedProduct({ title: 'Kit mixto' });
    const beatId = await publishedBeat();
    const c = await createUser(t, 'customer');
    const items = [{ beatId, licenseId: BASIC }, { kind: 'product', productId: product.id }];

    const quote = await c.client.post('/api/v1/checkout/quote', { items });
    expect(quote.body.quote).toMatchObject({ totalCents: 2999 + 1999, purchasable: true });
    expect(quote.body.quote.items[1]).toMatchObject({ kind: 'product', title: 'Kit mixto', licenseName: 'Drumkit', isExclusive: false });

    const session = await c.client.post('/api/v1/checkout/session', { items, idempotencyKey: uuidv7() });
    expect(session.status).toBe(201);
    const orderId = session.body.orderId as string;
    const lines = [...t.payments.sessions.values()].find((s) => s.orderId === orderId)!.lines;
    expect(lines[1]).toMatchObject({ name: 'Kit mixto', description: 'Drumkit · descarga digital', amountCents: 1999 });
    expect((await pay(orderId)).status).toBe(200);

    const order = (await admin.get(`/api/v1/admin/orders/${orderId}`)).body.order;
    expect(order.status).toBe('paid');
    expect(order.items.map((i: { kind: string; slug: string | null }) => [i.kind, i.slug])).toEqual([['beat', `b-${beatId}`], ['product', 'kit-mixto']]);
    expect(order.grants.map((g: { title: string }) => g.title)).toEqual(['Beat mixto', 'Kit mixto']);
    const p = first<{ sales_count: number }>(await t.db.execute({ sql: 'SELECT sales_count FROM products WHERE id = ?', args: [product.id] }));
    expect(p?.sales_count).toBe(1);

    // Correo de entrega: archivo del producto y sus condiciones; contrato PDF solo para el beat.
    const delivery = t.mail.sent.find((m) => m.to === c.email && m.subject.startsWith('Tus descargas están listas'))!;
    expect(delivery.text).toContain('Archivo del producto (ZIP)');
    expect(delivery.text).toContain('Prohibida la reventa');
    expect(delivery.text.match(/Contrato de licencia/g)).toHaveLength(1);

    // «Mis compras»: los dos, con el archivo del producto y sus condiciones.
    const purchases = (await c.client.get('/api/v1/account/licenses')).body.items as {
      id: string; kind: string; title: string; terms: string | null; files: { fileType: string; sizeBytes: number }[];
    }[];
    const kit = purchases.find((g) => g.kind === 'product')!;
    expect(kit).toMatchObject({ title: 'Kit mixto', terms: kitInput.terms, files: [{ fileType: 'file', sizeBytes: 4000 }] });
    expect(purchases.find((g) => g.kind === 'beat')!.terms).toBeNull();

    // Descarga desde la cuenta y por enlace firmado; un producto no tiene contrato PDF.
    const dl = await c.client.get(`/api/v1/downloads/${kit.id}/file`);
    expect(dl.status).toBe(302);
    expect(dl.headers.location).toContain(product.file.key);
    expect(dl.headers.location).toContain('kit-mixto.zip');
    expect((await c.client.get(`/api/v1/downloads/${kit.id}/pdf`)).status).toBe(404);
    const token = signDownloadToken(t.ctx.config.secret, kit.id, 'file', new Date(Date.now() + 60_000));
    expect((await request(t.app).get(`/api/v1/downloads/link/${token}`)).status).toBe(302);
    const logged = first<{ n: number }>(
      await t.db.execute({ sql: 'SELECT COUNT(*) AS n FROM downloads WHERE license_grant_id = ? AND asset_id IS NOT NULL', args: [kit.id] }),
    );
    expect(logged?.n).toBe(2);

    // Ya comprado: no se puede volver a comprar.
    const again = await c.client.post('/api/v1/checkout/quote', { items: [{ kind: 'product', productId: product.id }] });
    expect(again.body.quote.items[0].problem).toBe('ALREADY_OWNED');

    // Con pedidos no se borra; archivado deja de venderse pero el comprador lo sigue descargando.
    expect((await admin.delete(`/api/v1/admin/products/${product.id}`)).body.error.code).toBe('PRODUCT_HAS_ORDERS');
    await admin.post(`/api/v1/admin/products/${product.id}/archive`);
    expect((await client(t.app).post('/api/v1/checkout/quote', { items: [{ kind: 'product', productId: product.id }] })).body.quote.items[0].problem).toBe('NOT_PUBLISHED');
    expect((await c.client.get(`/api/v1/downloads/${kit.id}/file`)).status).toBe(302);

    // Reembolso: se anulan las dos licencias y la descarga queda bloqueada.
    await webhook('charge.refunded', { id: 'ch_prod', object: 'charge', payment_intent: `pi_${orderId}`, refunded: true });
    expect((await c.client.get(`/api/v1/downloads/${kit.id}/file`)).status).toBe(403);
    const refunded = (await c.client.get('/api/v1/account/licenses')).body.items as { status: string; files: unknown[] }[];
    expect(refunded.every((g) => g.status === 'revoked' && g.files.length === 0)).toBe(true);
  });

  it('pagar dos veces el mismo producto (dos checkouts) → el segundo pago se reembolsa', async () => {
    const product = await publishedProduct({ title: 'Kit duplicado' });
    const c = await createUser(t, 'customer');
    const items = [{ kind: 'product', productId: product.id }];
    const a = await c.client.post('/api/v1/checkout/session', { items, idempotencyKey: uuidv7() });
    // Abrir otro checkout cancela el primero, pero su sesión de Stripe podría pagarse igualmente.
    const b = await c.client.post('/api/v1/checkout/session', { items, idempotencyKey: uuidv7() });
    await pay(b.body.orderId);
    await pay(a.body.orderId);
    const status = async (id: string) => first<{ status: string }>(await t.db.execute({ sql: 'SELECT status FROM orders WHERE id = ?', args: [id] }))!.status;
    expect(await status(b.body.orderId)).toBe('paid');
    expect(await status(a.body.orderId)).toBe('needs_review');
    expect(t.payments.refunds.some((r) => r.paymentId === `pi_${a.body.orderId}`)).toBe(true);
  });

  it('acepta carritos guardados antes de los productos (sin «kind») y rechaza duplicados', async () => {
    const beatId = await publishedBeat();
    const product = await publishedProduct({ title: 'Kit carrito' });
    const old = await client(t.app).post('/api/v1/checkout/quote', { items: [{ beatId, licenseId: BASIC }] });
    expect(old.body.quote.items[0]).toMatchObject({ kind: 'beat', priceCents: 2999 });
    const dup = await client(t.app).post('/api/v1/checkout/quote', {
      items: [{ kind: 'product', productId: product.id }, { kind: 'product', productId: product.id }],
    });
    expect(dup.status).toBe(400);
    expect(dup.body.error.message).toBe('Cada producto solo puede añadirse una vez');
  });
});
