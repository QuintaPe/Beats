import type { ReactNode } from 'react';
import { useSiteName } from '../../features/site/useSiteSettings';
import s from './AuthCard.module.css';

/** Lo que ofrece la cuenta: se repite en todas las pantallas de acceso para recordar para qué sirve. */
const PERKS = ['Tus beats y productos comprados, listos para descargar', 'Los contratos de licencia en PDF', 'El historial de tus pedidos'];

/**
 * Marco de las pantallas de acceso (entrar, registro, recuperar contraseña…): el formulario en un panel y, en
 * escritorio, una franja con la marca y lo que da la cuenta.
 */
export function AuthCard({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const name = useSiteName();
  return (
    <div className={s.wrap}>
      <div className={s.frame}>
        <div className={s.side} aria-hidden="true">
          <span className={s.sideHead}>
            <span className="led led-on" />
            {name} · Cuenta
          </span>
          <p className={s.sideTitle}>Tus licencias y descargas, en un solo sitio.</p>
          <ul className={s.perks}>
            {PERKS.map((p, i) => (
              <li key={p}>
                <span className={s.perkIndex}>{String(i + 1).padStart(2, '0')}</span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className={s.card}>
          <div className={s.head}>
            <h1 className={s.title}>{title}</h1>
            {lead && <p className={s.lead}>{lead}</p>}
          </div>
          {children}
        </div>
      </div>
      {footer && <p className={s.footer}>{footer}</p>}
    </div>
  );
}

export const linkStyle = { color: 'var(--c-accent)', textDecoration: 'underline', textUnderlineOffset: 3 } as const;
