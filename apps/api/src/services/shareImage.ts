import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { AppError } from '../lib/errors.js';
import type satoriFn from 'satori';

/**
 * Imagen para compartir en redes (Open Graph, 1200×630) con la identidad de MPR Beats (ADR-0015, ADR-0016):
 * portada a la izquierda y, a la derecha, la marca, el título en cursiva negra condensada, los datos como en el
 * display de un equipo y, en los beats, su forma de onda. satori compone el SVG y resvg lo rasteriza a PNG.
 *
 * Fuentes estáticas en `apps/api/assets/og` (instancias de Archivo variable e IBM Plex Mono, licencia OFL):
 * satori no admite fuentes variables ni woff2.
 */
export const SHARE_IMAGE = { width: 1200, height: 630 } as const;

const C = {
  bg: '#0a0c0a',
  surface: '#111411',
  inset: '#060806',
  border: '#363c36',
  text: '#eef2ec',
  muted: '#a2aaa0',
  faint: '#868e84',
  accent: '#33d63a',
  dim: '#1f7a2a',
};

const assets = new URL('../../assets/og/', import.meta.url);
let fonts: Parameters<typeof satoriFn>[1]['fonts'] | undefined;
function loadFonts() {
  fonts ??= [
    { name: 'Display', data: readFileSync(new URL('ArchivoCondensed-BlackItalic.ttf', assets)), weight: 900, style: 'italic' },
    { name: 'Text', data: readFileSync(new URL('ArchivoCondensed-Bold.ttf', assets)), weight: 700, style: 'normal' },
    { name: 'Mono', data: readFileSync(new URL('IBMPlexMono-Medium.woff', assets)), weight: 500, style: 'normal' },
  ];
  return fonts;
}

export interface ShareImageInput {
  siteName: string;
  /** Host de la web, p. ej. «beats.ejemplo.dev», para el pie. */
  host: string;
  /** Rótulo del tipo: «Beat», «Drumkit»… */
  kind: string;
  title: string;
  /** Datos del display (máximo 3): etiqueta y valor. El primero va en verde. */
  specs: { label: string; value: string }[];
  /** Picos 0–1 de la forma de onda (beats). */
  peaks?: number[] | null;
  /** Línea del pie a la izquierda, p. ej. «Licencias desde 29,99 €». */
  footer: string;
  /** Portada ya convertida a JPEG o PNG. */
  cover?: { data: Buffer; mime: 'image/jpeg' | 'image/png' } | null;
}

type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown } };
const el = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node => ({
  type,
  props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children },
});

/** Tamaño del título según su longitud, para que quepa en tres líneas como mucho. */
export function titleSize(title: string) {
  const n = title.length;
  return n <= 10 ? 104 : n <= 16 ? 88 : n <= 26 ? 70 : 54;
}

const COVER = SHARE_IMAGE.height - 56 * 2;

function cover(input: ShareImageInput) {
  const size = COVER;
  if (input.cover) {
    return {
      type: 'img',
      props: {
        src: `data:${input.cover.mime};base64,${input.cover.data.toString('base64')}`,
        width: size,
        height: size,
        style: { width: size, height: size, objectFit: 'cover', border: `1px solid ${C.border}` },
      },
    };
  }
  // Sin portada: la «M» del favicon sobre el panel.
  return el(
    'div',
    { width: size, height: size, alignItems: 'center', justifyContent: 'center', background: C.surface, border: `1px solid ${C.border}` },
    el('div', { fontFamily: 'Display', fontSize: 260, color: C.text }, 'M'),
    el('div', { width: 44, height: 44, background: C.accent, marginLeft: 8, marginTop: 120 }),
  );
}

function wave(peaks: number[]) {
  return el(
    'div',
    { height: 64, alignItems: 'center', gap: 4, borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}`, padding: '6px 0' },
    ...peaks.map((p, i) =>
      el('div', { flex: 1, height: Math.max(3, Math.round(p * 52)), background: i < peaks.length * 0.35 ? C.accent : C.dim }),
    ),
  );
}

export function shareImageTree(input: ShareImageInput): Node {
  const specs = input.specs.slice(0, 3);
  return el(
    'div',
    { width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, padding: 56, gap: 56, background: C.bg, color: C.text, fontFamily: 'Text' },
    cover(input),
    el(
      'div',
      // Ancho fijo: lienzo − márgenes − portada − separación (satori no encoge el contenido como un navegador).
      { width: SHARE_IMAGE.width - 56 * 3 - COVER, height: COVER, flexDirection: 'column', justifyContent: 'space-between' },
      // Marca y tipo
      el(
        'div',
        { justifyContent: 'space-between', alignItems: 'center' },
        el(
          'div',
          { alignItems: 'center', gap: 12 },
          el('div', { width: 14, height: 14, background: C.accent }),
          el('div', { fontFamily: 'Display', fontSize: 30, textTransform: 'uppercase' }, input.siteName),
        ),
        el(
          'div',
          { fontFamily: 'Mono', fontSize: 16, letterSpacing: 3, textTransform: 'uppercase', color: C.muted, border: `1px solid ${C.border}`, padding: '4px 10px' },
          input.kind,
        ),
      ),
      // Título
      el(
        'div',
        { fontFamily: 'Display', fontSize: titleSize(input.title), lineHeight: 0.95, textTransform: 'uppercase', maxHeight: 300, overflow: 'hidden', flexWrap: 'wrap' },
        input.title,
      ),
      // Display de datos y onda
      el(
        'div',
        { flexDirection: 'column', gap: 18 },
        specs.length > 0
          ? el(
              'div',
              { border: `1px solid ${C.border}`, background: C.surface },
              ...specs.map((s, i) =>
                el(
                  'div',
                  { flex: 1, flexDirection: 'column', gap: 6, padding: '12px 16px', borderLeft: i === 0 ? 'none' : `1px solid ${C.border}` },
                  el('div', { fontFamily: 'Mono', fontSize: 14, letterSpacing: 2, textTransform: 'uppercase', color: C.faint }, s.label),
                  el('div', { fontFamily: 'Mono', fontSize: 28, color: i === 0 ? C.accent : C.text }, s.value),
                ),
              ),
            )
          : el('div', {}),
        input.peaks && input.peaks.length > 0 ? wave(input.peaks) : el('div', {}),
        el(
          'div',
          { flexDirection: 'column', gap: 4, fontFamily: 'Mono' },
          el('div', { fontSize: 20, color: C.text }, input.footer),
          el('div', { fontSize: 15, color: C.faint }, input.host),
        ),
      ),
    ),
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
