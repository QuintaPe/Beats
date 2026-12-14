import type { ReactNode } from 'react';
import { useSiteName } from '../features/site/useSiteSettings';
import s from './SplitLayout.module.css';

/**
 * Pantalla partida en dos, sin tarjeta (acceso y contacto). En escritorio: a la izquierda, a sangre y alineada con el
 * logo, la franja de marca (negro, la luz verde del estudio desde la esquina, una tira de luz en el borde y el nombre
 * en la cursiva de los flyers, en contorno, de fondo; ADR-0015); a la derecha, el contenido sobre el fondo.
 *
 * `sideOnMobile`: en móvil la franja se muestra encima del contenido (contacto, donde lleva el h1). Si no, es
 * decorativa (`aria-hidden`) y en móvil desaparece (acceso).
 */
export function SplitLayout({ side, children, sideOnMobile = false }: { side: ReactNode; children: ReactNode; sideOnMobile?: boolean }) {
  const name = useSiteName();
  return (
    <div className={sideOnMobile ? `${s.wrap} ${s.stack}` : s.wrap}>
      <div className={s.side} aria-hidden={sideOnMobile ? undefined : true}>
        <span className={s.mark} aria-hidden="true">
          {name}
        </span>
        <div className={s.sideBody}>{side}</div>
      </div>
      <div className={s.main}>
        <div className={s.content}>{children}</div>
      </div>
    </div>
  );
}

export const splitStyles = s;
