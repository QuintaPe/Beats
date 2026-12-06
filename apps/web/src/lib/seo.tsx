/**
 * Metadatos por página. React 19 eleva <title>, <meta> y <link> al <head> automáticamente.
 */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? window.location.origin).replace(/\/$/, '');

interface SeoProps {
  title: string;
  description?: string;
  path?: string;
  image?: string | null;
  noindex?: boolean;
  siteName?: string;
}

export function Seo({ title, description, path, image, noindex, siteName }: SeoProps) {
  const fullTitle = siteName && title !== siteName ? `${title} · ${siteName}` : title;
  const url = path !== undefined ? `${SITE_URL}${path}` : undefined;
  return (
    <>
      <title>{fullTitle}</title>
      {description && <meta name="description" content={description} />}
      {url && <link rel="canonical" href={url} />}
      <meta property="og:title" content={fullTitle} />
      <meta property="og:type" content="website" />
      {description && <meta property="og:description" content={description} />}
      {url && <meta property="og:url" content={url} />}
      {image && <meta property="og:image" content={image} />}
      {siteName && <meta property="og:site_name" content={siteName} />}
      <meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
      {noindex && <meta name="robots" content="noindex, nofollow" />}
    </>
  );
}

/** Datos estructurados (schema.org) para buscadores. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json">{JSON.stringify(data).replace(/</g, '\\u003c')}</script>;
}
