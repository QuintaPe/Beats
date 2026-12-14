import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { AppError } from '../lib/errors.js';
import type satoriFn from 'satori';

/**
 * Imagen para compartir en redes (Open Graph, 1200×630) de un beat o producto (ADR-0016). Diseño centrado: el fondo
 * es la propia portada difuminada (cada beat tiene su color), la portada en el centro y debajo el título en la
 * cursiva gruesa de la marca, los datos en una línea y el precio en verde. Todo lo importante va en el centro porque
 * cada red recorta a su manera (WhatsApp de escritorio corta los lados; las miniaturas son cuadradas). satori compone
 * el SVG y resvg lo rasteriza; la ruta lo convierte a JPEG.
 *
 * Fuentes estáticas en `apps/api/assets/og` (instancias de Archivo, licencia OFL): satori no admite fuentes
 * variables ni woff2.
 */
export const SHARE_IMAGE = { width: 1200, height: 630 } as const;

const C = {
  bg: '#0a0c0a',
  surface: '#161a16',
  text: '#f2f5f0',
  muted: 'rgba(242,245,240,0.8)',
  faint: 'rgba(242,245,240,0.6)',
  accent: '#33d63a',
};

const assets = new URL('../../assets/og/', import.meta.url);
let fonts: Parameters<typeof satoriFn>[1]['fonts'] | undefined;
function loadFonts() {
  fonts ??= [
    { name: 'Display', data: readFileSync(new URL('ArchivoCondensed-BlackItalic.ttf', assets)), weight: 900, style: 'italic' },
    { name: 'Text', data: readFileSync(new URL('Archivo-Regular.ttf', assets)), weight: 400, style: 'normal' },
    { name: 'Semi', data: readFileSync(new URL('Archivo-SemiBold.ttf', assets)), weight: 600, style: 'normal' },
  ];
  return fonts;
}

type Picture = { data: Buffer; mime: 'image/jpeg' | 'image/png' };

export interface ShareImageInput {
  siteName: string;
  /** Host de la web, p. ej. «beats.ejemplo.dev», en la esquina. */
  host: string;
  title: string;
  /** Datos en una línea: «108 BPM», «Cm», «Afrobeat»… (máximo 3). */
  meta: string[];
  /** Texto de la píldora verde, p. ej. «desde 29,99 €». Sin precio, no hay píldora. */
  price: string | null;
  /** Portada cuadrada (JPEG o PNG). */
  cover?: Picture | null;
  /** La portada difuminada a 1200×630, de fondo. */
  background?: Picture | null;
}

type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown } };
const el = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node => ({
  type,
  props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children },
});
const picture = (p: Picture, style: Record<string, unknown>): Node => ({
  type: 'img',
  props: { src: `data:${p.mime};base64,${p.data.toString('base64')}`, style },
});

/**
 * Tamaño del título y de la portada según la longitud del título: corto, una línea grande; largo, hasta dos líneas
 * más pequeñas y la portada se encoge para dejarles sitio.
 */
export function titleLayout(title: string) {
  const n = title.length;
  if (n <= 22) return { size: 76, cover: 280 };
  if (n <= 40) return { size: 62, cover: 230 };
  return { size: 50, cover: 200 };
}

function cover(input: ShareImageInput, size: number) {
  const frame = { width: size, height: size, borderRadius: 16, overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.6)' };
  if (input.cover) return el('div', frame, picture(input.cover, { width: size, height: size, objectFit: 'cover' }));
  // Sin portada: la «M» de la marca.
  return el(
    'div',
    { ...frame, alignItems: 'center', justifyContent: 'center', background: C.surface },
    el('div', { fontFamily: 'Display', fontSize: Math.round(size * 0.6), color: C.text }, 'M'),
  );
}

export function shareImageTree(input: ShareImageInput): Node {
  const { width: W, height: H } = SHARE_IMAGE;
  const layout = titleLayout(input.title);
  const full = { position: 'absolute', left: 0, top: 0, width: W, height: H };
  return el(
    'div',
    { width: W, height: H, position: 'relative', background: C.bg, color: C.text, fontFamily: 'Semi' },
    input.background
      ? picture(input.background, { ...full, objectFit: 'cover' })
      : el('div', { ...full, backgroundImage: 'radial-gradient(circle at 50% 35%, #1d241d 0%, #0a0c0a 70%)' }),
    el('div', { ...full, background: 'rgba(10,12,10,0.62)' }),
    el(
      'div',
      { ...full, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22, padding: '0 80px' },
      cover(input, layout.cover),
      el(
        'div',
        {
          // Ancho fijo: centrado, satori no parte el texto en líneas si el bloque se ajusta a su contenido.
          width: W - 160,
          fontFamily: 'Display',
          fontSize: layout.size,
          lineHeight: 1,
          textTransform: 'uppercase',
          textAlign: 'center',
          justifyContent: 'center',
          maxHeight: layout.size * 2.05,
          overflow: 'hidden',
        },
        input.title,
      ),
      el(
        'div',
        { alignItems: 'center', gap: 18 },
        input.meta.length > 0 ? el('div', { fontSize: 28, color: C.muted }, input.meta.slice(0, 3).join('  ·  ')) : el('div', {}),
        input.price
          ? el('div', { background: C.accent, color: C.bg, fontSize: 24, padding: '8px 18px', borderRadius: 999 }, input.price)
          : el('div', {}),
      ),
    ),
    el('div', { position: 'absolute', left: 40, top: 32, fontFamily: 'Display', fontSize: 26, textTransform: 'uppercase' }, input.siteName),
    el('div', { position: 'absolute', right: 40, top: 36, fontFamily: 'Text', fontSize: 18, color: C.faint }, input.host),
  );
}

/**
 * satori y resvg se cargan en la primera imagen y no al arrancar: ocupan memoria y solo se usan cuando
 * un rastreador pide una imagen para compartir (y el router guarda las últimas en memoria).
 */
let renderer: Promise<[typeof import('satori'), typeof import('@resvg/resvg-js')]> | undefined;

/**
 * satori parte el texto con `Intl.Segmenter`, y algunos Node de distribución (ICU reducida, p. ej. el de AlmaLinux)
 * mueren con SIGSEGV al usarlo: un rastreador tumbaría la API entera. Se prueba una vez en un proceso aparte, con
 * el mismo binario y entorno (`NODE_ICU_DATA`); si falla, la imagen responde 503 y la API sigue en pie.
 */
let segmenterOk: Promise<boolean> | undefined;
export function intlSegmenterWorks() {
  segmenterOk ??= new Promise((resolve) => {
    const code = 'const s=new Intl.Segmenter("es",{granularity:"word"});process.exit([...s.segment("Hola mundo")].length===3?0:1)';
    const child = spawn(process.execPath, ['-e', code], { stdio: 'ignore', env: process.env, timeout: 10_000 });
    child.on('error', () => resolve(false));
    child.on('close', (status) => resolve(status === 0));
  });
  return segmenterOk;
}

export async function renderShareImage(input: ShareImageInput): Promise<Buffer> {
  if (!(await intlSegmenterWorks())) {
    throw new AppError(503, 'SHARE_IMAGE_UNAVAILABLE', 'Imagen no disponible: este Node no tiene Intl.Segmenter operativo (datos de ICU).');
  }
  renderer ??= Promise.all([import('satori'), import('@resvg/resvg-js')]);
  const [{ default: satori }, { Resvg }] = await renderer;
  const svg = await satori(shareImageTree(input) as Parameters<typeof satori>[0], { ...SHARE_IMAGE, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: 'width', value: SHARE_IMAGE.width } }).render().asPng();
}
