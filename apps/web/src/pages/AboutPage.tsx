import { DEFAULT_SITE_NAME } from '@beats/shared';
import { ButtonLink } from '../components/Button';
import { ABOUT_GENRES, ABOUT_HEADLINE, ABOUT_LEAD, ABOUT_QUOTE, ABOUT_RULES, ABOUT_STATS, ABOUT_TIMELINE } from '../features/about/story';
import { ContactCta } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { aboutMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './AboutPage.module.css';

/**
 * `/sobre-nosotros`, con actitud: titular enorme en dos golpes, cinta de estilos, cifras, la historia por años, una
 * frase a todo el ancho y «Nuestras reglas»; cierra con el bloque de contacto. Los textos viven en
 * `features/about/story.ts` (provisionales); si Ajustes tiene texto «Sobre nosotros», su primer párrafo es la entradilla.
 */
export default function AboutPage() {
  const { data: settings } = useSiteSettings();
  const name = settings?.producerName ?? DEFAULT_SITE_NAME;
  const customLead = (settings?.aboutBody ?? '').split(/\n{2,}/)[0]?.trim();
  const [first, second] = ABOUT_HEADLINE;

  return (
    <>
      <Seo {...aboutMeta({ producerName: name, heroTagline: '', aboutBody: settings?.aboutBody || ABOUT_LEAD })} siteName={name} />

      <section className={s.hero} aria-labelledby="sobre-titulo">
        <div className="container">
          <p className={s.kicker}>{name} · Palma de Mallorca</p>
          <h1 id="sobre-titulo" className={s.title}>
            <span>{first}</span> <span className={s.titleHit}>{second}</span>
          </h1>
          <div className={s.heroFoot}>
            <p className={s.lead}>{customLead || ABOUT_LEAD}</p>
            <div className={s.actions}>
              <ButtonLink to="/contacto" variant="primary" size="lg" iconRight="arrowRight">
                Vamos a por tu tema
              </ButtonLink>
              <ButtonLink to="/beats" variant="secondary" size="lg">
                Escuchar beats
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* Cinta de estilos: decorativa, se repite para que el desplazamiento no tenga cortes. */}
      <div className={s.ticker} aria-label={`Estilos: ${ABOUT_GENRES.join(', ')}`}>
        <div className={s.tickerTrack} aria-hidden="true">
          {[0, 1].map((n) => (
            <ul key={n}>
              {ABOUT_GENRES.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      <div className="container">
        <dl className={s.stats}>
          {ABOUT_STATS.map((x) => (
            <div key={x.label}>
              <dt>{x.label}</dt>
              <dd>{x.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <section className={`container ${s.history}`} aria-labelledby="historia">
        <h2 id="historia" className={s.sectionTitle}>
          Cómo llegamos hasta aquí
        </h2>
        <ol className={s.timeline}>
          {ABOUT_TIMELINE.map((x, i) => (
            <li key={x.year} className={i === ABOUT_TIMELINE.length - 1 ? s.now : undefined}>
              <span className={s.year} aria-hidden="true">
                {x.year}
              </span>
              <div className={s.chapter}>
                <h3 className={s.chapterTitle}>
                  <span className="visually-hidden">{x.year}: </span>
                  {x.title}
                </h3>
                <p>{x.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <figure className={s.quoteBand}>
        <div className="container">
          <blockquote className={s.quote}>
            <p>{ABOUT_QUOTE}</p>
          </blockquote>
          <figcaption className={s.quoteBy}>{name}</figcaption>
        </div>
      </figure>

      <section className={`container ${s.rulesBlock}`} aria-labelledby="reglas">
        <h2 id="reglas" className={s.sectionTitle}>
          Nuestras reglas
        </h2>
        <ol className={s.rules}>
          {ABOUT_RULES.map((x) => (
            <li key={x.title}>
              <h3 className={s.ruleTitle}>{x.title}</h3>
              <p>{x.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
