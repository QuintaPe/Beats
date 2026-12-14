import { describe, expect, it } from 'vitest';
import type { BeatDetail } from '@beats/shared';
import { injectHead, resolvePage, type FetchJson } from './pageMeta';

const SITE = 'https://beats.example';
const SITE_IMAGE = 'https://api.example/api/v1/og/site.jpg?v=abc';
const settings = {
  producerName: 'Nova "Beats"',
  heroTagline: 'Beats <oscuros>',
  aboutBody: 'Productor de Madrid.',
  servicesOnlineIntro: 'Trabajamos a distancia.\n\nSegundo párrafo.',
  servicesStudioIntro: '',
  productsIntro: 'Drumkits y plantillas para productores.\n\nMás texto.',
};
const services = [
  { title: 'Mezcla y master', subtitle: '', summary: 'Tu canción terminada.', priceCents: 5000, priceLabel: 'por canción' },
  { title: 'EP / Álbum', subtitle: '', summary: '', priceCents: null, priceLabel: 'Presupuesto personalizado' },
];
const product = {
  id: 'p1', type: 'drumkit', slug: 'kit-trap', title: 'Kit Trap', summary: '120 sonidos de trap.', priceCents: 1999, currency: 'eur',
  coverUrl: 'https://cdn.example/k.webp', shareImageUrl: 'https://api.example/api/v1/og/products/kit-trap.png?v=abc',
};
const beat = {
  slug: 'noche', title: 'Noche', bpm: 140, keyRoot: 'A', keyMode: 'minor', description: null, genre: { name: 'Trap' },
  coverUrl: 'https://cdn.example/c.webp', shareImageUrl: 'https://api.example/api/v1/og/beats/noche.png?v=abc',
  currency: 'eur', availability: 'available',
  licenses: [{ priceCents: 2999 }, { priceCents: 49900 }],
} as unknown as BeatDetail;

const api =
  (overrides: Record<string, { status: number; body: unknown }> = {}): FetchJson =>
  async (path) =>
    overrides[path] ??
    (path === '/api/v1/site/settings'
      ? { status: 200, body: { settings, shareImageUrl: SITE_IMAGE } }
      : path === '/api/v1/catalog/beats/noche'
        ? { status: 200, body: { beat } }
        : path === '/api/v1/services?category=online'
          ? { status: 200, body: { items: services } }
          : path === '/api/v1/services?category=studio'
            ? { status: 200, body: { items: [] } }
            : path === '/api/v1/products'
              ? { status: 200, body: { items: [product] } }
              : path === '/api/v1/products/kit-trap'
                ? { status: 200, body: { product } }
                : { status: 404, body: null });

const INDEX = `<html><head>
    <title data-head="static">Beats</title>
    <meta data-head="static" name="description" content="x" />
  </head><body><div id="root"></div></body></html>`;

const html = async (path: string, f = api()) => {
  const page = await resolvePage(path, f, SITE);
  return { status: page.status, html: injectHead(INDEX, page.tags) };
};

