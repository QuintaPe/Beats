/** Capturas del manual de usuario contra el entorno de entorno.ts (lo lanza generar.sh). Uso: node capturas.ts <carpeta>. */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Page } from '@playwright/test';
import { createClient } from '@libsql/client';
import Stripe from 'stripe';

const OUT = process.argv[2]!;
mkdirSync(OUT, { recursive: true });
const WEB = 'http://localhost:4183';
const API = 'http://localhost:4020';
const URL_DB = `file:${join(tmpdir(), 'beats-manual', 'db.db')}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Una conexión por operación y reintento ante SQLITE_BUSY: la API escribe a la vez (cola de correo, webhooks).
const db = {
  async execute(q: string | { sql: string; args: (string | number)[] }) {
    for (let i = 0; ; i++) {
      const c = createClient({ url: URL_DB });
      try { return await c.execute(q as never); }
      catch (e) { if (i > 20 || !String(e).includes('locked')) throw e; await sleep(300); }
      finally { c.close(); }
    }
  },
};
const one = async (sql: string, args: (string | number)[] = []) => (await db.execute({ sql, args })).rows[0]!;
const { hashPassword } = await import(new URL('../../../apps/api/dist/lib/password.js', import.meta.url).href);
const { renderEmail } = await import(new URL('../../../apps/api/dist/emails/templates.js', import.meta.url).href);

const shot = async (page: Page, name: string, opts: { full?: boolean; clip?: { x: number; y: number; width: number; height: number } } = {}) => {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: !!opts.full, clip: opts.clip });
  console.log('📸', name);
};

/** Desplaza la página hasta un apartado, dejando sitio para la cabecera fija. */
const scrollTo = async (page: Page, target: string | RegExp, offset = 96) => {
  const el = typeof target === 'string' && target.startsWith('#') ? page.locator(target) : page.getByRole('heading', { name: target }).first();
  await el.evaluate((n, off) => window.scrollTo({ top: n.getBoundingClientRect().top + window.scrollY - off, behavior: 'instant' }), offset);
};

type Item = { kind: 'beat' | 'product'; beatId: string | null; licenseId: string | null; productId: string | null; title: string;
  licenseName: string; terms: string; fileTypes: string; isExclusive: number; priceCents: number };

async function beatItem(slug: string, license: string): Promise<Item> {
  const beat = await one('SELECT id, title FROM beats WHERE slug = ?', [slug]);
  const l = await one(
    `SELECT l.id, l.name, l.terms, l.is_exclusive, bl.price_cents, (SELECT GROUP_CONCAT(file_type) FROM license_file_types f WHERE f.license_id = l.id) AS ft
     FROM licenses l JOIN beat_licenses bl ON bl.license_id = l.id AND bl.beat_id = ? WHERE l.slug = ?`, [String(beat.id), license]);
  return { kind: 'beat', beatId: String(beat.id), licenseId: String(l.id), productId: null, title: String(beat.title), licenseName: String(l.name),
    terms: String(l.terms), fileTypes: String(l.ft), isExclusive: Number(l.is_exclusive), priceCents: Number(l.price_cents) };
}
async function productItem(slug: string): Promise<Item> {
  const p = await one('SELECT id, title, terms, price_cents, type FROM products WHERE slug = ?', [slug]);
  const label = p.type === 'drumkit' ? 'Drumkit' : p.type === 'vocal_template' ? 'Plantilla vocal' : 'Producto digital';
  return { kind: 'product', beatId: null, licenseId: null, productId: String(p.id), title: String(p.title), licenseName: label,
    terms: String(p.terms), fileTypes: 'file', isExclusive: 0, priceCents: Number(p.price_cents) };
}

/** Pedido pagado: se inserta pendiente y se confirma con un webhook firmado, como lo haría Stripe. */
async function pay(email: string, items: Item[], hoursAgo: number) {
  await sleep(3000); // que la API termine de procesar correos antes de escribir
  const user = await one('SELECT id, name FROM users WHERE email = ?', [email]);
  const total = items.reduce((t, i) => t + i.priceCents, 0);
  const orderId = randomUUID();
  const created = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  await db.execute({ sql: `INSERT INTO orders (id, order_number, user_id, customer_email, customer_name, status, currency, subtotal_cents, total_cents, idempotency_key, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, 'pending', 'eur', ?, ?, ?, ?, ?)`,
    args: [orderId, `B-2026-${orderId.slice(0, 6).toUpperCase()}`, String(user.id), email, String(user.name), total, total, randomUUID(), new Date(Date.now() + 31 * 60_000).toISOString(), created] });
  for (const i of items) {
    await db.execute({ sql: `INSERT INTO order_items (id, order_id, kind, beat_id, license_id, product_id, title, license_name, license_terms, file_types, is_exclusive, unit_price_cents)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [randomUUID(), orderId, i.kind, i.beatId, i.licenseId, i.productId, i.title, i.licenseName, i.terms, i.fileTypes, i.isExclusive, i.priceCents] as never });
  }
  const session = `cs_test_${orderId.slice(0, 8)}`;
  await db.execute({ sql: "INSERT INTO payments (id, order_id, provider, provider_session_id, status, amount_cents, currency) VALUES (?, ?, 'stripe', ?, 'created', ?, 'eur')",
    args: [randomUUID(), orderId, session, total] });
  const body = JSON.stringify({ id: `evt_${randomUUID()}`, object: 'event', type: 'checkout.session.completed', data: { object: {
    id: session, object: 'checkout.session', client_reference_id: orderId, metadata: { orderId }, payment_intent: `pi_${randomUUID().slice(0, 12)}`,
    payment_status: 'paid', amount_total: total, currency: 'eur' } } });
  const sig = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_e2elocal' });
  let status = 0;
  for (let i = 0; i < 8 && status !== 200; i++) {
    if (i) await sleep(500);
    status = (await fetch(`${API}/api/v1/payments/webhook/stripe`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': sig }, body })).status;
  }
  if (status !== 200) throw new Error(`webhook ${status}`);
  await db.execute({ sql: 'UPDATE orders SET created_at = ? WHERE id = ?', args: [created, orderId] });
  return orderId;
}

const browser = await chromium.launch();
const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'es-ES' };

