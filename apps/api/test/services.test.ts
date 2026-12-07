import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ServiceDTO } from '@beats/shared';
import { client, createUser, setupTestApp, type TestApp } from './helpers.js';

let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>['client'];
beforeAll(async () => {
  t = await setupTestApp();
  admin = (await createUser(t, 'admin')).client;
});
afterAll(() => t.close());

const listAdmin = async () => (await admin.get('/api/v1/admin/services')).body.items as ServiceDTO[];

describe('servicios: carga inicial (contenido del cliente)', () => {
  it('trae los 9 servicios en su orden, con sus precios y textos de las páginas', async () => {
    const res = await client(t.app).get('/api/v1/services');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    const items = res.body.items as ServiceDTO[];
    expect(items.map((s) => s.slug)).toEqual([
      'mezcla-y-master-online', 'master-online', 'plantilla-vocal-personalizada', 'ep-album', 'beats-personalizados',
      'express', 'doble', 'emergente', 'horas-adicionales',
    ]);
    expect(items.find((s) => s.slug === 'mezcla-y-master-online')).toMatchObject({ category: 'online', priceCents: 5000, priceLabel: 'por canción' });
    expect(items.find((s) => s.slug === 'ep-album')).toMatchObject({ priceCents: null, priceLabel: 'Presupuesto personalizado' });
    expect(items.find((s) => s.slug === 'express')).toMatchObject({ category: 'studio', subtitle: '1 canción completa', priceCents: 7000 });

    const studio = (await client(t.app).get('/api/v1/services?category=studio')).body.items as ServiceDTO[];
    expect(studio.map((s) => s.slug)).toEqual(['express', 'doble', 'emergente', 'horas-adicionales']);

    const settings = (await client(t.app).get('/api/v1/site/settings')).body.settings;
    expect(settings.contactCtaTitle).toBe('¿Tienes un proyecto en mente?');
    expect(settings.servicesStudioIntro).toContain('Palma de Mallorca');
    expect(settings.servicesOnlineInfo.split('\n')).toHaveLength(5);
  });

  it('ficha por slug; los inactivos no son públicos', async () => {
    expect((await client(t.app).get('/api/v1/services/master-online')).body.service.title).toBe('Master online');
    expect((await client(t.app).get('/api/v1/services/no-existe')).status).toBe(404);
    expect((await client(t.app).get('/api/v1/services/No_Valido')).status).toBe(400);
  });
});

