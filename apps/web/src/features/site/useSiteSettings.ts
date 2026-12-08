import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SITE_NAME, type SiteSettings } from '@beats/shared';
import { api } from '../../lib/api';

export function useSiteSettings() {
  return useQuery({
    queryKey: ['site-settings'],
    queryFn: () => api.get<{ settings: SiteSettings }>('/site/settings').then((r) => r.settings),
    staleTime: 10 * 60_000,
  });
}

export function useSiteName() {
  return useSiteSettings().data?.producerName ?? DEFAULT_SITE_NAME;
}
