import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon';
import s from './Page.module.css';

export const pageStyles = s;

/** Cabecera de página. `eyebrow` admite una ruta de navegación (p. ej. «Beats / Licencias» con enlace). */
export function PageHeader({ eyebrow, title, lead, actions }: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <header className={`container ${s.header}`}>
      {eyebrow && <p className="label">{eyebrow}</p>}
      <div className={s.headerRow}>
        <h1 className={s.title}>{title}</h1>
        {actions}
      </div>
      {lead && <p className={s.lead}>{lead}</p>}
    </header>
  );
}

/**
 * Sección con cabecera tipo canal de mesa. `index` es el rótulo corto que la precede (p. ej. «CH 01»); es decorativo
 * para lectores de pantalla, que leen solo el título.
 */
export function Section({
  title,
  index,
  link,
  children,
  id,
}: {
  title?: string;
  index?: string;
  link?: { to: string; label: string };
  children: ReactNode;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`container ${s.section}`} aria-labelledby={headingId}>
      {(title || link) && (
        <div className={s.sectionHead}>
          {index && title && (
            <span className={s.sectionIndex} aria-hidden="true">
              {index}
            </span>
          )}
          {title && (
            <h2 id={headingId} className={s.sectionTitle}>
              {title}
            </h2>
          )}
          {link && (
            <Link to={link.to} className={s.sectionLink}>
              {link.label} <Icon name="arrowRight" size={16} />
            </Link>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

/** Texto plano multipárrafo (sin HTML): los párrafos se separan con una línea en blanco. */
export function Prose({ text }: { text: string }) {
  return (
    <div className={s.prose}>
      {text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i} style={{ whiteSpace: 'pre-line' }}>
            {p}
          </p>
        ))}
    </div>
  );
}
