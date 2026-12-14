import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

/** Estado de listados del panel (página y filtros) en la URL, para que sobreviva a recargas y al botón atrás. */
export function useListParams<K extends string>(keys: readonly K[]) {
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const filters = Object.fromEntries(keys.map((k) => [k, sp.get(k) || undefined])) as Record<K, string | undefined>;
  const set = (changes: Partial<Record<K | 'page', string | number | undefined>>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || v === '' || (k === 'page' && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in changes)) next.delete('page');
    setSp(next, { replace: true });
  };
  return { page, filters, set };
}

/** Buscador de un listado: el texto escrito pasa a `?q=` 300 ms después de dejar de escribir. */
export function useListSearch(q: string | undefined, set: (changes: { q: string }) => void) {
  const [search, setSearch] = useState(q ?? '');
  useEffect(() => {
    const t = setTimeout(() => {
      if ((q ?? '') !== search.trim()) set({ q: search.trim() });
    }, 300);
    return () => clearTimeout(t);
    // Solo debe reaccionar al texto escrito.
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  return [search, setSearch] as const;
}
