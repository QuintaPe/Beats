import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { BeatDetail, BeatListItem, CatalogQuery, GenreDTO, KeyMode, KeyRoot, LicenseDTO, Paginated, TagDTO } from '@beats/shared';
import { api } from '../../lib/api';

export type CatalogParams = Partial<Omit<CatalogQuery, 'availableOnly'>> & { availableOnly?: boolean };

export const catalogKeys = {
  list: (p: CatalogParams) => ['catalog', 'list', p] as const,
  detail: (slug: string) => ['catalog', 'beat', slug] as const,
};

export function useCatalog(params: CatalogParams) {
  return useQuery({
    queryKey: catalogKeys.list(params),
    queryFn: ({ signal }) => api.get<Paginated<BeatListItem>>('/catalog/beats', { ...params }, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useFeatured() {
  return useQuery({
    queryKey: ['catalog', 'featured'],
    queryFn: () => api.get<{ items: BeatListItem[] }>('/catalog/beats/featured').then((r) => r.items),
    staleTime: 60_000,
  });
}

export function useLatest() {
  return useQuery({
    queryKey: ['catalog', 'latest'],
    queryFn: () => api.get<{ items: BeatListItem[] }>('/catalog/beats/latest').then((r) => r.items),
    staleTime: 60_000,
  });
}

export function useBeat(slug: string) {
  return useQuery({
    queryKey: catalogKeys.detail(slug),
    queryFn: () => api.get<{ beat: BeatDetail }>(`/catalog/beats/${encodeURIComponent(slug)}`).then((r) => r.beat),
    // La disponibilidad cambia con las ventas: siempre se revalida al volver a la página.
    staleTime: 0,
  });
}

export function useFilterOptions() {
  const genres = useQuery({
    queryKey: ['catalog', 'genres'],
    queryFn: () => api.get<{ items: (GenreDTO & { beatCount: number })[] }>('/catalog/genres').then((r) => r.items),
    staleTime: 5 * 60_000,
  });
  const keys = useQuery({
    queryKey: ['catalog', 'keys'],
    queryFn: () => api.get<{ items: { keyRoot: KeyRoot; keyMode: KeyMode }[] }>('/catalog/keys').then((r) => r.items),
    staleTime: 5 * 60_000,
  });
  const tags = useQuery({
    queryKey: ['catalog', 'tags'],
    queryFn: () => api.get<{ items: (TagDTO & { beatCount: number })[] }>('/catalog/tags').then((r) => r.items),
    staleTime: 5 * 60_000,
  });
  return { genres: genres.data ?? [], keys: keys.data ?? [], tags: tags.data ?? [] };
}

export function useLicenses() {
  return useQuery({
    queryKey: ['licenses'],
    queryFn: () => api.get<{ items: LicenseDTO[] }>('/licenses').then((r) => r.items),
    staleTime: 10 * 60_000,
  });
}
