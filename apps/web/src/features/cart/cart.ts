import { useSyncExternalStore } from 'react';
import { CART_MAX_ITEMS, type CartItem } from '@beats/shared';

/**
 * Carrito en localStorage (D-10: varios beats, una licencia por beat). Solo guarda identificadores:
 * títulos, precios y disponibilidad se piden siempre al servidor (`/checkout/quote`), así nunca se muestra
 * ni se cobra un precio desactualizado. Se sincroniza entre pestañas con el evento `storage`.
 */
const KEY = 'beats.cart.v1';
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;

function read(): CartItem[] {
  if (cache) return cache;
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    parsed = [];
  }
  cache = (Array.isArray(parsed) ? parsed : [])
    .filter((i): i is CartItem => !!i && typeof i.beatId === 'string' && typeof i.licenseId === 'string')
    .slice(0, CART_MAX_ITEMS);
  return cache;
}

function write(items: CartItem[]) {
  cache = items;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Modo privado o cuota llena: el carrito funciona igualmente durante la visita.
  }
  listeners.forEach((l) => l());
}

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  cache = null;
  listeners.forEach((l) => l());
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const cart = {
  items: read,
  /** Añade el beat o cambia su licencia. Devuelve false si el carrito está lleno. */
  set(beatId: string, licenseId: string) {
    const items = read();
    if (items.some((i) => i.beatId === beatId)) {
      write(items.map((i) => (i.beatId === beatId ? { beatId, licenseId } : i)));
      return true;
    }
    if (items.length >= CART_MAX_ITEMS) return false;
    write([...items, { beatId, licenseId }]);
    return true;
  },
  remove: (beatIds: string[]) => write(read().filter((i) => !beatIds.includes(i.beatId))),
};

export function useCart() {
  const items = useSyncExternalStore(subscribe, read);
  return {
    items,
    count: items.length,
    licenseFor: (beatId: string) => items.find((i) => i.beatId === beatId)?.licenseId ?? null,
  };
}