describe('servicios: panel', () => {
  it('solo el administrador gestiona los servicios', async () => {
    expect((await client(t.app).get('/api/v1/admin/services')).status).toBe(401);
    const customer = (await createUser(t, 'customer')).client;
    expect((await customer.post('/api/v1/admin/services', { category: 'online', title: 'X', priceLabel: 'Consultar' })).status).toBe(403);
  });

  it('crea al final de su categoría con slug único y exige texto si no hay precio', async () => {
    const noPrice = await admin.post('/api/v1/admin/services', { category: 'online', title: 'Grabación remota' });
    expect(noPrice.status).toBe(400);
    expect(noPrice.body.error.details).toEqual([{ path: 'priceLabel', message: expect.stringContaining('Consultar') }]);

    const res = await admin.post('/api/v1/admin/services', { category: 'online', title: 'Master online', priceCents: 4000 });
    expect(res.status).toBe(201);
    expect(res.body.service).toMatchObject({ slug: 'master-online-2', isActive: true, priceLabel: '' });
    const online = (await listAdmin()).filter((s) => s.category === 'online');
    expect(online.at(-1)!.id).toBe(res.body.service.id);
  });

  it('edita, desactiva (deja de ser público) y cambiar de categoría lo lleva al final', async () => {
    const svc = (await listAdmin()).find((s) => s.slug === 'master-online-2')!;
    const off = await admin.patch(`/api/v1/admin/services/${svc.id}`, { isActive: false, summary: 'Resumen\n\nnuevo' });
    expect(off.body.service).toMatchObject({ isActive: false, summary: 'Resumen\n\nnuevo' });
    expect((await client(t.app).get('/api/v1/services/master-online-2')).status).toBe(404);
    // Quitar el precio sin texto alternativo no se permite.
    expect((await admin.patch(`/api/v1/admin/services/${svc.id}`, { priceCents: null })).status).toBe(400);

    const moved = await admin.patch(`/api/v1/admin/services/${svc.id}`, { category: 'studio' });
    const studio = (await listAdmin()).filter((s) => s.category === 'studio');
    expect(studio.at(-1)!.id).toBe(svc.id);
    expect(moved.body.service.sortOrder).toBeGreaterThan(studio.at(-2)!.sortOrder);
  });

  it('reordena una categoría completa y rechaza órdenes incompletos o mezclados', async () => {
    const studio = (await listAdmin()).filter((s) => s.category === 'studio');
    const reversed = studio.map((s) => s.id).reverse();
    const res = await admin.put('/api/v1/admin/services/order', { ids: reversed });
    expect(res.status).toBe(200);
    expect((res.body.items as ServiceDTO[]).filter((s) => s.category === 'studio').map((s) => s.id)).toEqual(reversed);

    expect((await admin.put('/api/v1/admin/services/order', { ids: reversed.slice(1) })).status).toBe(400);
    const online = (await listAdmin()).find((s) => s.category === 'online')!;
    expect((await admin.put('/api/v1/admin/services/order', { ids: [...reversed.slice(1), online.id] })).status).toBe(400);
    expect((await admin.put('/api/v1/admin/services/order', { ids: [reversed[0], reversed[0]] })).status).toBe(400);
  });
});

describe('contacto con servicio', () => {
  const msg = { name: 'Lucía Gómez', email: 'lucia@test.dev', subject: 'Quiero grabar', message: 'Hola, quiero grabar dos canciones en marzo.' };

  it('guarda el servicio (con copia del nombre) y el contacto alternativo; el correo al admin los muestra', async () => {
    const doble = (await listAdmin()).find((s) => s.slug === 'doble')!;
    const res = await client(t.app).post('/api/v1/contact', { ...msg, serviceId: doble.id, replyContact: '@lucia.music' });
    expect(res.status).toBe(202);
    await t.settle();
    const toAdmin = t.mail.sent.find((m) => m.to === 'admin-inbox@test.dev' && m.subject.includes('Quiero grabar'));
    expect(toAdmin?.subject).toBe('[Contacto · Doble] Quiero grabar');
    expect(toAdmin?.html).toContain('@lucia.music');
    expect(t.mail.sent.find((m) => m.to === msg.email)?.text).toContain('Servicio: Doble');

    const list = (await admin.get(`/api/v1/admin/messages?serviceId=${doble.id}`)).body;
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ serviceId: doble.id, serviceTitle: 'Doble', replyContact: '@lucia.music' });
  });

  it('un servicio que ya no existe no impide enviar el mensaje; borrar un servicio conserva el nombre en los mensajes', async () => {
    const unknown = await client(t.app).post('/api/v1/contact', { ...msg, subject: 'Sin servicio', serviceId: '01938000-0000-7000-8000-00000000ffff' });
    expect(unknown.status).toBe(202);
    const doble = (await listAdmin()).find((s) => s.slug === 'doble')!;
    expect((await admin.delete(`/api/v1/admin/services/${doble.id}`)).status).toBe(204);
    expect((await admin.delete(`/api/v1/admin/services/${doble.id}`)).status).toBe(404);
    const items = (await admin.get('/api/v1/admin/messages')).body.items as { subject: string; serviceId: string | null; serviceTitle: string | null }[];
    expect(items.find((m) => m.subject === 'Sin servicio')).toMatchObject({ serviceId: null, serviceTitle: null });
    expect(items.find((m) => m.subject === 'Quiero grabar')).toMatchObject({ serviceId: null, serviceTitle: 'Doble' });
  });
});
