/**
 * Maquetación común de los correos: tablas + estilos en línea (compatibilidad con Outlook/Gmail),
 * ancho máximo 600px, adaptable a móvil. Todas las variables se escapan con `esc`.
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
  bg: '#0f0e0d',
  card: '#1a1917',
  border: '#2c2a27',
  text: '#ece9e4',
  muted: '#a39f98',
  accent: '#f2a93b',
  accentText: '#1a1205',
};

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

export const p = (html: string) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${C.text};">${html}</p>`;

export const muted = (html: string) =>
  `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${C.muted};">${html}</p>`;

export const h1 = (text: string) =>
  `<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;font-weight:700;color:${C.text};">${esc(text)}</h1>`;

export function button(label: string, url: string): string {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 24px;">
  <tr><td style="border-radius:8px;background:${C.accent};">
    <a href="${safeUrl(url)}" target="_blank" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:${C.accentText};text-decoration:none;border-radius:8px;">${esc(label)}</a>
  </td></tr></table>`;
}

export const link = (label: string, url: string) =>
  `<a href="${safeUrl(url)}" style="color:${C.accent};text-decoration:underline;">${esc(label)}</a>`;

/** Bloque de texto citado del usuario (respeta saltos de línea). */
export const quote = (text: string) =>
  `<div style="margin:0 0 16px;padding:14px 16px;border-left:3px solid ${C.accent};background:${C.bg};color:${C.text};font-size:14px;line-height:1.6;white-space:pre-wrap;">${esc(text)}</div>`;

/** Tabla de dos columnas (concepto / valor). */
export function table(rowsData: [string, string][], footer?: [string, string]): string {
  const row = ([a, b]: [string, string], bold = false) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid ${C.border};font-size:14px;color:${bold ? C.text : C.muted};${bold ? 'font-weight:700;' : ''}">${a}</td>
     <td align="right" style="padding:10px 0;border-bottom:1px solid ${C.border};font-size:14px;color:${C.text};${bold ? 'font-weight:700;' : ''}white-space:nowrap;">${b}</td></tr>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">
    ${rowsData.map((r) => row(r)).join('')}${footer ? row(footer, true) : ''}</table>`;
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

export function layout(brand: Brand, opts: { preheader: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${esc(brand.name)}</title>
<style>
  @media (max-width:620px){ .container{width:100%!important} .pad{padding:24px 20px!important} }
</style>
</head>
<body style="margin:0;padding:0;background:${C.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${C.bg};">
<tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" class="container" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;">
    <tr><td style="padding:0 4px 20px;">
      <a href="${safeUrl(brand.appUrl)}" style="text-decoration:none;font-size:13px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${C.text};">
        <span style="color:${C.accent};">&#9679;</span>&nbsp; ${esc(brand.name)}</a>
    </td></tr>
    <tr><td class="pad" style="background:${C.card};border:1px solid ${C.border};border-radius:12px;padding:36px 40px;">
      ${opts.body}
    </td></tr>
    <tr><td style="padding:20px 4px;font-size:12px;line-height:1.6;color:${C.muted};">
      Has recibido este correo por tu actividad en ${link(brand.name, brand.appUrl)}.<br>
      Si no reconoces esta acción, puedes ignorarlo con seguridad.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
