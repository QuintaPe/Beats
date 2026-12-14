import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { first, rows } from '../src/db/client.js';
import { uuidv7 } from '../src/lib/crypto.js';
import { expireStaleOrders } from '../src/modules/checkout/checkout.repository.js';
import { signDownloadToken } from '../src/modules/downloads/downloads.js';
import { createUser, setupTestApp, type TestApp } from './helpers.js';

const LIC = {
  basic: '01938000-0000-7000-8000-000000000001',
  premium: '01938000-0000-7000-8000-000000000002',
  unlimited: '01938000-0000-7000-8000-000000000003',
  exclusive: '01938000-0000-7000-8000-000000000004',
};
const PRICE = { basic: 2999, premium: 4999, unlimited: 9999, exclusive: 49900 };
const WEBHOOK = '/api/v1/payments/webhook/stripe';

let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  t = await setupTestApp();
  admin = await createUser(t, 'admin');
});
afterAll(() => t.close());

/** Beat publicado con sus tres archivos (en el bucket privado) y las cuatro licencias por defecto. */
async function publishedBeat(title = `Beat ${uuidv7().slice(-6)}`) {
  const id = uuidv7();
  const files: Record<string, string> = {};
  for (const [type, mime] of [['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['stems', 'application/zip']] as const) {
    const asset = uuidv7();
    await t.db.execute({
      sql: `INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, status)
            VALUES (?, 'private', ?, ?, ?, 1000, 'ready')`,
      args: [asset, `beats/${id}/${type}`, type === 'stems' ? 'stems' : 'audio', mime],
    });
    files[type] = asset;
  }
  await t.db.execute({
    sql: `INSERT INTO beats (id, slug, title, bpm, status, published_at) VALUES (?, ?, ?, 140, 'published', ?)`,
    args: [id, `slug-${id}`, title, new Date().toISOString()],
  });
  for (const [type, asset] of Object.entries(files)) {
    await t.db.execute({ sql: 'INSERT INTO beat_files (id, beat_id, asset_id, file_type) VALUES (?, ?, ?, ?)', args: [uuidv7(), id, asset, type] });
  }
  for (const [k, lic] of Object.entries(LIC)) {
    await t.db.execute({
      sql: 'INSERT INTO beat_licenses (id, beat_id, license_id, price_cents) VALUES (?, ?, ?, ?)',
      args: [uuidv7(), id, lic, PRICE[k as keyof typeof PRICE]],
    });
  }
  return id;
}

const beatOf = async (id: string) =>
  first<{ availability: string; reserved_order_id: string | null; sales_count: number }>(
    await t.db.execute({ sql: 'SELECT availability, reserved_order_id, sales_count FROM beats WHERE id = ?', args: [id] }),
  )!;
const orderOf = async (id: string) =>
  first<{ status: string; total_cents: number; expires_at: string }>(await t.db.execute({ sql: 'SELECT * FROM orders WHERE id = ?', args: [id] }))!;
const grantsOf = async (orderId: string) =>
  rows<{ id: string; status: string; license_number: string; is_exclusive: number }>(
    await t.db.execute({
      sql: 'SELECT g.* FROM license_grants g JOIN order_items oi ON oi.id = g.order_item_id WHERE oi.order_id = ?',
      args: [orderId],
    }),
  );

type Customer = Awaited<ReturnType<typeof createUser>>;

async function checkout(c: Customer, items: { beatId: string; licenseId: string }[], idempotencyKey = uuidv7()) {
  return c.client.post('/api/v1/checkout/session', { items, idempotencyKey });
}

let evt = 0;
/** Envía un webhook firmado con la librería real de Stripe. */
async function webhook(type: string, object: object) {
  const { body, signature } = t.payments.sign({ id: `evt_test_${++evt}`, object: 'event', type, data: { object } });
  const res = await request(t.app).post(WEBHOOK).set('Content-Type', 'application/json').set('Stripe-Signature', signature).send(body);
  await t.settle();
  return res;
}

function sessionFor(orderId: string) {
  const entry = [...t.payments.sessions.entries()].find(([, s]) => s.orderId === orderId);
  if (!entry) throw new Error('Sin sesión de pago');
  return { id: entry[0], ...entry[1] };
}

/** Simula que el cliente paga en Stripe: `checkout.session.completed` con los datos de la sesión. */
async function pay(orderId: string, overrides: Record<string, unknown> = {}) {
  const s = sessionFor(orderId);
  return webhook('checkout.session.completed', {
    id: s.id,
    object: 'checkout.session',
    client_reference_id: orderId,
    metadata: { orderId },
    payment_intent: `pi_${orderId}`,
    payment_status: 'paid',
    amount_total: s.lines.reduce((n, l) => n + l.amountCents, 0),
    currency: 'eur',
    ...overrides,
  });
}

async function buy(c: Customer, items: { beatId: string; licenseId: string }[]) {
  const res = await checkout(c, items);
  expect(res.status).toBe(201);
  expect((await pay(res.body.orderId)).status).toBe(200);
  return res.body.orderId as string;
}

const mailsTo = (to: string) => t.mail.sent.filter((m) => m.to === to);

describe('presupuesto', () => {
  it('calcula precios desde la BD y señala lo que no se puede comprar', async () => {
    const beat = await publishedBeat();
    const res = await request(t.app)
      .post('/api/v1/checkout/quote')
      .set('X-Requested-With', 'fetch')
      .send({ items: [{ beatId: beat, licenseId: LIC.premium }] });
    expect(res.status).toBe(200);
    expect(res.body.quote).toMatchObject({ totalCents: PRICE.premium, currency: 'eur', purchasable: true });
    expect(res.body.quote.items[0]).toMatchObject({ licenseName: 'Premium License', fileTypes: ['mp3', 'wav'], problem: null });

    const bad = await request(t.app)
      .post('/api/v1/checkout/quote')
      .set('X-Requested-With', 'fetch')
      .send({ items: [{ beatId: uuidv7(), licenseId: LIC.basic }] });
    expect(bad.body.quote).toMatchObject({ purchasable: false, items: [{ problem: 'NOT_FOUND' }] });
  });

  it('rechaza carritos mal formados (beat repetido)', async () => {
    const beat = await publishedBeat();
    const res = await request(t.app)
      .post('/api/v1/checkout/quote')
      .set('X-Requested-With', 'fetch')
      .send({ items: [{ beatId: beat, licenseId: LIC.basic }, { beatId: beat, licenseId: LIC.premium }] });
    expect(res.status).toBe(400);
  });

  it('pagar exige sesión', async () => {
    const beat = await publishedBeat();
    const res = await request(t.app)
      .post('/api/v1/checkout/session')
      .set('X-Requested-With', 'fetch')
      .set('Origin', 'http://localhost:5173')
      .send({ items: [{ beatId: beat, licenseId: LIC.basic }], idempotencyKey: uuidv7() });
    expect(res.status).toBe(401);
  });
});

describe('compra completa', () => {
  it('pago confirmado por webhook → licencias, contadores, correos y descargas', async () => {
    const c = await createUser(t, 'customer');
    const [b1, b2] = [await publishedBeat('Noche'), await publishedBeat('Día')];
    const res = await checkout(c, [{ beatId: b1, licenseId: LIC.basic }, { beatId: b2, licenseId: LIC.unlimited }]);
    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^https:\/\/checkout\.stripe\.test\//);

    // La sesión de Stripe se crea con importes del servidor y dura al menos 30 min (mínimo de Stripe).
    const s = sessionFor(res.body.orderId);
    expect(s.lines.map((l) => l.amountCents)).toEqual([PRICE.basic, PRICE.unlimited]);
    expect(s.expiresAt.getTime() - Date.now()).toBeGreaterThan(30 * 60_000);
    expect((await orderOf(res.body.orderId)).status).toBe('pending');

    // Volver de Stripe sin webhook no concede nada.
    expect((await c.client.get('/api/v1/account/licenses')).body.items).toHaveLength(0);

    const hook = await pay(res.body.orderId);
    expect(hook.status).toBe(200);
    expect(hook.body).toEqual({ received: true, duplicate: false });
    expect((await orderOf(res.body.orderId)).status).toBe('paid');
    expect(await grantsOf(res.body.orderId)).toHaveLength(2);
    expect((await beatOf(b1)).sales_count).toBe(1);

    const mails = mailsTo(c.email);
    expect(mails.map((m) => m.subject).join(' | ')).toMatch(/pedido/i);
    const delivery = mails.find((m) => m.html.includes('/downloads/link/'));
    expect(delivery).toBeDefined();
    expect(mailsTo('admin-inbox@test.dev').some((m) => m.subject.includes('venta') || m.subject.includes('Venta'))).toBe(true);

    // Estado visible para la página de "compra completada".
    const order = await c.client.get(`/api/v1/checkout/orders/${res.body.orderId}`);
    expect(order.body.order).toMatchObject({ status: 'paid', totalCents: PRICE.basic + PRICE.unlimited });

    // Biblioteca: archivos según la licencia.
    const lib = await c.client.get('/api/v1/account/licenses');
    const byTitle = Object.fromEntries(lib.body.items.map((g: { title: string }) => [g.title, g]));
    expect(byTitle['Noche'].files.map((f: { fileType: string }) => f.fileType)).toEqual(['mp3']);
    expect(byTitle['Día'].files.map((f: { fileType: string }) => f.fileType)).toEqual(['mp3', 'wav', 'stems']);

    // Descarga desde la cuenta: redirección a URL firmada del bucket privado y registro.
    const grantId = byTitle['Noche'].id;
    const dl = await c.client.get(`/api/v1/downloads/${grantId}/mp3`);
    expect(dl.status).toBe(302);
    expect(dl.headers.location).toContain(`/private/beats/${b1}/mp3?signature=download`);
    const logged = first<{ n: number }>(await t.db.execute({ sql: 'SELECT COUNT(*) AS n FROM downloads WHERE license_grant_id = ?', args: [grantId] }));
    expect(logged!.n).toBe(1);

    // Un archivo no incluido en la licencia no se entrega.
    expect((await c.client.get(`/api/v1/downloads/${grantId}/wav`)).status).toBe(404);

    // Otro usuario no puede descargarlo (ni saber que existe).
    const other = await createUser(t, 'customer');
    expect((await other.client.get(`/api/v1/downloads/${grantId}/mp3`)).status).toBe(404);

    // Enlace del correo: funciona sin sesión.
    const token = delivery!.html.match(/\/downloads\/link\/([^"\s<]+)/)![1]!;
    const viaLink = await request(t.app).get(`/api/v1/downloads/link/${token}`);
    expect(viaLink.status).toBe(302);
    expect(viaLink.headers.location).toContain('signature=download');

    // Contrato PDF.
    const pdf = await c.client.get(`/api/v1/downloads/${grantId}/pdf`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (d: Buffer) => chunks.push(d));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('un webhook repetido no duplica nada y una firma falsa se rechaza', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const s = sessionFor(res.body.orderId);
    const event = {
      id: 'evt_repeat_1',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: s.id, object: 'checkout.session', client_reference_id: res.body.orderId, payment_intent: 'pi_repeat',
          payment_status: 'paid', amount_total: PRICE.basic, currency: 'eur',
        },
      },
    };
    const send = (sig?: string) => {
      const signed = t.payments.sign(event);
      return request(t.app).post(WEBHOOK).set('Content-Type', 'application/json').set('Stripe-Signature', sig ?? signed.signature).send(signed.body);
    };
    expect((await send()).body.duplicate).toBe(false);
    expect((await send()).body.duplicate).toBe(true);
    await t.settle();
    expect(await grantsOf(res.body.orderId)).toHaveLength(1);
    expect((await beatOf(beat)).sales_count).toBe(1);

    expect((await send('t=1,v1=deadbeef')).status).toBe(400);
  });

  it('la misma clave de idempotencia devuelve la misma sesión', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const key = uuidv7();
    const a = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }], key);
    const b = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }], key);
    expect(b.status).toBe(201);
    expect(b.body).toEqual(a.body);
  });

  it('no deja comprar dos veces la misma licencia', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const again = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }]);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CART_CHANGED');
    expect(again.body.error.details.items[0].problem).toBe('ALREADY_OWNED');
    // Una licencia superior del mismo beat sí.
    expect((await checkout(c, [{ beatId: beat, licenseId: LIC.premium }])).status).toBe(201);
  });

  it('si Stripe falla, el pedido se marca fallido y la reserva se libera', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    t.payments.state.failNextSession = true;
    const res = await checkout(c, [{ beatId: beat, licenseId: LIC.exclusive }]);
    expect(res.status).toBe(502);
    expect((await beatOf(beat)).availability).toBe('available');
  });
});

