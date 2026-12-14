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

/** Redes configuradas en Ajustes, en orden fijo, solo las que tienen URL. */
export function socialLinks(settings: SiteSettings | undefined): [label: string, url: string][] {
  const all: [string, string | undefined][] = [
    ['Instagram', settings?.instagramUrl],
    ['YouTube', settings?.youtubeUrl],
    ['Spotify', settings?.spotifyUrl],
    ['SoundCloud', settings?.soundcloudUrl],
    ['TikTok', settings?.tiktokUrl],
  ];
  return all.filter((x): x is [string, string] => !!x[1]);
}
