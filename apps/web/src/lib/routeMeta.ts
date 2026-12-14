import { PRODUCT_TYPE_LABELS, type BeatDetail, type ProductDTO, type ServiceCategory, type ServiceDTO, type SiteSettings } from '@beats/shared';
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
  /** Ancho y alto de `image` (las imágenes para redes de la API miden 1200×630). */
  imageSize?: readonly [number, number];
  imageAlt?: string;
  noindex?: boolean;
  jsonLd?: object;
}

/** Tamaño de las imágenes para compartir que genera la API (ADR-0016). */
export const SHARE_IMAGE_SIZE = [1200, 630] as const;

type Brand = Pick<SiteSettings, 'producerName' | 'heroTagline' | 'aboutBody'>;

const fullTitle = (title: string, siteName?: string) => (siteName && title !== siteName ? `${title} · ${siteName}` : title);

/** Portada (Fase 10). El «eslogan» de Ajustes es su descripción para buscadores y redes. */
export const homeMeta = (s: Pick<SiteSettings, 'producerName' | 'heroTagline'>): RouteMeta => ({
  title: 'Servicios musicales y producción', // + « · <marca>» al componer el título
  path: '/',
  description:
    s.heroTagline ||
    `Grabación, mezcla, mastering y producción en Palma de Mallorca y online. Drumkits, plantillas vocales y beats de ${s.producerName}.`,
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
  description: 'Escríbenos para consultar un servicio, reservar una sesión de estudio, pedir un beat personalizado o resolver dudas.',
});

/** Rutas públicas de cada categoría de servicio (D-42). */
export const SERVICE_PATHS: Record<ServiceCategory, string> = { online: '/servicios-online', studio: '/estudio' };

const SERVICE_PAGE: Record<ServiceCategory, { title: string; intro: 'servicesOnlineIntro' | 'servicesStudioIntro'; fallback: string }> = {
  online: {
    title: 'Servicios online',
    intro: 'servicesOnlineIntro',
    fallback: 'Mezcla, mastering, plantillas vocales y beats personalizados a distancia. Consulta precios y escríbenos.',
  },
  studio: {
    title: 'Estudio de grabación',
    intro: 'servicesStudioIntro',
    fallback: 'Sesiones de grabación con mezcla y mastering incluidos. Consulta los paquetes y reserva tu sesión.',
  },
};

export const servicePageTitle = (c: ServiceCategory) => SERVICE_PAGE[c].title;

/**
 * Páginas de servicios. JSON-LD: lista de `Service` con su oferta cuando hay precio fijo («Consultar» no lleva
 * precio). Los servicios no se venden en la web: no hay `availability` ni enlace de compra.
 */
export function servicesMeta(
  category: ServiceCategory,
  s: Pick<SiteSettings, 'producerName' | 'servicesOnlineIntro' | 'servicesStudioIntro'>,
  services: ServiceDTO[],
  siteUrl: string,
): RouteMeta {
  const page = SERVICE_PAGE[category];
  const path = SERVICE_PATHS[category];
  const intro = s[page.intro].split(/\n\s*\n/)[0]!.trim();
  return {
    title: page.title,
    path,
    description: intro ? clip(intro) : page.fallback,
    jsonLd:
      services.length > 0
        ? {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: page.title,
            url: `${siteUrl}${path}`,
            itemListElement: services.map((sv, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              item: {
                '@type': 'Service',
                name: sv.subtitle ? `${sv.title} (${sv.subtitle})` : sv.title,
                description: sv.summary || undefined,
                provider: { '@type': 'Organization', name: s.producerName, url: siteUrl },
                ...(sv.priceCents !== null
                  ? {
                      offers: {
                        '@type': 'Offer',
                        price: (sv.priceCents / 100).toFixed(2),
                        priceCurrency: 'EUR',
                        ...(sv.priceLabel ? { description: sv.priceLabel } : {}),
                      },
                    }
                  : {}),
              },
            })),
          }
        : undefined,
  };
}

const clip = (text: string) => (text.length > 155 ? `${text.slice(0, 154).trimEnd()}…` : text);

/** Oferta schema.org de un producto digital: siempre disponible (no se agota ni es exclusivo). */
const productOffer = (p: ProductDTO, url: string) => ({
  '@type': 'Offer',
  price: (p.priceCents / 100).toFixed(2),
  priceCurrency: p.currency.toUpperCase(),
  availability: 'https://schema.org/InStock',
  url,
});

/** `/productos` (Fase 9): lista de `Product` con precio. */
export function productsMeta(s: Pick<SiteSettings, 'productsIntro'>, products: ProductDTO[], siteUrl: string): RouteMeta {
  const intro = s.productsIntro.split(/\n\s*\n/)[0]!.trim();
  return {
    title: 'Productos',
    path: '/productos',
    description: intro ? clip(intro) : 'Drumkits y plantillas vocales listos para descargar después de la compra.',
    jsonLd:
      products.length > 0
        ? {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: 'Productos',
            url: `${siteUrl}/productos`,
            itemListElement: products.map((p, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              item: {
                '@type': 'Product',
                name: p.title,
                description: p.summary || undefined,
                image: p.coverUrl ?? undefined,
                url: `${siteUrl}/productos/${p.slug}`,
                offers: productOffer(p, `${siteUrl}/productos/${p.slug}`),
              },
            })),
          }
        : undefined,
  };
}

export function productMeta(p: ProductDTO, siteName: string, siteUrl: string): RouteMeta {
  const url = `${siteUrl}/productos/${p.slug}`;
  const description = clip(p.summary || `${PRODUCT_TYPE_LABELS[p.type]} de ${siteName}: escucha la demo y descárgalo al momento tras la compra.`);
  return {
    title: p.title,
    path: `/productos/${p.slug}`,
    description,
    image: p.shareImageUrl,
    imageSize: SHARE_IMAGE_SIZE,
    imageAlt: `${p.title} · ${PRODUCT_TYPE_LABELS[p.type]}`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.title,
      description,
      image: p.coverUrl ?? undefined,
      url,
      category: PRODUCT_TYPE_LABELS[p.type],
      brand: { '@type': 'Brand', name: siteName },
      offers: productOffer(p, url),
    },
  };
}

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
    image: beat.shareImageUrl,
    imageSize: SHARE_IMAGE_SIZE,
    imageAlt: `${beat.title} · ${beat.bpm} BPM`,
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
  if (meta.image && meta.imageSize) {
    tags.push({ tag: 'meta', attrs: { property: 'og:image:width', content: String(meta.imageSize[0]) } });
    tags.push({ tag: 'meta', attrs: { property: 'og:image:height', content: String(meta.imageSize[1]) } });
  }
  if (meta.image && meta.imageAlt) tags.push({ tag: 'meta', attrs: { property: 'og:image:alt', content: meta.imageAlt } });
  if (siteName) tags.push({ tag: 'meta', attrs: { property: 'og:site_name', content: siteName } });
  tags.push({ tag: 'meta', attrs: { name: 'twitter:card', content: meta.image ? 'summary_large_image' : 'summary' } });
  if (meta.noindex) tags.push({ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } });
  // `<` escapado: el JSON no puede cerrar el <script> aunque un texto contenga "</script>".
  if (meta.jsonLd) tags.push({ tag: 'jsonld', text: JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c') });
  return tags;
}
