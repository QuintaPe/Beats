import { useQuery } from '@tanstack/react-query';
import type { ProductDTO } from '@beats/shared';
import { api } from '../../lib/api';

/** Productos publicados (Fase 9). El panel invalida `['products']` al editar. */
export const useProducts = () =>
  useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => api.get<{ items: ProductDTO[] }>('/products').then((r) => r.items),
    staleTime: 60_000,
  });

export const useProduct = (slug: string) =>
  useQuery({
    queryKey: ['products', 'detail', slug],
    queryFn: () => api.get<{ product: ProductDTO }>(`/products/${encodeURIComponent(slug)}`).then((r) => r.product),
    enabled: !!slug,
  });
