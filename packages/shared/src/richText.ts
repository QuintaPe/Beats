/**
 * Formato de texto simple para los contenidos editables (servicios): sin HTML ni dependencias.
 *
 * - `## Título` → subtítulo
 * - `- elemento` (o `* `, `• `) → lista
 * - `1. elemento` (o `1) `) → lista numerada
 * - Una línea en blanco separa párrafos; las líneas seguidas de un párrafo se unen con un espacio.
 *
 * Devuelve bloques de texto plano: quien los pinta (React, correo) decide el marcado y escapa el contenido.
 */
export type RichBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] };

const BULLET = /^[-*•]\s+(.*)$/;
const NUMBERED = /^\d{1,3}[.)]\s+(.*)$/;
const HEADING = /^#{1,3}\s+(.*)$/;

export function parseRichText(src: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let paragraph: string[] = [];
  let list: { type: 'list'; ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
    if (list) blocks.push(list);
    paragraph = [];
    list = null;
  };

  for (const raw of src.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', text: heading[1]!.trim() });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const ordered = !!numbered;
      if (paragraph.length || (list && list.ordered !== ordered)) flush();
      list ??= { type: 'list', ordered, items: [] };
      list.items.push(item[1]!.trim());
      continue;
    }
    if (list) flush();
    paragraph.push(line);
  }
  flush();
  return blocks;
}
