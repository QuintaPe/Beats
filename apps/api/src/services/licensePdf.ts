import { readFileSync } from 'node:fs';
import type { Writable } from 'node:stream';
import { parseRichText } from '@beats/shared';

/**
 * Contrato de licencia en PDF (A4). Documento para guardar e imprimir: fondo blanco, texto negro y el verde de la
 * marca solo en filetes y marcas, nunca como color de texto (sobre blanco no se lee). La cabecera negra con la
 * cursiva gruesa de los flyers lo liga a la marca sin gastar tinta en el resto de la página.
 *
 * Fuentes incrustadas (Archivo e IBM Plex Mono, OFL): cubren el latín extendido, así que nombres como «Łukasz» o
 * «Ðorđe» salen bien (las fuentes estándar del PDF solo tienen WinAnsi).
 */
export interface LicensePdfInput {
  producer: string;
  licenseNumber: string;
  orderNumber: string;
  date: string;
  customerName: string;
  customerEmail: string;
  title: string;
  licenseName: string;
  exclusive: boolean;
  files: string;
  price: string;
  terms: string;
}

const C = {
  ink: '#0a0c0a',
  text: '#1d211d',
  muted: '#5d655b',
  faint: '#8a9288',
  rule: '#dfe3dd',
  panel: '#f3f5f1',
  accent: '#33d63a',
  accentInk: '#1f7a2a',
  white: '#ffffff',
} as const;

const A4 = { width: 595.28, height: 841.89 };
const M = 56; // margen lateral
const HEADER_H = 92;
const FOOTER_H = 40;
const CONTENT_W = A4.width - 2 * M;

const assets = new URL('../../assets/og/', import.meta.url);
let fontData: Record<'display' | 'condensed' | 'regular' | 'semibold' | 'mono', Buffer> | undefined;
function fonts() {
  fontData ??= {
    display: readFileSync(new URL('ArchivoCondensed-BlackItalic.ttf', assets)),
    condensed: readFileSync(new URL('ArchivoCondensed-Bold.ttf', assets)),
    regular: readFileSync(new URL('Archivo-Regular.ttf', assets)),
    semibold: readFileSync(new URL('Archivo-SemiBold.ttf', assets)),
    mono: readFileSync(new URL('IBMPlexMono-Medium.woff', assets)),
  };
  return fontData;
}

