import { parseRichText } from '@beats/shared';
import s from './RichText.module.css';

/**
 * Muestra un texto en el formato simple de los contenidos editables (ver `parseRichText`): subtítulos, listas,
 * listas numeradas y párrafos. Todo se pinta como texto de React, así que no hay forma de inyectar HTML.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = parseRichText(text);
  if (!blocks.length) return null;
  return (
    <div className={[s.root, className].filter(Boolean).join(' ')}>
      {blocks.map((b, i) => {
        if (b.type === 'heading') return <h3 key={i} className={s.heading}>{b.text}</h3>;
        if (b.type === 'paragraph') return <p key={i}>{b.text}</p>;
        const items = b.items.map((it, j) => <li key={j}>{it}</li>);
        return b.ordered ? <ol key={i} className={s.list}>{items}</ol> : <ul key={i} className={s.list}>{items}</ul>;
      })}
    </div>
  );
}
