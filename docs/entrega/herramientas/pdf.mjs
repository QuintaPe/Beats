// HTML → PDF A4 (Chromium de Playwright). Uso: node pdf.mjs <origen.html> <salida.pdf> "<pie de página>".
// Agrupa cada título con su contenido para que no se parta entre páginas y aplica el espaciado de impresión.
import { chromium } from '@playwright/test';
const [src, out, label] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 643, height: 956 } });
await p.emulateMedia({ media: 'print' });
await p.goto('file://' + src, { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
const report = await p.evaluate(() => {
  const PAGE = 956, KEEP = 0.5;
  const st = document.createElement('style');
  st.textContent = `
    html { font-size: 9.8pt; line-height: 1.68; }
    h1 { margin: 0 0 8mm; }
    h2 { margin: 10mm 0 3.5mm; }
    h3 { margin: 7mm 0 2.2mm; }
    p { margin: 0 0 3.8mm; }
    ul, ol { margin: 0 0 5mm; }
    li { margin-bottom: 1.8mm; }
    .steps > li { margin-bottom: 3.4mm; }
    table { margin: 3mm 0 7mm; }
    th { padding: 2.2mm 2.8mm; }
    td { padding: 2.5mm 2.8mm; line-height: 1.55; }
    td.nw, th.nw { white-space: nowrap; }
    .lead { margin-bottom: 8mm; line-height: 1.6; }
    .note, .tip, .warn { margin: 4mm 0 7mm; padding: 3.5mm 5mm; }
    figure { margin: 5mm 0 9mm; }
    figcaption { margin-top: 2.5mm; }
    pre { margin: 2mm 0 6mm; padding: 4mm 5mm; line-height: 1.55; }
    .duo { gap: 7mm; }
    .phones { gap: 7mm; }
    .grid2 { gap: 5mm; margin-bottom: 7mm; }
    .card { padding: 4mm 5mm; }
    .keep { margin-bottom: 5mm; }
    h1, h2, h3, .lead { break-after: avoid; } p { orphans: 3; widows: 3; }
    .flow-chapter { margin-top: 14mm; padding-top: 9mm; border-top: 1.5px solid #1d1b19; }`;
  document.head.append(st);
  // Importes y celdas cortas: nunca se parten.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) n.nodeValue = n.nodeValue.replace(/(\d) (€|kB|MB|GB|kbps|px|min|mm)/g, '$1 $2');
  for (const c of document.querySelectorAll('td, th')) if (c.textContent.trim().length <= 18 && !c.querySelector('code')) c.classList.add('nw');
  // Capítulos seguidos fluyen, salvo tras índice/portadilla.
  const secs = [...document.querySelectorAll('body > section')];
  secs.forEach((s, i) => { const prev = secs[i - 1];
    const afterBreak = prev && (prev.querySelector('.toc') || prev.classList.contains('part') || prev.classList.contains('cover'));
    if (s.classList.contains('chapter') && !s.querySelector('.toc') && !afterBreak) { s.classList.remove('chapter');
      if (s.querySelector(':scope > h1')) s.classList.add('flow-chapter'); } });
  // Bloques: cada título con su contenido.
  let groups = 0;
  for (const s of document.querySelectorAll('section')) {
    if (s.classList.contains('cover') || s.classList.contains('part')) continue;
    let block = null;
    for (const el of [...s.children]) {
      if (/^H[123]$/.test(el.tagName) || !block) { block = document.createElement('div'); block.className = 'block'; el.before(block); groups++; }
      block.append(el); } }
  for (const blk of [...document.querySelectorAll('.block')]) {
    if (blk.querySelector(':scope > h1') && blk.nextElementSibling?.classList.contains('block')) {
      const pair = document.createElement('div'); pair.className = 'block'; blk.before(pair); pair.append(blk, blk.nextElementSibling); } }
  let split = 0;
  for (const blk of document.querySelectorAll('.block')) { if (blk.offsetHeight < PAGE * KEEP) blk.style.breakInside = 'avoid'; else split++; }
  for (const t of document.querySelectorAll('table, figure, pre, .note, .tip, .warn, .card, .diagram, .duo, .phones, .keep')) { if (t.offsetHeight < PAGE * 0.9) t.style.breakInside = 'avoid'; }
  return { groups, split };
});
console.log('bloques:', report.groups, '· grandes:', report.split);
const foot = `<div style="width:100%;font-family:sans-serif;font-size:7.5pt;color:#8a847c;padding:0 20mm;display:flex;justify-content:space-between">
  <span>${label}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
await p.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
  headerTemplate: '<span></span>', footerTemplate: foot, margin: { top: '22mm', bottom: '22mm', left: '20mm', right: '20mm' } });
await b.close();
