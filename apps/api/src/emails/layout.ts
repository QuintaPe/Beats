/**
 * Maquetación común de los correos: tablas + estilos en línea (compatibilidad con Outlook/Gmail),
 * ancho máximo 600px, adaptable a móvil. Todas las variables se escapan con `esc`.
 *
 * Estilo de la web (ADR-0015): títulos en cursiva negra condensada y mayúsculas con la palabra clave en verde,
 * etiqueta verde encima, paneles sin borde con halo verde, botones redondeados y totales grandes. La fuente de
 * los títulos (Archivo) se sirve desde la web (`/fonts/archivo-italic.woff2`); donde el cliente no carga fuentes
 * (Gmail) se usan condensadas de sistema.
 */
export interface Brand {
  name: string;
  appUrl: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const C = {
  bg: '#0a0c0a',
  card: '#111411',
  surface: '#191d19',
  border: '#232823',
  text: '#eef2ec',
  muted: '#a2aaa0',
  accent: '#33d63a',
  accentSoft: '#14301a',
  accentText: '#04140a',
};

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY = "'Archivo','HelveticaNeue-CondensedBlack','Helvetica Neue','Arial Narrow','Roboto Condensed',Arial,sans-serif";
/** Estilo de los títulos de la web: cursiva negra condensada en mayúsculas. */
const display = (size: number) =>
  `font-family:${DISPLAY};font-size:${size}px;line-height:0.98;font-weight:900;font-style:italic;font-stretch:75%;text-transform:uppercase;letter-spacing:-0.01em;`;

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Solo se aceptan URLs http(s) y mailto en enlaces y botones. */
function safeUrl(url: string): string {
  return /^(https?:\/\/|mailto:)/i.test(url) ? esc(url) : '#';
}

export const p = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${C.text};">${html}</p>`;

export const muted = (html: string) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${C.muted};">${html}</p>`;

/** Etiqueta verde sobre el título («Tu cuenta», «Pedido B-2026-…»). */
export const eyebrow = (text: string) =>
  `<p style="margin:0 0 10px;font-size:13px;font-weight:700;line-height:1.4;color:${C.accent};">${esc(text)}</p>`;

/** Título de flyer: `text` en blanco y, si se da, `hit` debajo en verde («Ya es» / «tuyo»). */
export const h1 = (text: string, hit?: string) =>
  `<h1 class="h1" style="margin:0 0 22px;${display(40)}color:${C.text};">${esc(text)}${
    hit ? `<br><span style="color:${C.accent};">${esc(hit)}</span>` : ''
  }</h1>`;

/** Etiqueta redondeada (licencia, estado). `accent` la pinta en verde. */
export const pill = (text: string, accent = false) =>
  `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${accent ? C.accentSoft : C.surface};color:${
    accent ? C.accent : C.text
  };font-size:12px;font-weight:700;line-height:1.5;white-space:nowrap;">${esc(text)}</span>`;

export function button(label: string, url: string, variant: 'primary' | 'secondary' = 'primary'): string {
  const primary = variant === 'primary';
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 24px;">
  <tr><td style="border-radius:999px;background:${primary ? C.accent : 'transparent'};${primary ? '' : `border:1px solid ${C.muted};`}">
    <a href="${safeUrl(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:15px;font-weight:700;color:${
      primary ? C.accentText : C.text
    };text-decoration:none;border-radius:999px;">${esc(label)}</a>
  </td></tr></table>`;
}

export const link = (label: string, url: string) =>
  `<a href="${safeUrl(url)}" style="color:${C.accent};text-decoration:underline;">${esc(label)}</a>`;

/** Bloque de texto citado del usuario (respeta saltos de línea). */
export const quote = (text: string) =>
  `<div style="margin:0 0 16px;padding:16px 18px;border-radius:14px;background:${C.surface};color:${C.text};font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(
    text,
  )}</div>`;

/** Línea de un artículo: título (en blanco) y, debajo, su licencia o tipo como etiqueta. Devuelve HTML seguro. */
export const itemLabel = (title: string, label: string, extra = '') =>
  `<span style="display:block;margin:0 0 6px;font-weight:700;color:${C.text};">${esc(title)}</span>${pill(label)}${extra}`;

/**
 * Tabla de dos columnas (concepto / valor). Los conceptos llegan ya escapados (pueden llevar HTML).
 * `footer` es el total: etiqueta pequeña y cifra grande, como en la web.
 */
export function table(rowsData: [string, string][], footer?: [string, string]): string {
  const row = ([a, b]: [string, string]) =>
    `<tr><td style="padding:14px 0;border-bottom:1px solid ${C.border};font-size:14px;line-height:1.5;color:${C.muted};">${a}</td>
     <td align="right" valign="top" style="padding:14px 0 14px 12px;border-bottom:1px solid ${C.border};font-size:14px;font-weight:700;color:${C.text};white-space:nowrap;">${b}</td></tr>`;
  const total = footer
    ? `<tr><td valign="bottom" style="padding:18px 0 0;font-size:13px;color:${C.muted};">${footer[0]}</td>
       <td align="right" style="padding:18px 0 0 12px;${display(34)}color:${C.text};white-space:nowrap;">${footer[1]}</td></tr>`
    : '';
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
    ${rowsData.map(row).join('')}${total}</table>`;
}