describe('exclusivas y reservas', () => {
  it('dos checkouts simultáneos de la misma exclusiva: solo uno reserva', async () => {
    const [a, b] = [await createUser(t, 'customer'), await createUser(t, 'customer')];
    const beat = await publishedBeat();
    const results = await Promise.all([
      checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]),
      checkout(b, [{ beatId: beat, licenseId: LIC.exclusive }]),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = results.find((r) => r.status === 201)!;
    expect((await beatOf(beat))).toMatchObject({ availability: 'reserved', reserved_order_id: winner.body.orderId });
  });

  it('mientras está reservado no se vende ninguna licencia del beat (D-08); cancelar lo libera', async () => {
    const [a, b] = [await createUser(t, 'customer'), await createUser(t, 'customer')];
    const beat = await publishedBeat();
    const res = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);

    const blocked = await checkout(b, [{ beatId: beat, licenseId: LIC.basic }]);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details.items[0].problem).toBe('RESERVED');

    expect((await a.client.post(`/api/v1/checkout/orders/${res.body.orderId}/cancel`)).status).toBe(204);
    expect((await orderOf(res.body.orderId)).status).toBe('cancelled');
    expect((await beatOf(beat)).availability).toBe('available');
    expect(sessionFor(res.body.orderId).status).toBe('expired');
    expect((await checkout(b, [{ beatId: beat, licenseId: LIC.basic }])).status).toBe(201);
  });

  it('una exclusiva no se reserva si otro cliente tiene un pago pendiente del beat', async () => {
    const [a, b] = [await createUser(t, 'customer'), await createUser(t, 'customer')];
    const beat = await publishedBeat();
    expect((await checkout(a, [{ beatId: beat, licenseId: LIC.basic }])).status).toBe(201);
    const excl = await checkout(b, [{ beatId: beat, licenseId: LIC.exclusive }]);
    expect(excl.status).toBe(409);
    expect(excl.body.error.details.items[0].problem).toBe('RESERVED');
  });

  it('abrir un checkout nuevo cancela el anterior del mismo cliente', async () => {
    const a = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const first1 = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);
    const second = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);
    expect(second.status).toBe(201);
    expect((await orderOf(first1.body.orderId)).status).toBe('cancelled');
    expect((await beatOf(beat)).reserved_order_id).toBe(second.body.orderId);
  });

  it('venta exclusiva: el beat sale de la venta y las licencias previas siguen válidas (D-09)', async () => {
    const [early, buyer] = [await createUser(t, 'customer'), await createUser(t, 'customer')];
    const beat = await publishedBeat();
    const earlyOrder = await buy(early, [{ beatId: beat, licenseId: LIC.premium }]);
    const order = await buy(buyer, [{ beatId: beat, licenseId: LIC.exclusive }]);

    expect((await beatOf(beat))).toMatchObject({ availability: 'sold_exclusive', reserved_order_id: null, sales_count: 2 });
    expect((await grantsOf(order))[0]).toMatchObject({ is_exclusive: 1, status: 'active' });
    expect((await grantsOf(earlyOrder))[0]!.status).toBe('active');

    const q = await request(t.app).post('/api/v1/checkout/quote').set('X-Requested-With', 'fetch').send({ items: [{ beatId: beat, licenseId: LIC.basic }] });
    expect(q.body.quote.items[0].problem).toBe('SOLD_EXCLUSIVE');
  });

  it('el job de caducidad libera reservas vencidas', async () => {
    const a = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);
    const past = new Date(Date.now() - 1000).toISOString();
    await t.db.execute({ sql: 'UPDATE orders SET expires_at = ? WHERE id = ?', args: [past, res.body.orderId] });
    await t.db.execute({ sql: 'UPDATE beats SET reserved_until = ? WHERE id = ?', args: [past, beat] });
    expect(await expireStaleOrders(t.db)).toBeGreaterThanOrEqual(1);
    expect((await orderOf(res.body.orderId)).status).toBe('expired');
    expect((await beatOf(beat)).availability).toBe('available');
  });

  it('sesión caducada en Stripe → pedido caducado y reserva liberada', async () => {
    const a = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);
    const s = sessionFor(res.body.orderId);
    await webhook('checkout.session.expired', { id: s.id, object: 'checkout.session', client_reference_id: res.body.orderId, payment_status: 'unpaid', amount_total: PRICE.exclusive, currency: 'eur', payment_intent: null });
    expect((await orderOf(res.body.orderId)).status).toBe('expired');
    expect((await beatOf(beat)).availability).toBe('available');
  });

  it('el admin puede liberar una reserva', async () => {
    const a = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(a, [{ beatId: beat, licenseId: LIC.exclusive }]);
    expect((await admin.client.post(`/api/v1/admin/beats/${beat}/release-reservation`)).status).toBe(204);
    expect((await beatOf(beat)).availability).toBe('available');
    expect((await orderOf(res.body.orderId)).status).toBe('cancelled');
    expect((await admin.client.post(`/api/v1/admin/beats/${beat}/release-reservation`)).status).toBe(409);
  });
});

