import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, createUser, setupTestApp, type TestApp } from './helpers.js';

let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>['client'];
beforeAll(async () => {
  t = await setupTestApp();
  admin = (await createUser(t, 'admin')).client;
});
afterAll(() => t.close());

const msg = {
  name: 'Carlos Rapero',
  email: 'carlos@test.dev',
  subject: 'Beat personalizado',
  message: 'Hola, me gustaría encargar un beat a medida <b>urgente</b>.',
};

describe('formulario de contacto', () => {
  it('guarda el mensaje, avisa al admin con Reply-To y confirma al remitente', async () => {
    const res = await client(t.app).post('/api/v1/contact', msg);
    expect(res.status).toBe(202);
    await t.settle();
    const toAdmin = t.mail.sent.find((m) => m.to === 'admin-inbox@test.dev');
    const toSender = t.mail.sent.find((m) => m.to === msg.email);
    expect(toAdmin?.subject).toBe('[Contacto] Beat personalizado');
    expect(toAdmin?.replyTo).toBe(msg.email);
    expect(toAdmin?.html).toContain('&lt;b&gt;urgente&lt;/b&gt;');
    expect(toSender?.subject).toContain('Hemos recibido tu mensaje');

    const list = await admin.get('/api/v1/admin/messages');
    expect(list.body).toMatchObject({ total: 1, unread: 1 });
    expect(list.body.items[0]).toMatchObject({ email: msg.email, status: 'unread' });
  });

  it('el honeypot descarta bots sin delatarse', async () => {
    const before = t.mail.sent.length;
    const res = await client(t.app).post('/api/v1/contact', { ...msg, website: 'http://spam' });
    expect(res.status).toBe(202);
    await t.settle();
    expect(t.mail.sent.length).toBe(before);
    expect((await admin.get('/api/v1/admin/messages')).body.total).toBe(1);
  });

  it('valida los campos', async () => {
    const res = await client(t.app).post('/api/v1/contact', { ...msg, email: 'no', message: 'corto' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(['email', 'message']);
  });

  it('el admin marca mensajes como leídos y no leídos', async () => {
    const [m] = (await admin.get('/api/v1/admin/messages')).body.items;
    const read = await admin.patch(`/api/v1/admin/messages/${m.id}`, { status: 'read' });
    expect(read.body.message.status).toBe('read');
    expect(read.body.message.readAt).not.toBeNull();
    expect((await admin.get('/api/v1/admin/messages?status=unread')).body.total).toBe(0);
    const unread = await admin.patch(`/api/v1/admin/messages/${m.id}`, { status: 'unread' });
    expect(unread.body.message.readAt).toBeNull();
  });
});

describe('cola de correo', () => {
  it('un fallo SMTP no rompe la petición y el correo se reintenta', async () => {
    t.mail.state.failNext = 2; // falla el aviso al admin y la confirmación
    const res = await client(t.app).post('/api/v1/contact', { ...msg, email: 'reintento@test.dev' });
    expect(res.status).toBe(202);
    await t.settle();
    expect(t.mail.sent.find((m) => m.to === 'reintento@test.dev')).toBeUndefined();

    const queued = (await admin.get('/api/v1/admin/emails?status=queued')).body;
    expect(queued.total).toBe(2);
    expect(queued.items[0]).toMatchObject({ attempts: 1, lastError: 'SMTP caído' });

    // El job de reintentos respeta el backoff…
    expect(await t.ctx.mailer.processDue()).toBe(0);
    // …y cuando vence, envía.
    await t.db.execute("UPDATE email_log SET next_attempt_at = '2000-01-01T00:00:00.000Z' WHERE status = 'queued'");
    expect(await t.ctx.mailer.processDue()).toBe(2);
    expect(t.mail.sent.find((m) => m.to === 'reintento@test.dev')).toBeDefined();

    // Los enviados no guardan el contenido (puede contener enlaces sensibles)
    const payloads = await t.db.execute("SELECT COUNT(*) AS n FROM email_log WHERE status = 'sent' AND payload IS NOT NULL");
    expect(payloads.rows[0]!.n).toBe(0);
  });

  it('tras agotar los intentos queda como fallido y el admin puede reenviarlo', async () => {
    t.mail.state.failNext = 1;
    const id = await t.ctx.mailer.queue('passwordChanged', 'fallo@test.dev', { name: 'Ana' });
    await t.settle();
    await t.db.execute({ sql: "UPDATE email_log SET attempts = 4, next_attempt_at = NULL WHERE id = ?", args: [id] });
    t.mail.state.failNext = 1;
    await t.ctx.mailer.processDue();
    const failed = (await admin.get('/api/v1/admin/emails?status=failed')).body.items[0];
    expect(failed).toMatchObject({ id, status: 'failed', attempts: 5, retryable: true });

    expect((await admin.post(`/api/v1/admin/emails/${id}/retry`)).status).toBe(202);
    await t.settle();
    expect(t.mail.sent.find((m) => m.to === 'fallo@test.dev')).toBeDefined();
    expect((await admin.post(`/api/v1/admin/emails/${id}/retry`)).body.error.code).toBe('NOT_RETRYABLE');
  });

  it('dos procesos no envían el mismo correo dos veces', async () => {
    t.mail.state.failNext = 1;
    await t.ctx.mailer.queue('passwordChanged', 'unico@test.dev', { name: 'Ana' });
    await t.settle();
    await t.db.execute("UPDATE email_log SET next_attempt_at = NULL WHERE status = 'queued'");
    await Promise.all([t.ctx.mailer.processDue(), t.ctx.mailer.processDue(), t.ctx.mailer.processDue()]);
    expect(t.mail.sent.filter((m) => m.to === 'unico@test.dev')).toHaveLength(1);
  });
});

describe('ajustes del sitio', () => {
  it('el admin edita los textos y son públicos; URLs no https se rechazan', async () => {
    const res = await admin.put('/api/v1/admin/settings', { producerName: 'DJ Prueba', aboutBody: 'Productor desde 2010.' });
    expect(res.body.settings.producerName).toBe('DJ Prueba');
    const pub = await client(t.app).get('/api/v1/site/settings');
    expect(pub.body.settings).toMatchObject({ producerName: 'DJ Prueba', aboutBody: 'Productor desde 2010.', instagramUrl: '' });
    expect((await admin.put('/api/v1/admin/settings', { instagramUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await admin.put('/api/v1/admin/settings', { instagramUrl: 'https://instagram.com/dj' })).status).toBe(200);
  });
});
