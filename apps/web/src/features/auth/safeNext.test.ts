import { describe, expect, it } from 'vitest';
import { safeNext } from './session';

describe('safeNext (redirección tras entrar)', () => {
  it('acepta rutas internas', () => {
    expect(safeNext('/carrito', '/cuenta')).toBe('/carrito');
    expect(safeNext('/beats?genre=trap#x', '/cuenta')).toBe('/beats?genre=trap#x');
  });
  it('rechaza todo lo que pueda salir del sitio', () => {
    for (const bad of [null, '', 'https://evil.com', '//evil.com', '/\\evil.com', '/foo\\bar', 'javascript:alert(1)', '/a\nb']) {
      expect(safeNext(bad, '/cuenta')).toBe('/cuenta');
    }
  });
});
