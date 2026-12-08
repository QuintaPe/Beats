import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_MAX_ITEMS } from '@beats/shared';

const KEY = 'beats.cart.v1';
const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

// El módulo guarda una caché: se recarga en cada test para partir de localStorage.
async function load() {
  vi.resetModules();
  return import('./cart');
}

beforeEach(() => localStorage.clear());

describe('carrito', () => {
  it('añade, cambia la licencia de un beat (una por beat) y quita', async () => {
    const { cart } = await load();
    cart.set(id(1), id(100));
    cart.set(id(2), id(100));
    cart.set(id(1), id(200));
    expect(cart.items()).toEqual([
      { kind: 'beat', beatId: id(1), licenseId: id(200) },
      { kind: 'beat', beatId: id(2), licenseId: id(100) },
    ]);
    cart.remove([`beat:${id(1)}`]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ kind: 'beat', beatId: id(2), licenseId: id(100) }]);
  });

  it('mezcla productos y beats; cada producto, una vez', async () => {
    const { cart, cartKey } = await load();
    cart.set(id(1), id(100));
    cart.addProduct(id(50));
    cart.addProduct(id(50));
    expect(cart.items()).toEqual([
      { kind: 'beat', beatId: id(1), licenseId: id(100) },
      { kind: 'product', productId: id(50) },
    ]);
    expect(cart.items().map(cartKey)).toEqual([`beat:${id(1)}`, `product:${id(50)}`]);
    cart.remove([`product:${id(50)}`]);
    expect(cart.items()).toHaveLength(1);
  });

  it(`no admite más de ${CART_MAX_ITEMS} beats`, async () => {
    const { cart } = await load();
    for (let i = 0; i < CART_MAX_ITEMS; i++) expect(cart.set(id(i), id(100))).toBe(true);
    expect(cart.set(id(999), id(100))).toBe(false);
    // Cambiar la licencia de uno ya presente sí se permite.
    expect(cart.set(id(0), id(200))).toBe(true);
  });

  it('ignora datos corruptos en localStorage', async () => {
    // Las líneas guardadas antes de los productos no llevan «kind»: se leen como beats.
    localStorage.setItem(KEY, '[{"beatId":1},"x",{"beatId":"a","licenseId":"b"},{"kind":"product"},{"kind":"product","productId":"p"},{"kind":"otro","beatId":"c","licenseId":"d"}]');
    const { cart } = await load();
    expect(cart.items()).toEqual([
      { kind: 'beat', beatId: 'a', licenseId: 'b' },
      { kind: 'product', productId: 'p' },
    ]);
    localStorage.setItem(KEY, '{no json');
    const again = await load();
    expect(again.cart.items()).toEqual([]);
  });

  it('el hook se actualiza con cambios de esta pestaña y de otras', async () => {
    const { cart, useCart } = await load();
    const { result } = renderHook(() => useCart());
    expect(result.current.count).toBe(0);
    act(() => void cart.set(id(1), id(100)));
    expect(result.current.licenseFor(id(1))).toBe(id(100));

    act(() => {
      localStorage.setItem(KEY, JSON.stringify([{ beatId: id(5), licenseId: id(300) }]));
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    });
    expect(result.current.items).toEqual([{ kind: 'beat', beatId: id(5), licenseId: id(300) }]);
    act(() => void cart.addProduct(id(9)));
    expect(result.current.hasProduct(id(9))).toBe(true);
  });
});