// ── Correos (plantillas reales de la API, con datos de ejemplo) ──
{
  const brand = { name: 'MPR Beats', appUrl: WEB };
  const items = [{ title: 'Golden Hour', licenseName: 'Premium License', priceCents: 4999 }, { title: 'Drumkit MPR Vol. 1', licenseName: 'Drumkit', priceCents: 2499 }];
  const emails: [string, string, unknown][] = [
    ['50-correo-bienvenida', 'welcome', { name: 'Marta Ruiz', verifyUrl: `${WEB}/verificar-email?token=x` }],
    ['51-correo-confirmacion', 'orderConfirmation', { name: 'Marta Ruiz', orderNumber: 'B-2026-62934C', items, totalCents: 7498, currency: 'eur', accountUrl: `${WEB}/cuenta` }],
    ['52-correo-entrega', 'licenseDelivery', { name: 'Marta Ruiz', orderNumber: 'B-2026-62934C', linksExpireDays: 7, accountUrl: `${WEB}/cuenta`,
      items: [
        { title: 'Golden Hour', licenseName: 'Premium License', licenseNumber: 'LIC-2026-9F3A7C21', terms: null, files: [{ label: 'MP3', url: '#' }, { label: 'WAV', url: '#' }, { label: 'Contrato de licencia (PDF)', url: '#' }] },
        { title: 'Drumkit MPR Vol. 1', licenseName: 'Drumkit', licenseNumber: 'LIC-2026-41B07E90', terms: 'Uso libre de royalties en tus producciones. Prohibida la reventa o redistribución de los archivos.', files: [{ label: 'Archivo (ZIP)', url: '#' }] },
      ] }],
    ['53-correo-recuperar', 'passwordReset', { name: 'Marta Ruiz', resetUrl: '#', expiresMinutes: 30 }],
    ['54-correo-venta-admin', 'adminNewSale', { orderNumber: 'B-2026-62934C', customerName: 'Marta Ruiz', customerEmail: 'marta@ejemplo.com',
      items: items.map((i) => ({ ...i, isExclusive: false })), totalCents: 7498, currency: 'eur', adminUrl: '#' }],
    ['55-correo-reembolso', 'orderRefunded', { name: 'Marta Ruiz', orderNumber: 'B-2026-62934C', items, totalCents: 7498, currency: 'eur', couldNotFulfill: false, contactUrl: '#' }],
    ['56-correo-contacto', 'contactAdminNotification', { name: 'Laura M.', email: 'laura@ejemplo.com', subject: 'Grabar tres temas en el estudio',
      message: '¡Hola! Quiero grabar tres canciones en el estudio. ¿Qué fechas tenéis libres este mes?', service: 'Estudio · Emergente', replyContact: '@laura.music', adminUrl: '#' }],
  ];
  const page = await browser.newPage({ viewport: { width: 680, height: 600 } });
  for (const [file, tpl, data] of emails) {
    const r = renderEmail(tpl, brand, data);
    await page.setContent(r.html, { waitUntil: 'load' });
    await shot(page, file, { full: true });
  }
  await page.close();
}

