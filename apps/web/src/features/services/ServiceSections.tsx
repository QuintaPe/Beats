import { ButtonLink } from '../../components/Button';
import { RichText } from '../../components/RichText';
import s from './ServiceSections.module.css';

/** «Información importante antes de contratar» de un apartado (texto de los ajustes del sitio). */
export function ImportantInfo({ text, id }: { text: string; id: string }) {
  if (!text.trim()) return null;
  return (
    <section className={`container ${s.block}`} aria-labelledby={id}>
      <div className={s.info}>
        <h2 id={id} className={s.title}>
          Información importante antes de contratar
        </h2>
        <RichText text={text} />
      </div>
    </section>
  );
}

/** Cierre «¿Tienes un proyecto en mente?» con el botón al formulario de contacto. */
export function ContactCta({ title, body }: { title: string; body: string }) {
  if (!title.trim()) return null;
  return (
    <section className={`container ${s.block}`} aria-labelledby="cta-contacto">
      <div className={s.cta}>
        <div className={s.ctaText}>
          <h2 id="cta-contacto" className={s.ctaTitle}>
            {title}
          </h2>
          {body.trim() && <RichText text={body} />}
        </div>
        <ButtonLink to="/contacto" variant="primary" size="lg" icon="mail">
          Contactar
        </ButtonLink>
      </div>
    </section>
  );
}