describe('pagos que no cuadran, reembolsos y disputas', () => {
  it('importe distinto → needs_review, reembolso automático y aviso al admin', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(c, [{ beatId: beat, licenseId: LIC.exclusive }]);
    await pay(res.body.orderId, { amount_total: 100 });
    expect((await orderOf(res.body.orderId)).status).toBe('needs_review');
    expect(await grantsOf(res.body.orderId)).toHaveLength(0);
    expect((await beatOf(beat)).availability).toBe('available');
    expect(t.payments.refunds.some((r) => r.paymentId === `pi_${res.body.orderId}`)).toBe(true);
    expect(mailsTo('admin-inbox@test.dev').some((m) => m.subject.includes('revisión'))).toBe(true);
  });

  it('exclusiva vendida a otro mientras se pagaba → reembolso automático', async () => {
    const a = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const resA = await checkout(a, [{ beatId: beat, licenseId: LIC.basic }]);
    // Estado anómalo: el beat se vendió en exclusiva por otra vía.
    await t.db.execute({ sql: "UPDATE beats SET availability = 'sold_exclusive' WHERE id = ?", args: [beat] });
    await pay(resA.body.orderId);
    expect((await orderOf(resA.body.orderId)).status).toBe('needs_review');
    // El cliente recibe la explicación cuando Stripe confirma el reembolso.
    await webhook('charge.refunded', { id: 'ch_1', object: 'charge', payment_intent: `pi_${resA.body.orderId}`, refunded: true });
    expect((await orderOf(resA.body.orderId)).status).toBe('refunded');
    expect(mailsTo(a.email).some((m) => m.subject.includes('No hemos podido completar'))).toBe(true);
  });

  it('pagar dos checkouts con lo mismo → el duplicado se reembolsa', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const first1 = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const second = await checkout(c, [{ beatId: beat, licenseId: LIC.basic }]); // cancela el primero
    await pay(second.body.orderId);
    await pay(first1.body.orderId); // el cliente pagó también la pestaña antigua
    expect((await orderOf(second.body.orderId)).status).toBe('paid');
    expect((await orderOf(first1.body.orderId)).status).toBe('needs_review');
    expect(t.payments.refunds.some((r) => r.paymentId === `pi_${first1.body.orderId}`)).toBe(true);
    expect((await c.client.get('/api/v1/account/licenses')).body.items).toHaveLength(1);
  });

  it('pago tardío de un pedido cancelado se entrega si el beat sigue libre', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const res = await checkout(c, [{ beatId: beat, licenseId: LIC.exclusive }]);
    await c.client.post(`/api/v1/checkout/orders/${res.body.orderId}/cancel`);
    await pay(res.body.orderId);
    expect((await orderOf(res.body.orderId)).status).toBe('paid');
    expect((await beatOf(beat)).availability).toBe('sold_exclusive');
  });

  it('reembolso desde el panel → webhook → licencias revocadas y descargas bloqueadas', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const [grant] = await grantsOf(order);

    expect((await admin.client.post(`/api/v1/admin/orders/${order}/refund`, { reason: 'Petición del cliente' })).status).toBe(202);
    expect(t.payments.refunds.at(-1)).toMatchObject({ paymentId: `pi_${order}` });
    // Hasta que Stripe lo confirma, nada cambia.
    expect((await orderOf(order)).status).toBe('paid');

    await webhook('charge.refunded', { id: 'ch_2', object: 'charge', payment_intent: `pi_${order}`, refunded: true });
    expect((await orderOf(order)).status).toBe('refunded');
    expect((await grantsOf(order))[0]!.status).toBe('revoked');
    expect((await c.client.get(`/api/v1/downloads/${grant!.id}/mp3`)).status).toBe(403);
    expect(mailsTo(c.email).some((m) => m.subject.includes('Reembolso'))).toBe(true);

    // El enlace del correo lleva a la cuenta con un aviso.
    const token = signDownloadToken(t.ctx.config.secret, grant!.id, 'mp3', new Date(Date.now() + 60_000));
    const link = await request(t.app).get(`/api/v1/downloads/link/${token}`);
    expect(link.status).toBe(302);
    expect(link.headers.location).toContain('/cuenta?aviso=licencia-revocada');
  });

  it('exclusiva reembolsada: el admin decide si el beat vuelve a la venta', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.exclusive }]);
    const restore = () => admin.client.post(`/api/v1/admin/beats/${beat}/restore-availability`);
    expect((await restore()).status).toBe(422);
    await webhook('charge.refunded', { id: 'ch_3', object: 'charge', payment_intent: `pi_${order}`, refunded: true });
    expect((await beatOf(beat)).availability).toBe('sold_exclusive');
    expect((await restore()).status).toBe(204);
    expect((await beatOf(beat)).availability).toBe('available');
  });

  it('disputa → licencias revocadas sin cambiar el pedido', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    await webhook('charge.dispute.created', { id: 'dp_1', object: 'dispute', payment_intent: `pi_${order}`, reason: 'fraudulent' });
    expect((await grantsOf(order))[0]!.status).toBe('revoked');
    expect(mailsTo('admin-inbox@test.dev').some((m) => m.subject.includes('Disputa'))).toBe(true);
  });
});