/** Panel interior (una compra en el correo de entrega). */
export const panel = (html: string) => `<div style="margin:0 0 14px;padding:20px;border-radius:16px;background:${C.surface};">${html}</div>`;

/** Título de un panel interior, en el estilo de los títulos. */
export const panelTitle = (text: string) => `<p style="margin:0 0 10px;${display(22)}color:${C.text};">${esc(text)}</p>`;

/** Botón pequeño de descarga, en fila. */
export const chip = (label: string, url: string) =>
  `<a href="${safeUrl(url)}" target="_blank" style="display:inline-block;margin:0 6px 8px 0;padding:8px 14px;border-radius:999px;border:1px solid ${C.accent};color:${C.accent};font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap;">&#8595;&nbsp;${esc(
    label,
  )}</a>`;

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

export function layout(brand: Brand, opts: { preheader: string; body: string }): string {
  const app = brand.appUrl.replace(/\/+$/, '');
  const nav = [
    ['Beats', '/beats'],
    ['Productos', '/productos'],
    ['Servicios', '/servicios-online'],
    ['Contacto', '/contacto'],
  ]
    .map(([label, path]) => `<a href="${safeUrl(`${app}${path}`)}" style="color:${C.muted};text-decoration:none;">${label}</a>`)
    .join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${esc(brand.name)}</title>
<style>
  @font-face { font-family:'Archivo'; font-style:italic; font-weight:100 900; font-stretch:62% 125%; src:url('${esc(app)}/fonts/archivo-italic.woff2') format('woff2'); }
  @media (max-width:620px){ .container{width:100%!important} .pad{padding:28px 22px!important} .h1{font-size:32px!important} }
</style>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:${SANS};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.bg};">
<tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" class="container" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;">
    <tr><td style="padding:0 4px 22px;">
      <a href="${safeUrl(app)}" style="text-decoration:none;${display(20)}color:${C.text};">
        <span style="font-style:normal;color:${C.accent};">&#9679;</span>&nbsp;${esc(brand.name)}</a>
    </td></tr>
    <tr><td class="pad" style="background-color:${C.card};background-image:linear-gradient(180deg,rgba(51,214,58,0.16) 0%,rgba(51,214,58,0) 220px);border-radius:24px;padding:40px 40px 22px;font-family:${SANS};">
      ${opts.body}
    </td></tr>
    <tr><td style="padding:24px 4px 6px;font-size:13px;font-weight:600;">${nav}</td></tr>
    <tr><td style="padding:8px 4px 20px;font-size:12px;line-height:1.6;color:${C.muted};">
      Has recibido este correo por tu actividad en ${link(brand.name, app)}.<br>
      Si no reconoces esta acción, puedes ignorarlo con seguridad.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
