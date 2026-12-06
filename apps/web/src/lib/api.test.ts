import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage, toQueryString } from './api';

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number, body?: unknown) =>
  vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('toQueryString', () => {
  it('omite vacíos, null, undefined y false', () => {
    expect(toQueryString({ q: 'trap dark', page: 2, a: '', b: null, c: undefined, d: false, e: true })).toBe('?q=trap+dark&page=2&e=true');
    expect(toQueryString({})).toBe('');
  });
});

describe('cliente de la API', () => {
  it('envía la cookie, la cabecera anti-CSRF y JSON', async () => {
    const fetch = reply(200, { ok: true });
    vi.stubGlobal('fetch', fetch);
    await api.post('/contact', { a: 1 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/v1/contact');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-Requested-With']).toBe('fetch');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('devuelve undefined en 204', async () => {
    vi.stubGlobal('fetch', reply(204));
    await expect(api.delete('/admin/tags/x')).resolves.toBeUndefined();
  });

  it('convierte la respuesta de error en ApiError con errores de campo', async () => {
    vi.stubGlobal(
      'fetch',
      reply(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Datos no válidos',
          requestId: 'req-1',
          details: [
            { path: 'email', message: 'Correo no válido' },
            { path: 'email', message: 'segundo mensaje, se ignora' },
          ],
        },
      }),
    );
    const err = await api.post('/auth/register', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const e = err as ApiError;
    expect([e.status, e.code, e.message, e.requestId]).toEqual([400, 'VALIDATION_ERROR', 'Datos no válidos', 'req-1']);
    expect(e.fieldErrors).toEqual({ email: 'Correo no válido' });
    expect(errorMessage(e)).toBe('Datos no válidos');
  });

  it('distingue los fallos de red', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = (await api.get('/auth/me').catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('NETWORK_ERROR');
  });

  it('mensaje genérico para errores que no vienen de la API', () => {
    expect(errorMessage(new Error('x'))).toMatch(/inesperado/);
  });
});
