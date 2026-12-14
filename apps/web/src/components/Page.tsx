import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon';
import s from './Page.module.css';

/** Sección con título y, opcionalmente, un enlace «ver todo» a la derecha. */
export function Section({
  title,
  link,
  children,
  id,
}: {
  title?: string;
  link?: { to: string; label: string };
  children: ReactNode;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} className={`container ${s.section}`} aria-labelledby={headingId}>
      {(title || link) && (
        <div className={s.sectionHead}>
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