describe('metadatos en el edge', () => {
  it('ficha de beat: título, descripción, imagen, canonical y JSON-LD', async () => {
    const { status, html: h } = await html('/beats/noche');
    expect(status).toBe(200);
    expect(h).toContain('<title data-head="edge">Noche · 140 BPM · Nova &quot;Beats&quot;</title>');
    // La imagen para redes es la que genera la API (1200×630), no la portada cuadrada.
    expect(h).toContain('property="og:image" content="https://api.example/api/v1/og/beats/noche.png?v=abc"');
    expect(h).toContain('property="og:image:width" content="1200"');
    expect(h).toContain('property="og:image:height" content="630"');
    expect(h).toContain('property="og:image:alt" content="Noche · 140 BPM"');
    expect(h).toContain('rel="canonical" href="https://beats.example/beats/noche"');
    expect(h).toContain('A menor');
    expect(h).toContain('"lowPrice":"29.99"');
    // Los metadatos por defecto desaparecen: no hay títulos ni descripciones duplicados.
    expect(h.match(/<title/g)).toHaveLength(1);
    expect(h.match(/name="description"/g)).toHaveLength(1);
  });

  it('servicios: descripción del primer párrafo, JSON-LD con precio solo si lo hay', async () => {
    const { status, html: h } = await html('/servicios-online');
    expect(status).toBe(200);
    expect(h).toContain('<title data-head="edge">Servicios online · Nova &quot;Beats&quot;</title>');
    expect(h).toContain('name="description" content="Trabajamos a distancia."');
    expect(h).toContain('rel="canonical" href="https://beats.example/servicios-online"');
    const ld = JSON.parse(/<script data-head="edge" type="application\/ld\+json">(.*?)<\/script>/.exec(h)![1]!);
    expect(ld.itemListElement[0].item).toMatchObject({ '@type': 'Service', name: 'Mezcla y master', offers: { price: '50.00', priceCurrency: 'EUR' } });
    expect(ld.itemListElement[1].item.offers).toBeUndefined();
    // Sin introducción ni servicios: texto por defecto y sin JSON-LD.
    const studio = await html('/estudio');
    expect(studio.html).toContain('Sesiones de grabación');
    expect(studio.html).not.toContain('ld+json');
    await expect(resolvePage('/estudio', api({ '/api/v1/services?category=studio': { status: 500, body: null } }), SITE)).rejects.toThrow();
  });

  it('productos: lista y ficha con JSON-LD de Product, precio y disponibilidad; inexistente → 404', async () => {
    const list = await html('/productos');
    expect(list.html).toContain('<title data-head="edge">Productos · Nova &quot;Beats&quot;</title>');
    expect(list.html).toContain('name="description" content="Drumkits y plantillas para productores."');
    const ldList = JSON.parse(/ld\+json">(.*?)<\/script>/.exec(list.html)![1]!);
    expect(ldList.itemListElement[0].item).toMatchObject({ '@type': 'Product', name: 'Kit Trap', url: `${SITE}/productos/kit-trap` });

    const { status, html: h } = await html('/productos/kit-trap');
    expect(status).toBe(200);
    expect(h).toContain('rel="canonical" href="https://beats.example/productos/kit-trap"');
    expect(h).toContain('property="og:image" content="https://api.example/api/v1/og/products/kit-trap.png?v=abc"');
    const ld = JSON.parse(/ld\+json">(.*?)<\/script>/.exec(h)![1]!);
    expect(ld).toMatchObject({
      '@type': 'Product',
      category: 'Drumkit',
      offers: { '@type': 'Offer', price: '19.99', priceCurrency: 'EUR', availability: 'https://schema.org/InStock' },
    });
    const missing = await html('/productos/no-existe');
    expect(missing.status).toBe(404);
    expect(missing.html).toContain('noindex');
  });

  it('portada: título de los servicios con la marca y descripción de Ajustes o, si falta, la de los servicios', async () => {
    const { html: h } = await html('/');
    expect(h).toContain('<title data-head="edge">Servicios musicales y producción · Nova &quot;Beats&quot;</title>');
    expect(h).toContain('name="description" content="Beats &lt;oscuros&gt;"');
    const empty = await html('/', api({ '/api/v1/site/settings': { status: 200, body: { settings: { ...settings, heroTagline: '' } } } }));
    expect(empty.html).toContain('Grabación, mezcla, mastering y producción en Palma de Mallorca y online.');
  });

  it('páginas sin imagen propia: la imagen general de la web; las fichas conservan la suya y las privadas no llevan', async () => {
    for (const path of ['/', '/beats', '/contacto', '/productos', '/servicios-online']) {
      const { html: h } = await html(path);
      expect(h, path).toContain(`property="og:image" content="${SITE_IMAGE.replace(/&/g, '&amp;')}"`);
      expect(h, path).toContain('name="twitter:card" content="summary_large_image"');
      expect(h, path).toContain('property="og:image:width" content="1200"');
    }
    expect((await html('/beats/noche')).html).toContain('og/beats/noche.png');
    expect((await html('/beats/noche')).html).not.toContain('og/site.jpg');
    expect((await html('/cuenta')).html).not.toContain('og:image');
    expect((await html('/no-existe')).html).not.toContain('og:image');
    // API antigua sin el campo: sin imagen, como antes.
    const old = api({ '/api/v1/site/settings': { status: 200, body: { settings } } });
    expect((await html('/', old)).html).not.toContain('og:image');
  });

  it('escapa los textos del productor', async () => {
    const { html: h } = await html('/');
    expect(h).toContain('content="Beats &lt;oscuros&gt;"');
    expect(h).not.toContain('<oscuros>');
  });

  it('beat inexistente o ruta desconocida → 404 con noindex', async () => {
    for (const path of ['/beats/no-existe', '/lo-que-sea']) {
      const { status, html: h } = await html(path);
      expect(status).toBe(404);
      expect(h).toContain('content="noindex, nofollow"');
    }
  });

  it('rutas privadas: noindex sin pedir nada más a la API', async () => {
    const calls: string[] = [];
    const f: FetchJson = async (p) => (calls.push(p), api()(p));
    const { html: h } = await html('/cuenta/', f);
    expect(h).toContain('noindex');
    expect(calls).toEqual(['/api/v1/site/settings']);
  });

  it('si la API falla, lanza para que el middleware sirva la SPA sin tocar', async () => {
    await expect(resolvePage('/', api({ '/api/v1/site/settings': { status: 503, body: null } }), SITE)).rejects.toThrow();
    await expect(resolvePage('/beats/noche', api({ '/api/v1/catalog/beats/noche': { status: 500, body: null } }), SITE)).rejects.toThrow();
  });

  it('un JSON-LD con "</script>" no puede cerrar la etiqueta', async () => {
    const evil = { ...beat, title: '</script><script>alert(1)</script>' } as BeatDetail;
    const { html: h } = await html('/beats/noche', api({ '/api/v1/catalog/beats/noche': { status: 200, body: { beat: evil } } }));
    expect(h).not.toContain('<script>alert(1)');
  });
});
