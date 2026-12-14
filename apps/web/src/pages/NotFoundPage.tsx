import { ButtonLink } from '../components/Button';
import { BeatGrid } from '../features/catalog/BeatCard';
import { useBeatShelf } from '../features/catalog/useBeatShelf';
import { Seo } from '../lib/seo';
import s from './NotFoundPage.module.css';

/** Beats para no irse con las manos vacías: los destacados (o los últimos), si hay. */
function Suggestions() {
  const { beats } = useBeatShelf();
  if (beats.length === 0) return null;
  return (
    <section className={`container ${s.more}`} aria-labelledby="mientras-tanto">
      <h2 id="mientras-tanto" className={s.moreTitle}>
        Mientras tanto, <span className={s.hit}>dale al play</span>
      </h2>
      <BeatGrid beats={beats} shelf />
    </section>
  );
}

/** 404: titular de flyer con un «404» gigante en contorno, salidas a las secciones principales y beats para escuchar. */
export default function NotFoundPage({ what }: { what?: string }) {
  return (
    <>
      <Seo title="Página no encontrada" noindex />
      <section className={s.hero} aria-labelledby="no-encontrada">
        <div className={`container ${s.grid}`}>
          <span className={s.big} aria-hidden="true">
            404
          </span>
          <div className={s.body}>
            <p className={s.kicker}>Error 404 · Página no encontrada</p>
            <h1 id="no-encontrada" className={s.title}>
              Este tema <span className={s.hit}>no está en la lista</span>
            </h1>
            <p className={s.text}>{what ?? 'La página no existe o se ha movido.'}</p>
            <div className={s.actions}>
              <ButtonLink to="/" variant="primary" size="lg" iconRight="arrowRight">
                Ir al inicio
              </ButtonLink>
              <ButtonLink to="/beats" variant="secondary" size="lg">
                Ver los beats
              </ButtonLink>
              <ButtonLink to="/contacto" variant="ghost" size="lg">
                Contacto
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
      <Suggestions />
    </>
  );
}
