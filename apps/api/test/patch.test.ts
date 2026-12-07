import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, createUser, setupTestApp, type TestApp } from './helpers.js';

/**
 * Regresión: con `.partial()`, Zod aplicaba los `.default()` a los campos no enviados y una edición parcial
 * devolvía el resto de campos a sus valores por defecto. `parsePatch` solo deja pasar lo enviado.
 */
let t: TestApp;
let admin: Awaited<ReturnType<typeof createUser>>['client'];
beforeAll(async () => {
  t = await setupTestApp();
  admin = (await createUser(t, 'admin')).client;
});
afterAll(() => t.close());

describe('las actualizaciones parciales solo cambian lo enviado', () => {
  it('licencia: cambiar el nombre conserva descripción, límites, orden y estado', async () => {
    const [basic] = (await admin.get('/api/v1/admin/licenses')).body.items;
    await admin.patch(`/api/v1/admin/licenses/${basic.id}`, { isActive: false });
    const res = await admin.patch(`/api/v1/admin/licenses/${basic.id}`, { name: 'Basic renombrada' });
    expect(res.status).toBe(200);
    expect(res.body.license).toMatchObject({
      name: 'Basic renombrada',
      description: basic.description,
      maxStreams: basic.maxStreams,
      sortOrder: basic.sortOrder,
      isActive: false,
    });
  });

  it('beat: cambiar el título conserva género, tonalidad, descripción y destacado', async () => {
    const [genre] = (await admin.get('/api/v1/admin/genres')).body.items;
    const created = await admin.post('/api/v1/admin/beats', {
      title: 'Original', bpm: 90, genreId: genre.id, keyRoot: 'A', keyMode: 'minor', description: 'Texto', isFeatured: true,
    });
    const res = await admin.patch(`/api/v1/admin/beats/${created.body.beat.id}`, { title: 'Renombrado' });
    expect(res.status).toBe(200);
    expect(res.body.beat.beat ?? res.body.beat).toMatchObject({
      title: 'Renombrado', genreId: genre.id, keyRoot: 'A', keyMode: 'minor', description: 'Texto', isFeatured: true,
    });
  });

  it('género: renombrar conserva su orden', async () => {
    const genres = (await admin.get('/api/v1/admin/genres')).body.items;
    const g = genres.find((x: { sortOrder: number }) => x.sortOrder > 0);
    const res = await admin.patch(`/api/v1/admin/genres/${g.id}`, { name: 'Género renombrado' });
    expect(res.status).toBe(200);
    expect(res.body.genre).toMatchObject({ name: 'Género renombrado', sortOrder: g.sortOrder });
  });

  it('ajustes: guardar un campo no vacía los demás', async () => {
    await admin.put('/api/v1/admin/settings', { producerName: 'MPR Beats', instagramUrl: 'https://instagram.com/mpr' });
    await admin.put('/api/v1/admin/settings', { contactCtaTitle: 'Hablemos' });
    const s = (await client(t.app).get('/api/v1/site/settings')).body.settings;
    expect(s).toMatchObject({ producerName: 'MPR Beats', instagramUrl: 'https://instagram.com/mpr', contactCtaTitle: 'Hablemos' });
    expect(s.servicesStudioIntro).toContain('Palma de Mallorca');
  });
});
