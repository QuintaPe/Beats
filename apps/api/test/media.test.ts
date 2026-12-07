import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7 } from '../src/lib/crypto.js';
import { signingWindow } from '../src/modules/media/media.js';
import { setupTestApp, type TestApp } from './helpers.js';

let t: TestApp;
const asset = async (bucket: 'public' | 'private', key: string, status = 'ready') =>
  t.db.execute({
    sql: `INSERT INTO media_assets (id, storage_bucket, storage_key, kind, mime_type, size_bytes, status)
          VALUES (?, ?, ?, ?, 'image/png', 10, ?)`,
    args: [uuidv7(), bucket, key, bucket === 'public' ? 'cover' : 'audio', status],
  });

beforeAll(async () => {
  t = await setupTestApp();
  await asset('public', 'cover/2026/portada.png');
  await asset('public', 'cover/2026/pendiente.png', 'pending');
  await asset('private', 'audio/2026/original.wav');
});
afterAll(() => t.close());

describe('/media: portadas y previews sin bucket público (ADR-0013)', () => {
  it('redirige a una URL firmada cacheable de un objeto público', async () => {
    const res = await request(t.app).get('/media/cover/2026/portada.png');
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^http:\/\/s3\.test\/public\/cover\/2026\/portada\.png\?signature=view/);
    expect(res.headers['cache-control']).toMatch(/^public, max-age=\d+$/);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    // Misma URL durante la ventana: el navegador puede cachearla.
    const again = await request(t.app).get('/media/cover/2026/portada.png');
    expect(again.headers.location).toBe(res.headers.location);
  });

  it('nunca sirve originales privados, objetos pendientes ni claves desconocidas o manipuladas', async () => {
    for (const path of [
      '/media/audio/2026/original.wav',
      '/media/cover/2026/pendiente.png',
      '/media/cover/2026/no-existe.png',
      '/media/cover/../audio/2026/original.wav',
      '/media/cover%2F..%2Faudio%2F2026%2Foriginal.wav',
    ]) {
      const res = await request(t.app).get(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.location, path).toBeUndefined();
    }
  });

  it('ventana de firma: URL estable durante la hora y válida al menos una hora más', () => {
    const h = Date.UTC(2026, 11, 7, 10, 0, 0);
    const a = signingWindow(h + 5 * 60_000);
    const b = signingWindow(h + 55 * 60_000);
    expect(a.signingDate).toEqual(b.signingDate);
    expect(a.maxAge).toBe(55 * 60);
    expect(b.maxAge).toBe(5 * 60);
    expect(signingWindow(h + 3599_500).maxAge).toBe(60);
    expect(a.expiresIn).toBe(7200);
  });
});
