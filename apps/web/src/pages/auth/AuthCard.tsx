import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { SplitLayout, splitStyles as split } from '../../components/SplitLayout';
import s from './AuthCard.module.css';

/** Lo que ofrece la cuenta: se repite en todas las pantallas de acceso para recordar para qué sirve. */
const PERKS = ['Tus beats y productos comprados, listos para descargar', 'Los contratos de licencia en PDF', 'El historial de tus pedidos'];

/**
 * Marco de las pantallas de acceso (entrar, registro, recuperar contraseña…), sin tarjeta: pantalla partida
 * (`SplitLayout`) con la franja de marca, decorativa, a la izquierda y el formulario a la derecha.
 */
export function AuthCard({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <SplitLayout
      side={
        <>
          <span className={split.kicker}>Tu cuenta</span>
          <p className={split.display}>Tus licencias y descargas, en un solo sitio.</p>
          <ul className={split.checks}>
            {PERKS.map((p) => (
              <li key={p}>
                <Icon name="check" size={16} />
                {p}
              </li>
            ))}
          </ul>
        </>
      }
    >
      <div className={s.head}>
        <h1 className={s.title}>{title}</h1>
        {lead && <p className={s.lead}>{lead}</p>}
      </div>
      {children}
      {footer && <p className={s.footer}>{footer}</p>}
    </SplitLayout>
  );
}

export const linkStyle = { color: 'var(--c-accent)', textDecoration: 'underline', textUnderlineOffset: 3 } as const;
