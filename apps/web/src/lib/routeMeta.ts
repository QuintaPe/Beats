import type { BeatDetail, SiteSettings } from '@beats/shared';
import { formatKeyLong } from './format';

/**
 * Metadatos SEO de cada ruta pública: única fuente de los textos. Los usan las páginas (componente <Seo>) y la
 * middleware de Vercel que los inyecta en el HTML para buscadores y redes sociales (ADR-0012).
 * Sin dependencias del navegador ni de React: se ejecuta también en el edge.
 */
export interface RouteMeta {
  title: string;
  description?: string;
  /** Ruta canónica (sin dominio). */
  path?: string;
  image?: string | null;
  noindex?: boolean;
  jsonLd?: object;
}

type Brand = Pick<SiteSettings, 'producerName' | 'heroTagline' | 'aboutBody'>;

export const fullTitle = (title: string, siteName?: string) => (siteName && title !== siteName ? `${title} · ${siteName}` : title);

export const homeMeta = (s: Brand): RouteMeta => ({
  title: s.producerName,
  path: '/',
  description: s.heroTagline || `Instrumentales originales de ${s.producerName}. Escucha, elige tu licencia y descarga al instante.`,
});

export const catalogMeta = (): RouteMeta => ({
  title: 'Catálogo de beats',
  path: '/beats',
  description: 'Explora todos los instrumentales: filtra por género, BPM y tonalidad y escucha las previews al instante.',
});

export const licensesMeta = (): RouteMeta => ({
  title: 'Licencias',
  path: '/licencias',
  description: 'Compara las licencias disponibles: archivos incluidos, límites de uso y condiciones completas.',
});

export const aboutMeta = (s: Brand): RouteMeta => ({
  title: 'Sobre nosotros',
  path: '/sobre-nosotros',
  description: s.aboutBody.slice(0, 155) || `Conoce a ${s.producerName}.`,
});

export const contactMeta = (): RouteMeta => ({
  title: 'Contacto',
  path: '/contacto',
  description: 'Escríbenos para beats personalizados, licencias o colaboraciones.',
});

export function beatMeta(beat: BeatDetail, siteName: string, siteUrl: string): RouteMeta {
  const key = formatKeyLong(beat.keyRoot, beat.keyMode);
  const description =
    beat.description?.slice(0, 155) ||
    `${beat.title}: instrumental ${beat.genre?.name ?? ''} a ${beat.bpm} BPM${key ? ` en ${key}` : ''}. Escucha la preview y elige tu licencia.`;
  const prices = beat.licenses.map((l) => l.priceCents);
  return {
    title: `${beat.title} · ${beat.bpm} BPM`,
    path: `/beats/${beat.slug}`,
    description,
    image: beat.coverUrl,
    jsonLd:
      prices.length > 0
        ? {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: beat.title,
            description,
            image: beat.coverUrl ?? undefined,
            url: `${siteUrl}/beats/${beat.slug}`,
            brand: { '@type': 'Brand', name: siteName },
            offers: {
              '@type': 'AggregateOffer',
              priceCurrency: beat.currency.toUpperCase(),
              lowPrice: (Math.min(...prices) / 100).toFixed(2),
              highPrice: (Math.max(...prices) / 100).toFixed(2),
              offerCount: prices.length,
              availability: beat.availability === 'available' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            },
          }
        : undefined,
  };
}

/** Etiquetas del <head> para unos metadatos: las renderiza React (<Seo>) y las serializa el edge. */
export type HeadTag =
  | { tag: 'title'; text: string }
  | { tag: 'meta'; attrs: Record<string, string> }
  | { tag: 'link'; attrs: Record<string, string> }
  | { tag: 'jsonld'; text: string };

export function headTags(meta: RouteMeta, siteName: string | undefined, siteUrl: string): HeadTag[] {
  const title = fullTitle(meta.title, siteName);
  const url = meta.path !== undefined ? `${siteUrl}${meta.path}` : undefined;
  const tags: HeadTag[] = [{ tag: 'title', text: title }];
  if (meta.description) tags.push({ tag: 'meta', attrs: { name: 'description', content: meta.description } });
  if (url) tags.push({ tag: 'link', attrs: { rel: 'canonical', href: url } });
  tags.push({ tag: 'meta', attrs: { property: 'og:title', content: title } });
  tags.push({ tag: 'meta', attrs: { property: 'og:type', content: 'website' } });
  if (meta.description) tags.push({ tag: 'meta', attrs: { property: 'og:description', content: meta.description } });
  if (url) tags.push({ tag: 'meta', attrs: { property: 'og:url', content: url } });
  if (meta.image) tags.push({ tag: 'meta', attrs: { property: 'og:image', content: meta.image } });
  if (siteName) tags.push({ tag: 'meta', attrs: { property: 'og:site_name', content: siteName } });
  tags.push({ tag: 'meta', attrs: { name: 'twitter:card', content: meta.image ? 'summary_large_image' : 'summary' } });
  if (meta.noindex) tags.push({ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } });
  // `<` escapado: el JSON no puede cerrar el <script> aunque un texto contenga "</script>".
  if (meta.jsonLd) tags.push({ tag: 'jsonld', text: JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c') });
  return tags;
}