describe('enlaces de descarga', () => {
  it('un token alterado o caducado no sirve', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const [grant] = await grantsOf(order);
    const secret = t.ctx.config.secret;

    const expired = signDownloadToken(secret, grant!.id, 'mp3', new Date(Date.now() - 1000));
    const tampered = signDownloadToken(secret, grant!.id, 'mp3', new Date(Date.now() + 60_000)).replace('.mp3.', '.wav.');
    for (const token of [expired, tampered, 'basura']) {
      const res = await request(t.app).get(`/api/v1/downloads/link/${token}`);
      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/cuenta?aviso=enlace-caducado');
    }
  });
});

describe('panel de ventas', () => {
  it('lista, detalle y reenvío de la entrega', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.premium }]);

    const list = await admin.client.get(`/api/v1/admin/orders?q=${encodeURIComponent(c.email)}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: order, status: 'paid', totalCents: PRICE.premium });

    const detail = await admin.client.get(`/api/v1/admin/orders/${order}`);
    expect(detail.body.order.payments[0]).toMatchObject({ status: 'succeeded', providerPaymentId: `pi_${order}` });
    expect(detail.body.order.grants).toHaveLength(1);
    expect(detail.body.order.emails.length).toBeGreaterThanOrEqual(3);

    const before = mailsTo(c.email).length;
    expect((await admin.client.post(`/api/v1/admin/orders/${order}/resend-delivery`)).status).toBe(202);
    await t.settle();
    expect(mailsTo(c.email).length).toBe(before + 1);

    // Los clientes no tienen acceso.
    expect((await c.client.get('/api/v1/admin/orders')).status).toBe(403);
  });

  it('historial del cliente', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    const order = await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    const res = await c.client.get('/api/v1/account/orders');
    expect(res.body.items.map((o: { id: string }) => o.id)).toEqual([order]);
  });

  it('no se puede borrar un beat vendido', async () => {
    const c = await createUser(t, 'customer');
    const beat = await publishedBeat();
    await buy(c, [{ beatId: beat, licenseId: LIC.basic }]);
    expect((await admin.client.delete(`/api/v1/admin/beats/${beat}`)).status).toBe(409);
  });
});

describe('eliminar y desactivar usuarios (D-60)', () => {
  const idOf = async (email: string) => first<{ id: string }>(await t.db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] }))!.id;
  const login = (email: string, password: string) =>
    request(t.app).post('/api/v1/auth/login').set('X-Requested-With', 'fetch').set('Origin', 'http://localhost:5173').send({ email, password });

  it('desactivar cierra sus sesiones y bloquea el acceso; reactivar lo devuelve', async () => {
    const c = await createUser(t, 'customer');
    const id = await idOf(c.email);
    expect((await admin.client.patch(`/api/v1/admin/users/${id}`, { disabled: true })).status).toBe(200);
    expect((await c.client.get('/api/v1/auth/me')).body.user).toBeNull();
    expect((await login(c.email, c.password)).status).toBe(403);
    expect((await admin.client.patch(`/api/v1/admin/users/${id}`, { disabled: false })).status).toBe(200);
    expect((await login(c.email, c.password)).status).toBe(200);
  });

  it('sin pedidos se borra del todo', async () => {
    const c = await createUser(t, 'customer');
    const id = await idOf(c.email);
    const res = await admin.client.delete(`/api/v1/admin/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('deleted');
    expect(first(await t.db.execute({ sql: 'SELECT id FROM users WHERE id = ?', args: [id] }))).toBeUndefined();
    expect((await c.client.get('/api/v1/auth/me')).body.user).toBeNull();
    expect((await login(c.email, c.password)).status).toBe(401);
  });

  it('con compras se anonimiza y se conservan pedido y licencia', async () => {
    const c = await createUser(t, 'customer');
    const id = await idOf(c.email);
    const orderId = await buy(c, [{ beatId: await publishedBeat(), licenseId: LIC.basic }]);

    const res = await admin.client.delete(`/api/v1/admin/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.result).toBe('anonymized');

    const u = first<{ email: string; name: string; deleted_at: string | null; disabled_at: string | null }>(
      await t.db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] }),
    )!;
    expect(u.email).toBe(`eliminado-${id}@eliminado.invalid`);
    expect(u.name).toBe('Usuario eliminado');
    expect(u.deleted_at).not.toBeNull();
    expect(u.disabled_at).not.toBeNull();
    // El pedido y la licencia siguen, con los datos de la compra.
    const order = first<{ status: string; customer_email: string }>(await t.db.execute({ sql: 'SELECT * FROM orders WHERE id = ?', args: [orderId] }))!;
    expect(order).toMatchObject({ status: 'paid', customer_email: c.email });
    expect((await grantsOf(orderId))[0]!.status).toBe('active');
    // Sin acceso, y el correo queda libre.
    expect((await c.client.get('/api/v1/auth/me')).body.user).toBeNull();
    expect((await login(c.email, c.password)).status).toBe(401);
    const list = await admin.client.get(`/api/v1/admin/users?q=${encodeURIComponent('Usuario eliminado')}`);
    expect(list.body.items.find((x: { id: string }) => x.id === id)).toMatchObject({ deleted: true, disabled: true });
    // Una cuenta ya eliminada no admite más acciones.
    expect((await admin.client.delete(`/api/v1/admin/users/${id}`)).status).toBe(404);
  });

  it('con un pago en curso no se elimina', async () => {
    const c = await createUser(t, 'customer');
    const id = await idOf(c.email);
    expect((await checkout(c, [{ beatId: await publishedBeat(), licenseId: LIC.basic }])).status).toBe(201);
    const res = await admin.client.delete(`/api/v1/admin/users/${id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_IN_PROGRESS');
  });

  it('ni la propia cuenta ni la de otro administrador; y solo lo hace un administrador', async () => {
    const other = await createUser(t, 'admin');
    expect((await admin.client.delete(`/api/v1/admin/users/${await idOf(admin.email)}`)).body.error.code).toBe('OWN_ACCOUNT');
    expect((await admin.client.patch(`/api/v1/admin/users/${await idOf(other.email)}`, { disabled: true })).body.error.code).toBe('ADMIN_ACCOUNT');
    const c = await createUser(t, 'customer');
    expect((await c.client.delete(`/api/v1/admin/users/${await idOf(other.email)}`)).status).toBe(403);
  });
});