export async function renderLicensePdf(input: LicensePdfInput, out: Writable): Promise<void> {
  // pdfkit se carga al generar la primera licencia, no al arrancar (ocupa memoria y se usa poco).
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: HEADER_H + 40, bottom: FOOTER_H + 28, left: M, right: M },
    bufferPages: true,
    info: { Title: `Licencia ${input.licenseNumber} · ${input.title}`, Author: input.producer, Subject: 'Contrato de licencia de uso' },
  });
  const f = fonts();
  for (const [name, data] of Object.entries(f)) doc.registerFont(name, data);
  doc.pipe(out);

  const bottomLimit = () => doc.page.height - doc.page.margins.bottom;
  /** Salta de página si lo que viene (de `h` puntos) no cabe: evita títulos huérfanos al pie. */
  const ensure = (h: number) => {
    if (doc.y + h > bottomLimit()) doc.addPage();
  };

  // ── Título ─────────────────────────────────────────────────────────────
  doc.x = M;
  doc.font('condensed').fontSize(10).fillColor(C.accentInk).text('Contrato de licencia de uso', M, doc.y, { characterSpacing: 0.3 });
  doc.moveDown(0.25);
  doc.font('display').fontSize(fitSize(doc, input.title, 34, 20)).fillColor(C.ink).text(input.title, { width: CONTENT_W, lineGap: -2 });
  doc.moveDown(0.35);

  // Licencia + distintivo de exclusividad en la misma línea.
  const y0 = doc.y;
  doc.font('semibold').fontSize(13).fillColor(C.text).text(input.licenseName, M, y0, { continued: false });
  const nameW = doc.widthOfString(input.licenseName);
  const badge = input.exclusive ? 'Exclusiva' : 'No exclusiva';
  doc.font('semibold').fontSize(8.5);
  const bw = doc.widthOfString(badge) + 16;
  const bx = M + nameW + 10;
  doc.roundedRect(bx, y0 + 1, bw, 15, 7.5).fill(input.exclusive ? C.accent : C.panel);
  doc.fillColor(input.exclusive ? C.ink : C.muted).text(badge, bx, y0 + 4.5, { width: bw, align: 'center' });
  doc.x = M;
  doc.y = y0 + 30;

  // ── Resumen: partes y datos de la compra ───────────────────────────────
  const cols = 2;
  const gap = 12;
  const cellW = (CONTENT_W - gap * (cols - 1)) / cols;
  const cells: [string, string, string?][] = [
    ['Licenciante', input.producer],
    ['Licenciatario', input.customerName, input.customerEmail],
    ['Archivos entregados', input.files],
    ['Precio pagado', input.price],
    ['Fecha', input.date],
    ['Pedido', input.orderNumber],
  ];
  const pad = 12;
  const cellH = (c: [string, string, string?]) => {
    doc.font('semibold').fontSize(10.5);
    let h = pad + 12 + doc.heightOfString(c[1], { width: cellW - 2 * pad });
    if (c[2]) h += 2 + doc.font('regular').fontSize(9).heightOfString(c[2], { width: cellW - 2 * pad });
    return h + pad;
  };
  for (let i = 0; i < cells.length; i += cols) {
    const row = cells.slice(i, i + cols);
    const h = Math.max(...row.map(cellH));
    ensure(h + gap);
    const top = doc.y;
    row.forEach((c, j) => {
      const x = M + j * (cellW + gap);
      doc.roundedRect(x, top, cellW, h, 6).fill(C.panel);
      doc.font('regular').fontSize(8).fillColor(C.muted).text(c[0], x + pad, top + pad, { width: cellW - 2 * pad });
      doc.font('semibold').fontSize(10.5).fillColor(C.ink).text(c[1], x + pad, top + pad + 12, { width: cellW - 2 * pad });
      if (c[2]) doc.font('regular').fontSize(9).fillColor(C.muted).text(c[2], { width: cellW - 2 * pad });
    });
    doc.x = M;
    doc.y = top + h + gap;
  }

  // ── Condiciones ────────────────────────────────────────────────────────
  doc.moveDown(0.8);
  sectionTitle(doc, 'Condiciones', ensure);
  const terms = input.terms.replaceAll('[Productor]', input.producer);
  const blocks = parseRichText(terms);
  // Las condiciones suelen abrir con «## <nombre de la licencia>», que ya figura bajo el título.
  const first = blocks[0];
  if (first?.type === 'heading' && first.text.toLowerCase().startsWith(input.licenseName.toLowerCase())) blocks.shift();
  for (const block of blocks) {
    if (block.type === 'heading') {
      ensure(48);
      doc.moveDown(0.5).font('semibold').fontSize(11).fillColor(C.ink).text(block.text, M, doc.y, { width: CONTENT_W });
      doc.moveDown(0.35);
    } else if (block.type === 'paragraph') {
      doc.font('regular').fontSize(9.5).fillColor(C.text).text(block.text, M, doc.y, { width: CONTENT_W, lineGap: 2.5 });
      doc.moveDown(0.6);
    } else {
      block.items.forEach((item, n) => {
        doc.font('regular').fontSize(9.5);
        const indent = 18;
        const h = doc.heightOfString(item, { width: CONTENT_W - indent, lineGap: 2.5 });
        ensure(h + 6);
        const top = doc.y;
        if (block.ordered) {
          doc.font('semibold').fillColor(C.accentInk).text(`${n + 1}.`, M, top, { width: indent - 4 });
        } else {
          doc.circle(M + 4, top + 5.5, 2.2).fill(C.accent);
        }
        doc.font('regular').fillColor(C.text).text(item, M + indent, top, { width: CONTENT_W - indent, lineGap: 2.5 });
        doc.y = Math.max(doc.y, top + h) + 4;
      });
      doc.x = M;
      doc.moveDown(0.4);
    }
  }

  if (input.exclusive) {
    const note = 'Las licencias no exclusivas de esta obra concedidas antes de la presente siguen siendo válidas en sus propios términos.';
    doc.font('regular').fontSize(9);
    const h = doc.heightOfString(note, { width: CONTENT_W - 28, lineGap: 2 }) + 20;
    ensure(h + 10);
    doc.moveDown(0.4);
    const top = doc.y;
    doc.rect(M, top, CONTENT_W, h).fill(C.panel);
    doc.rect(M, top, 3, h).fill(C.accent);
    doc.fillColor(C.text).text(note, M + 16, top + 10, { width: CONTENT_W - 28, lineGap: 2 });
    doc.x = M;
    doc.y = top + h;
  }

  // ── Validez ────────────────────────────────────────────────────────────
  doc.moveDown(1.6);
  ensure(60);
  doc.moveTo(M, doc.y).lineTo(M + CONTENT_W, doc.y).lineWidth(0.6).strokeColor(C.rule).stroke();
  doc.moveDown(0.8);
  doc.font('regular').fontSize(8.5).fillColor(C.muted).text(
    `Documento generado electrónicamente por ${input.producer} al completarse el pago del pedido ${input.orderNumber}. ` +
      `Su validez puede comprobarse con el número de licencia ${input.licenseNumber}.`,
    M, doc.y, { width: CONTENT_W, lineGap: 2 },
  );

  // ── Cabecera y pie en todas las páginas ────────────────────────────────
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // escribir en el margen sin que pdfkit abra otra página

    doc.rect(0, 0, A4.width, HEADER_H).fill(C.ink);
    doc.rect(0, HEADER_H, A4.width, 3).fill(C.accent);
    doc.font('display').fontSize(26).fillColor(C.white).text(input.producer, M, 30, { width: CONTENT_W * 0.6, lineBreak: false, ellipsis: true });
    doc.font('regular').fontSize(8).fillColor('#a2aaa0').text('Licencia nº', M, 34, { width: CONTENT_W, align: 'right' });
    doc.font('mono').fontSize(11).fillColor(C.accent).text(input.licenseNumber, M, 46, { width: CONTENT_W, align: 'right' });

    const fy = A4.height - FOOTER_H;
    doc.moveTo(M, fy).lineTo(A4.width - M, fy).lineWidth(0.6).strokeColor(C.rule).stroke();
    doc.font('regular').fontSize(7.5).fillColor(C.faint);
    doc.text(`${input.producer} · ${input.title} · ${input.licenseName}`, M, fy + 12, { width: CONTENT_W * 0.75, lineBreak: false, ellipsis: true });
    doc.text(`Página ${i - range.start + 1} de ${range.count}`, M, fy + 12, { width: CONTENT_W, align: 'right', lineBreak: false });

    doc.page.margins.bottom = savedBottom;
  }

  doc.end();
  await new Promise<void>((resolve, reject) => {
    out.once('finish', resolve);
    out.once('error', reject);
  });
}

function sectionTitle(doc: PDFKit.PDFDocument, text: string, ensure: (h: number) => void) {
  ensure(60);
  const top = doc.y;
  doc.rect(M, top + 2, 3, 13).fill(C.accent);
  doc.font('condensed').fontSize(13).fillColor(C.ink).text(text, M + 11, top, { width: CONTENT_W - 11 });
  doc.x = M;
  doc.moveDown(0.6);
}

/** Tamaño del título para que quepa en dos líneas como mucho. */
function fitSize(doc: PDFKit.PDFDocument, text: string, max: number, min: number) {
  doc.font('display');
  for (let s = max; s > min; s -= 2) {
    doc.fontSize(s);
    if (doc.heightOfString(text, { width: CONTENT_W, lineGap: -2 }) <= s * 2.4) return s;
  }
  return min;
}
