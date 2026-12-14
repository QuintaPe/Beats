import { useMemo } from 'react';
import { useCatalog, useFeatured } from './api';

/**
 * Fila de 4 portadas (portada y Sobre nosotros): los beats destacados y, si son menos, se completa con los más
 * recientes. Comparte consultas con el resto de la web (misma caché).
 */
export function useBeatShelf(size = 4) {
  const featured = useFeatured();
  const latest = useCatalog({ pageSize: 8 });
  const beats = useMemo(() => {
    const picked = [...(featured.data ?? [])];
    for (const b of latest.data?.items ?? []) {
      if (picked.length >= size) break;
      if (!picked.some((p) => p.id === b.id)) picked.push(b);
    }
    return picked.slice(0, size);
  }, [featured.data, latest.data, size]);
  return { beats, isPending: featured.isPending || latest.isPending, featured };
}