// ── Visitante y cliente ──
let grantId = '';
{
  const ctx = await browser.newContext(desk);
  await ctx.addInitScript(() => sessionStorage.removeItem('react-router-scroll-positions')); // cada captura empieza arriba
  const page = await ctx.newPage();
  await page.goto(WEB);
  await shot(page, '01-inicio');
  await scrollTo(page, 'Beats destacados');
  await shot(page, '01b-inicio-destacados');
  await scrollTo(page, 'Productos digitales', 140);
  await shot(page, '01c-inicio-beats');
  await page.goto(`${WEB}/servicios-online`);
  await shot(page, '40-servicios-online');
  await scrollTo(page, 'Plantilla vocal personalizada para FL Studio', 120);
  await shot(page, '40b-servicios-online-lista');
  await page.goto(`${WEB}/estudio`);
  await shot(page, '41-estudio');
  await scrollTo(page, 'Express', 120);
  await shot(page, '41b-estudio-paquetes');
  await page.goto(`${WEB}/productos`);
  await shot(page, '42-productos');
  await page.goto(`${WEB}/productos/drumkit-mpr-vol-1`);
  await shot(page, '43-producto');
  await page.goto(`${WEB}/contacto?servicio=emergente`);
  await page.getByLabel(/Nombre/).fill('Laura M.');
  await page.getByLabel(/^Correo/).fill('laura@ejemplo.com');
  await shot(page, '44-contacto-servicio');
  await page.goto(`${WEB}/beats`);
  await shot(page, '02-catalogo');
  await page.goto(`${WEB}/beats?bpmMin=85&bpmMax=110&sort=popular`);
  await shot(page, '02b-catalogo-filtros');
  await page.goto(`${WEB}/beats/golden-hour`);
  await shot(page, '03-ficha');
  await scrollTo(page, '#licencias');
  await shot(page, '04-ficha-licencias');
  await page.getByText('Condiciones completas').first().click();
  await page.waitForTimeout(300);
  await shot(page, '04b-ficha-condiciones');
  await page.goto(`${WEB}/beats`);
  await page.getByRole('button', { name: /Reproducir/ }).first().click();
  await page.waitForTimeout(2500);
  await shot(page, '05-reproductor', { clip: { x: 0, y: 900 - 110, width: 1440, height: 110 } });
  await shot(page, '05b-catalogo-sonando');
  await page.goto(`${WEB}/licencias`);
  await shot(page, '06-licencias');
  await page.goto(`${WEB}/sobre-nosotros`);
  await shot(page, '06b-sobre-nosotros');
  await page.goto(`${WEB}/contacto`);
  await shot(page, '07-contacto');
  await page.goto(`${WEB}/entrar`);
  await shot(page, '08-entrar');
  await page.goto(`${WEB}/recuperar-contrasena`);
  await page.getByLabel(/Correo/).fill('marta@ejemplo.com');
  await shot(page, '08b-recuperar');
  await page.goto(`${WEB}/registro`);
  await page.getByLabel(/Nombre/).fill('Marta Ruiz');
  await page.getByLabel(/Correo/).fill('marta@ejemplo.com');
  await page.getByLabel(/Contraseña/).fill('Marta-ejemplo-2026!');
  await shot(page, '09-registro');
  await page.getByRole('button', { name: /Crear cuenta/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/registro'));
  await page.goto(`${WEB}/carrito`);
  await shot(page, '10a-carrito-vacio');
  await page.goto(`${WEB}/beats/neon-drift`);
  await page.getByRole('button', { name: 'Añadir al carrito' }).nth(1).click();
  await page.waitForTimeout(300);
  await scrollTo(page, '#licencias');
  await shot(page, '10b-anadido');
  await page.goto(`${WEB}/productos/drumkit-mpr-vol-1`);
  await page.getByRole('button', { name: 'Añadir al carrito' }).first().click();
  await page.waitForTimeout(300);
  await page.goto(`${WEB}/carrito`);
  await shot(page, '10-carrito');

  for (const [n, e] of [['Carlos Vega', 'carlos@ejemplo.com'], ['Lucía Gómez', 'lucia@ejemplo.com']] as const) {
    await db.execute({ sql: 'INSERT INTO users (id, email, password_hash, name, role, email_verified_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [randomUUID(), e, await hashPassword('Ejemplo-2026-cliente!'), n, 'customer', new Date().toISOString()] });
  }
  await pay('carlos@ejemplo.com', [await beatItem('ritual', 'exclusive')], 70);
  await pay('lucia@ejemplo.com', [await beatItem('calor', 'unlimited'), await productItem('plantilla-vocal-rnb')], 30);
  await pay('carlos@ejemplo.com', [await productItem('drumkit-mpr-vol-1')], 20);
  await pay('marta@ejemplo.com', [await beatItem('calor', 'basic')], 3);
  const last = await pay('marta@ejemplo.com', [await beatItem('golden-hour', 'premium'), await productItem('drumkit-mpr-vol-1')], 0);

  await page.goto(`${WEB}/compra/completada?pedido=${last}`);
  await page.waitForTimeout(1500);
  await shot(page, '11-compra-completada');
  await page.goto(`${WEB}/cuenta`);
  await shot(page, '12-cuenta-licencias');
  await page.getByText('Condiciones de uso').first().click().catch(() => undefined);
  await page.waitForTimeout(300);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  await shot(page, '12b-cuenta-producto', { full: true });
  await page.goto(`${WEB}/cuenta?tab=pedidos`);
  await shot(page, '13-cuenta-pedidos');
  await page.goto(`${WEB}/cuenta?tab=perfil`);
  await shot(page, '14-cuenta-perfil');
  await scrollTo(page, 'Contraseña', 120);
  await shot(page, '14b-cuenta-contrasena');
  await page.goto(`${WEB}/beats/ritual`);
  await shot(page, '15-vendido-exclusiva');
  // Contrato de licencia (PDF real generado por la API)
  const lic = await (await page.request.get(`${WEB}/api/v1/account/licenses`)).json();
  const beatGrant = (lic.licenses ?? lic.items ?? []).find((g: { kind?: string }) => g.kind !== 'product');
  grantId = beatGrant?.id ?? '';
  if (grantId) {
    const pdf = await page.request.get(`${WEB}/api/v1/downloads/${grantId}/pdf`);
    writeFileSync(join(OUT, 'contrato.pdf'), await pdf.body());
    console.log('📄 contrato', pdf.status());
  }
  await ctx.close();
}

// ── Móvil ──
{
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'es-ES' });
  await ctx.addInitScript(() => sessionStorage.removeItem('react-router-scroll-positions')); // cada captura empieza arriba
  const page = await ctx.newPage();
  await page.goto(WEB);
  await shot(page, '16-movil-inicio');
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await shot(page, '18-movil-menu');
  await page.goto(`${WEB}/beats/golden-hour`);
  await shot(page, '17-movil-ficha');
  await page.goto(`${WEB}/beats`);
  await shot(page, '19-movil-catalogo');
  await page.goto(`${WEB}/estudio`);
  await shot(page, '19b-movil-estudio');
  await ctx.close();
}

// ── Administrador ──
{
  await sleep(3000);
  await db.execute("UPDATE email_log SET status = 'sent', attempts = 1, last_error = NULL, next_attempt_at = NULL, sent_at = created_at");
  const ctx = await browser.newContext(desk);
  await ctx.addInitScript(() => sessionStorage.removeItem('react-router-scroll-positions')); // cada captura empieza arriba
  const page = await ctx.newPage();
  await page.goto(`${WEB}/entrar`);
  await page.getByLabel(/Correo/).fill('admin@ejemplo.com');
  await page.getByLabel(/Contraseña/).fill('Manual-2026-admin!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/admin$/);
  await shot(page, '20-panel-resumen');
  await page.goto(`${WEB}/admin/beats`);
  await shot(page, '21-panel-beats');
  await page.goto(`${WEB}/admin/beats/nuevo`);
  await shot(page, '22-panel-beat-nuevo');
  await page.getByLabel(/Título/).fill('Medianoche');
  await page.getByLabel(/BPM/).fill('128');
  await page.getByRole('button', { name: 'Crear borrador' }).click();
  await page.waitForURL(/\/admin\/beats\/[0-9a-f-]{36}$/);
  await shot(page, '22b-panel-borrador');
  const gh = String((await one("SELECT id FROM beats WHERE slug = 'golden-hour'")).id);
  await page.goto(`${WEB}/admin/beats/${gh}`);
  await shot(page, '23-panel-beat-editor');
  await scrollTo(page, 'Licencias y precios', 32);
  await shot(page, '23b-panel-beat-editor');
  const ritual = String((await one("SELECT id FROM beats WHERE slug = 'ritual'")).id);
  await page.goto(`${WEB}/admin/beats/${ritual}`);
  await shot(page, '24-panel-beat-exclusiva');
  await page.goto(`${WEB}/admin/ventas`);
  await shot(page, '25-panel-ventas');
  await page.getByRole('link', { name: /B-2026/ }).first().click();
  await shot(page, '26-panel-venta');
  await page.getByRole('button', { name: 'Reembolsar' }).first().click();
  await shot(page, '27-panel-reembolso');
  await page.keyboard.press('Escape');
  await page.goto(`${WEB}/admin/licencias`);
  await shot(page, '28-panel-licencias');
  await page.getByRole('button', { name: /Editar/ }).nth(1).click();
  await page.waitForTimeout(400);
  await shot(page, '28b-panel-licencia-editar');
  await page.keyboard.press('Escape');
  await page.goto(`${WEB}/admin/servicios`);
  await shot(page, '45-panel-servicios');
  await page.getByRole('button', { name: /^Editar$/ }).first().click();
  await page.waitForTimeout(400);
  await shot(page, '45b-panel-servicio-editar');
  await page.goto(`${WEB}/admin/servicios`);
  await page.getByRole('button', { name: /textos/i }).first().click().catch(() => undefined);
  await page.waitForTimeout(400);
  await shot(page, '45c-panel-servicios-textos');
  await page.goto(`${WEB}/admin/productos`);
  await shot(page, '46-panel-productos');
  const dk = String((await one("SELECT id FROM products WHERE slug = 'drumkit-mpr-vol-1'")).id);
  await page.goto(`${WEB}/admin/productos/${dk}`);
  await shot(page, '47-panel-producto-editor');
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 820);
  await shot(page, '47b-panel-producto-editor');
  await page.goto(`${WEB}/admin/productos/nuevo`);
  await shot(page, '47c-panel-producto-nuevo');
  await page.goto(`${WEB}/admin/generos`);
  await shot(page, '29-panel-generos');
  await page.goto(`${WEB}/admin/mensajes`);
  await shot(page, '30-panel-mensajes');
  await page.getByRole('link', { name: /Laura/ }).first().click().catch(async () => page.getByText('Grabar tres temas en el estudio').first().click());
  await shot(page, '30b-panel-mensaje');
  await page.goto(`${WEB}/admin/usuarios`);
  await shot(page, '31-panel-usuarios');
  await page.goto(`${WEB}/admin/correos`);
  await shot(page, '32-panel-correos');
  await page.goto(`${WEB}/admin/ajustes`);
  await shot(page, '33-panel-ajustes');
  await scrollTo(page, 'Redes sociales', 32);
  await shot(page, '33b-panel-ajustes');
  await ctx.close();
}
await browser.close();
