// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import middleware from './middleware';
import { securityHeaders } from './securityHeaders';

const INDEX = '<html><head>\n<title data-head="static">Beats</title>\n</head><body></body></html>';
const settings = { producerName: 'Nova', heroTagline: '', aboutBody: '' };

function stubFetch(api: 'ok' | 'down') {
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
    const u = String(input);
    if (u.endsWith('/index.html')) return new Response(INDEX, { headers: { 'content-type': 'text/html' } });
    if (api === 'down') throw new Error('ECONNREFUSED');
    if (u.endsWith('/api/v1/site/settings')) return Response.json({ settings });
    if (u.endsWith('/sitemap.xml')) return new Response('<urlset/>');
    return new Response(null, { status: 404 });
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('middleware de Vercel', () => {
  it('inyecta metadatos y cabeceras de seguridad', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('ok');
    const res = await middleware(new Request('https://beats.example/licencias'));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<title data-head="edge">Licencias · Nova</title>');
    expect(res.headers.get('content-security-policy')).toContain("connect-src 'self' https://api.example");
  });

  it('ruta inexistente → 404', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('ok');
    expect((await middleware(new Request('https://beats.example/nada'))).status).toBe(404);
  });

  it('API caída → SPA con metadatos por defecto, nunca un error', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('down');
    const res = await middleware(new Request('https://beats.example/beats/x'));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title data-head="static">Beats</title>');
  });

  it('sitemap con la API caída → 502 controlado, nunca un fallo del middleware', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('down');
    expect((await middleware(new Request('https://beats.example/sitemap.xml'))).status).toBe(502);
  });

  it('sirve el sitemap de la API', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('ok');
    const res = await middleware(new Request('https://beats.example/sitemap.xml'));
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(await res.text()).toBe('<urlset/>');
  });
});

describe('middleware.js generado (el que despliega Vercel)', () => {
  it('es autocontenido y se comporta igual que el fuente', async () => {
    // Ruta en variable: es JavaScript generado sin tipos (no se deja un .d.ts junto a él en la raíz de Vercel).
    const path = '../../middleware.js';
    const generated = (await import(/* @vite-ignore */ path)) as {
      config: { matcher: string[] };
      default: (req: Request) => Promise<Response>;
    };
    expect(generated.config.matcher).toContain('/sitemap.xml');
    vi.stubEnv('VITE_API_URL', 'https://api.example/api/v1');
    stubFetch('ok');
    const res = await generated.default(new Request('https://beats.example/licencias'));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title data-head="edge">Licencias · Nova</title>');
  });
});

describe('CSP', () => {
  it('solo permite los orígenes configurados', () => {
    const csp = securityHeaders({
      VITE_API_URL: '/api/v1',
      VITE_ASSETS_URL: 'https://cdn.example/x',
      VITE_UPLOAD_ORIGINS: 'https://a.r2.example  https://b.r2.example/',
    })['Content-Security-Policy'];
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("img-src 'self' data: https://cdn.example https://a.r2.example https://b.r2.example;");
    expect(csp).toContain("media-src 'self' https://cdn.example https://a.r2.example https://b.r2.example;");
    expect(csp).toContain("connect-src 'self' https://a.r2.example https://b.r2.example;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('frame-src blob:;');
  });
});
