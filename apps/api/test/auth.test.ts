import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, createUser, extractToken, ORIGIN, setupTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await setupTestApp();
});
afterAll(() => t.close());

const newUser = () => ({ name: 'Laura Beat', email: `laura-${Date.now()}-${Math.random()}@test.dev`, password: 'Mi-clave-larga-2026' });
const lastMailTo = (to: string) => [...t.mail.sent].reverse().find((m) => m.to === to);

describe('registro e inicio de sesión', () => {
  it('registra, crea sesión con cookie segura y envía bienvenida con verificación', async () => {
    const c = client(t.app);
    const u = newUser();
    const res = await c.post('/api/v1/auth/register', u);
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: u.email, role: 'customer', emailVerified: false });
    expect(res.body.user.password_hash).toBeUndefined();
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/bt_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const me = await c.get('/api/v1/auth/me');
    expect(me.body.user.email).toBe(u.email);

    await t.settle();
    const mail = lastMailTo(u.email);
    expect(mail?.subject).toContain('Bienvenido');
    const verify = await c.post('/api/v1/auth/verify-email', { token: extractToken(mail!.text) });
    expect(verify.status).toBe(200);
    expect(verify.body.user.emailVerified).toBe(true);
  });

  it('normaliza el correo y rechaza duplicados', async () => {
    const u = newUser();
    await client(t.app).post('/api/v1/auth/register', u);
    const dup = await client(t.app).post('/api/v1/auth/register', { ...u, email: `  ${u.email.toUpperCase()} ` });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('valida datos: contraseña corta, común y campos extra', async () => {
    const c = client(t.app);
    const short = await c.post('/api/v1/auth/register', { ...newUser(), password: 'corta' });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');
    const common = await c.post('/api/v1/auth/register', { ...newUser(), password: 'password1234' });
    expect(common.body.error.code).toBe('WEAK_PASSWORD');
    const extra = await c.post('/api/v1/auth/register', { ...newUser(), role: 'admin' });
    expect(extra.status).toBe(400);
  });

  it('login incorrecto devuelve el mismo error exista o no el correo', async () => {
    const u = newUser();
    await client(t.app).post('/api/v1/auth/register', u);
    const wrongPass = await client(t.app).post('/api/v1/auth/login', { email: u.email, password: 'no-es-esta-clave' });
    const noUser = await client(t.app).post('/api/v1/auth/login', { email: 'nadie@test.dev', password: 'no-es-esta-clave' });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(noUser.body.error.message);
  });

  it('logout invalida la sesión en el servidor', async () => {
    const c = client(t.app);
    const reg = await c.post('/api/v1/auth/register', newUser());
    const cookie = String(reg.headers['set-cookie']).split(';')[0]!;
    expect((await request(t.app).get('/api/v1/auth/me').set('Cookie', cookie)).body.user).not.toBeNull();
    expect((await c.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await c.get('/api/v1/auth/me')).body.user).toBeNull();
    // Reutilizar la cookie antigua no sirve: la sesión se borró en BD.
    const reuse = await request(t.app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(reuse.body.user).toBeNull();
  });
});

describe('recuperación y cambio de contraseña', () => {
  it('forgot-password no revela si la cuenta existe', async () => {
    const a = await client(t.app).post('/api/v1/auth/forgot-password', { email: 'no-existe@test.dev' });
    expect(a.status).toBe(200);
    expect(a.body.message).toMatch(/Si existe una cuenta/);
  });

  it('el token de recuperación funciona una sola vez y cierra todas las sesiones', async () => {
    const u = newUser();
    const session = client(t.app);
    await session.post('/api/v1/auth/register', u);
    await client(t.app).post('/api/v1/auth/forgot-password', { email: u.email });
    await t.settle();
    const token = extractToken(lastMailTo(u.email)!.text);

    const reset = await client(t.app).post('/api/v1/auth/reset-password', { token, password: 'Nueva-clave-segura-1' });
    expect(reset.status).toBe(200);
    expect((await client(t.app).post('/api/v1/auth/reset-password', { token, password: 'Otra-clave-segura-2' })).status).toBe(400);

    expect((await session.get('/api/v1/auth/me')).body.user).toBeNull();
    expect((await client(t.app).post('/api/v1/auth/login', { email: u.email, password: u.password })).status).toBe(401);
    expect((await client(t.app).post('/api/v1/auth/login', { email: u.email, password: 'Nueva-clave-segura-1' })).status).toBe(200);
    await t.settle();
    expect(lastMailTo(u.email)?.subject).toMatch(/contraseña se ha cambiado/);
  });

  it('solo el último enlace de recuperación es válido', async () => {
    const u = newUser();
    await client(t.app).post('/api/v1/auth/register', u);
    await client(t.app).post('/api/v1/auth/forgot-password', { email: u.email });
    await t.settle();
    const first = extractToken(lastMailTo(u.email)!.text);
    await client(t.app).post('/api/v1/auth/forgot-password', { email: u.email });
    await t.settle();
    const res = await client(t.app).post('/api/v1/auth/reset-password', { token: first, password: 'Nueva-clave-segura-1' });
    expect(res.status).toBe(400);
  });

  it('cambio de contraseña exige la actual y cierra las otras sesiones', async () => {
    const u = newUser();
    const a = client(t.app);
    await a.post('/api/v1/auth/register', u);
    const b = client(t.app);
    await b.post('/api/v1/auth/login', { email: u.email, password: u.password });

    const wrong = await a.post('/api/v1/account/password', { currentPassword: 'incorrecta-xx', newPassword: 'Otra-clave-segura-3' });
    expect(wrong.body.error.code).toBe('INVALID_PASSWORD');
    const ok = await a.post('/api/v1/account/password', { currentPassword: u.password, newPassword: 'Otra-clave-segura-3' });
    expect(ok.status).toBe(200);
    expect((await a.get('/api/v1/auth/me')).body.user).not.toBeNull();
    expect((await b.get('/api/v1/auth/me')).body.user).toBeNull();
  });

  it('actualiza el perfil', async () => {
    const a = client(t.app);
    await a.post('/api/v1/auth/register', newUser());
    const res = await a.patch('/api/v1/account/profile', { name: '  Nuevo   Nombre ' });
    expect(res.body.user.name).toBe('Nuevo Nombre');
  });
});

describe('autorización y protecciones', () => {
  it('rutas de admin: 401 sin sesión y 403 para clientes', async () => {
    expect((await request(t.app).get('/api/v1/admin/beats')).status).toBe(401);
    const { client: customer } = await createUser(t, 'customer');
    expect((await customer.get('/api/v1/admin/beats')).status).toBe(403);
    expect((await customer.post('/api/v1/admin/licenses', {})).status).toBe(403);
    const { client: admin } = await createUser(t, 'admin');
    expect((await admin.get('/api/v1/admin/beats')).status).toBe(200);
  });

  it('las rutas de cuenta exigen sesión', async () => {
    expect((await client(t.app).patch('/api/v1/account/profile', { name: 'X Y' })).status).toBe(401);
  });

  it('CSRF: sin X-Requested-With o con origen ajeno se rechaza', async () => {
    const noHeader = await request(t.app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({});
    expect(noHeader.status).toBe(403);
    expect(noHeader.body.error.code).toBe('CSRF_HEADER');
    const evil = await request(t.app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('X-Requested-With', 'fetch')
      .send({});
    expect(evil.body.error.code).toBe('CSRF_ORIGIN');
  });

  it('CORS solo autoriza el origen del frontend', async () => {
    const ok = await request(t.app).options('/api/v1/auth/login').set('Origin', ORIGIN).set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const bad = await request(t.app).options('/api/v1/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('errores con formato único, requestId y sin detalles internos', async () => {
    const res = await client(t.app).post('/api/v1/auth/login', { email: 'no-es-correo', password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
    const notFound = await request(t.app).get('/api/v1/no-existe');
    expect(notFound.status).toBe(404);
    const badJson = await request(t.app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'fetch')
      .set('Content-Type', 'application/json')
      .send('{malformado');
    expect(badJson.body.error.code).toBe('INVALID_JSON');
  });

  it('cabeceras de seguridad (helmet) y sin x-powered-by', async () => {
    const res = await request(t.app).get('/health');
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });
});

describe('rate limiting', () => {
  it('bloquea el login tras demasiados intentos con el mismo correo', async () => {
    const limited = await setupTestApp({ RATE_LIMIT: 'on' });
    try {
      const c = client(limited.app);
      const statuses: number[] = [];
      for (let i = 0; i < 7; i++) {
        statuses.push((await c.post('/api/v1/auth/login', { email: 'victima@test.dev', password: 'intento-' + i })).status);
      }
      expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
      expect(statuses.at(-1)).toBe(429);
    } finally {
      await limited.close();
    }
  });
});
