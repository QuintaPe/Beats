import { useSyncExternalStore } from 'react';
import { CART_MAX_ITEMS, type CartItem } from '@beats/shared';

/**
 * Carrito en localStorage (D-10: varios beats, una licencia por beat; ADR-0014: también productos digitales, uno de
 * cada). Solo guarda identificadores: títulos, precios y disponibilidad se piden siempre al servidor
 * (`/checkout/quote`), así nunca se muestra ni se cobra un precio desactualizado. Se sincroniza entre pestañas con el
 * evento `storage`.
 */
const KEY = 'beats.cart.v1';
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;

/** Identificador de una línea del carrito (un beat o un producto aparece como mucho una vez). */
export const cartKey = (i: { kind: 'beat' | 'product'; beatId?: string | null; productId?: string | null }) =>
  i.kind === 'product' ? `product:${i.productId}` : `beat:${i.beatId}`;

/** Valida una línea guardada; las de antes de los productos no llevan `kind` y son beats. */
function normalize(raw: unknown): CartItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const i = raw as Record<string, unknown>;
  if (i.kind === 'product') return typeof i.productId === 'string' ? { kind: 'product', productId: i.productId } : null;
  if ((i.kind === undefined || i.kind === 'beat') && typeof i.beatId === 'string' && typeof i.licenseId === 'string') {
    return { kind: 'beat', beatId: i.beatId, licenseId: i.licenseId };
  }
  return null;
}

function read(): CartItem[] {
  if (cache) return cache;
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    parsed = [];
  }
  cache = (Array.isArray(parsed) ? parsed : [])
    .map(normalize)
    .filter((i): i is CartItem => i !== null)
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

/** Añade la línea o, si ya está (mismo beat), la sustituye. Devuelve false si el carrito está lleno. */
function put(item: CartItem) {
  const items = read();
  const key = cartKey(item);
  if (items.some((i) => cartKey(i) === key)) {
    write(items.map((i) => (cartKey(i) === key ? item : i)));
    return true;
  }
  if (items.length >= CART_MAX_ITEMS) return false;
  write([...items, item]);
  return true;
}

export const cart = {
  items: read,
  /** Añade el beat o cambia su licencia. Devuelve false si el carrito está lleno. */
  set: (beatId: string, licenseId: string) => put({ kind: 'beat', beatId, licenseId }),
  /** Añade un producto digital. Devuelve false si el carrito está lleno. */
  addProduct: (productId: string) => put({ kind: 'product', productId }),
  /** Quita líneas por su `cartKey`. */
  remove: (keys: string[]) => write(read().filter((i) => !keys.includes(cartKey(i)))),
};

export function useCart() {
  const items = useSyncExternalStore(subscribe, read);
  return {
    items,
    count: items.length,
    licenseFor: (beatId: string) =>
      items.find((i): i is Extract<CartItem, { kind: 'beat' }> => i.kind === 'beat' && i.beatId === beatId)?.licenseId ?? null,
    hasProduct: (productId: string) => items.some((i) => i.kind === 'product' && i.productId === productId),
  };
}
