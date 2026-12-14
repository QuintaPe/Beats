import { ButtonLink } from '../components/Button';
import { Seo } from '../lib/seo';
import s from './NotFoundPage.module.css';

/** Una línea plana de onda: «sin señal». Puntos fijos para que no cambie entre renderizados. */
const FLAT = Array.from({ length: 64 }, (_, i) => (i > 26 && i < 34 ? [0.35, 0.8, 0.55, 1, 0.6, 0.3, 0.15][i - 27]! : 0.04));

/** 404: «sin señal» con la estética de un equipo y salidas a las secciones principales. */
export default function NotFoundPage({ what }: { what?: string }) {
  return (
    <div className={`container ${s.wrap}`}>
      <Seo title="Página no encontrada" noindex />
      <div className={s.screen}>
        <span className={s.status}>
          <span className="led led-rec" aria-hidden="true" />
          Sin señal · Error 404
        </span>
        <div className={s.wave} aria-hidden="true">
          {FLAT.map((h, i) => (
            <span key={i} style={{ height: `${h * 100}%` }} />
          ))}
        </div>
        <h1 className={s.title}>No encontramos lo que buscas</h1>
        <p className={s.text}>{what ?? 'La página no existe o se ha movido.'}</p>
        <div className={s.actions}>
          <ButtonLink to="/" variant="primary" iconRight="arrowRight">
            Ir al inicio
          </ButtonLink>
          <ButtonLink to="/beats" variant="secondary">
            Ver los beats
          </ButtonLink>
          <ButtonLink to="/contacto" variant="ghost">
            Contacto
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
