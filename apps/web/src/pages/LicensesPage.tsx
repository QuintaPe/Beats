import { Link } from 'react-router';
import { ButtonLink } from '../components/Button';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { LicenseCard, licenseGridClass } from '../features/beat/LicenseCard';
import { useLicenses } from '../features/catalog/api';
import { useSiteName } from '../features/site/useSiteSettings';
import { formatMoney } from '../lib/format';
import { licensesMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './LicensesPage.module.css';

/** Dudas habituales, respondidas con cómo funciona la tienda (no son condiciones legales: esas van en cada licencia). */
const FAQ = [
  {
    q: '¿El precio es el mismo en todos los beats?',
    a: 'Los precios de esta página son orientativos: cada beat puede tener su propio precio por licencia. El precio final lo ves en la ficha del beat.',
  },
  {
    q: '¿Puede comprar el mismo beat otro artista?',
    a: 'Sí, con las licencias no exclusivas: se pueden vender a varios artistas. La exclusiva solo se vende una vez y, al comprarla, el beat deja de estar a la venta.',
  },
  {
    q: '¿Cómo recibo los archivos?',
    a: 'Al completar el pago tienes la descarga en tu cuenta y en el correo de confirmación, con los archivos que incluye tu licencia.',
  },
  {
    q: '¿Dónde leo las condiciones completas?',
    a: 'En cada licencia, en «Condiciones completas». Ahí está todo lo que puedes y no puedes hacer con el beat.',
  },
];

/** `/licencias`: cabecera con la guía rápida (cada licencia, para qué sirve y su precio), la comparativa y dudas. */
export default function LicensesPage() {
  const { data, isPending, isError, error, refetch } = useLicenses();
  const siteName = useSiteName();
  return (
    <>
      <Seo {...licensesMeta()} siteName={siteName} />

      <section className={s.hero} aria-labelledby="licencias-titulo">
        <div className={`container ${s.heroGrid}`}>
          <div>
            <p className={s.kicker}>
              <Link to="/beats">Beats</Link> · Licencias
            </p>
            <h1 id="licencias-titulo" className={s.title}>
              Tu beat, <span className={s.titleHit}>tus reglas</span>
            </h1>
            <p className={s.lead}>
              Elige cómo vas a usar el beat: desde tu primer lanzamiento hasta quedártelo en exclusiva. Todas incluyen descarga inmediata.
            </p>
          </div>

          {/* Guía rápida: cada licencia en una línea, enlazada a su tarjeta de la comparativa. */}
          {data && data.length > 0 && (
            <ol className={s.guide} aria-label="Guía rápida">
              {data.map((l) => (
                <li key={l.id}>
                  <a href={`#licencia-${l.id}`} className={s.guideRow}>
                    <span className={s.guideName}>
                      {l.name}
                      {l.isExclusive && <span className={s.guideFlag}>Exclusiva</span>}
                    </span>
                    <span className={s.guideDesc}>{l.description}</span>
                    <span className={`${s.guidePrice} tnum`}>{formatMoney(l.defaultPriceCents)}</span>
                  </a>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className={`container ${s.compare}`} aria-labelledby="comparativa">
        <div className={s.sectionHead}>
          <h2 id="comparativa" className={s.sectionTitle}>
            Compara
          </h2>
          <p className={s.note}>Precios orientativos: el precio final de cada licencia lo ves en la ficha del beat.</p>
        </div>
        {isPending ? (
          <Skeleton height={420} radius="var(--r-lg)" />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <ul className={licenseGridClass}>
            {data.map((l) => (
              <LicenseCard key={l.id} id={`licencia-${l.id}`} license={l} priceCents={l.defaultPriceCents} />
            ))}
          </ul>
        )}
      </section>

      <section className={`container ${s.faqBlock}`} aria-labelledby="dudas">
        <h2 id="dudas" className={s.sectionTitle}>
          Dudas
        </h2>
        <div className={s.faq}>
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>
                {f.q} <Icon name="chevronDown" size={18} />
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={`container ${s.ctaBlock}`} aria-labelledby="encuentra">
        <div className={s.cta}>
          <h2 id="encuentra" className={s.ctaTitle}>
            Ahora, <span className={s.titleHit}>encuentra tu beat</span>
          </h2>
          <ButtonLink to="/beats" variant="primary" size="lg" iconRight="arrowRight">
            Ver todos los beats
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
