import { headTags, type RouteMeta } from './routeMeta';

/**
 * Metadatos por página. React 19 eleva <title>, <meta> y <link> al <head> automáticamente.
 * Las etiquetas salen de `headTags`, las mismas que inyecta el edge para los rastreadores (ADR-0012).
 */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) ?? window.location.origin).replace(/\/$/, '');

export function Seo({ siteName, ...meta }: RouteMeta & { siteName?: string }) {
  return (
    <>
      {headTags(meta, siteName, SITE_URL).map((t, i) => {
        switch (t.tag) {
          case 'title':
            return <title key="title">{t.text}</title>;
          case 'meta':
            return <meta key={i} {...t.attrs} />;
          case 'link':
            return <link key={i} {...t.attrs} />;
          case 'jsonld':
            return <script key="jsonld" type="application/ld+json" dangerouslySetInnerHTML={{ __html: t.text }} />;
        }
      })}
    </>
  );
}
