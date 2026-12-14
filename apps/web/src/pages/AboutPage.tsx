import { Link } from 'react-router';
import { DEFAULT_SITE_NAME } from '@beats/shared';
import { ButtonLink } from '../components/Button';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Page';
import { socialLinks, useSiteSettings } from '../features/site/useSiteSettings';
import { aboutMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './AboutPage.module.css';

/** Lo que hace el estudio: los mismos tres apartados que la portada, en corto. */
const AREAS = [
  { to: '/servicios-online', title: 'Servicios online', text: 'Mezcla, master, plantillas vocales y beats a medida.' },
  { to: '/estudio', title: 'Estudio en Palma', text: 'Grabación con mezcla y mastering incluidos.' },
  { to: '/productos', title: 'Productos digitales', text: 'Drumkits y plantillas vocales para FL Studio.' },
];

/**
 * `/sobre-nosotros`: la historia (texto de Ajustes) y, al lado, la ficha del estudio con las redes configuradas.
 * El primer párrafo se destaca como entradilla.
 */
export default function AboutPage() {
  const { data: settings, isPending, isError, error, refetch } = useSiteSettings();
  const name = settings?.producerName ?? DEFAULT_SITE_NAME;
  const paragraphs = (settings?.aboutBody ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const socials = socialLinks(settings);

  return (
    <>
      <Seo {...aboutMeta({ producerName: name, heroTagline: '', aboutBody: settings?.aboutBody ?? '' })} siteName={name} />
      <PageHeader eyebrow="Sobre nosotros" title={settings?.aboutTitle || name} />
      <div className={`container ${s.layout}`}>
        <div className={s.story}>
          {isPending ? (
            <Skeleton height={200} />
          ) : isError ? (
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : paragraphs.length > 0 ? (
            paragraphs.map((p, i) => (
              <p key={i} className={i === 0 ? s.lead : undefined}>
                {p}
              </p>
            ))
          ) : (
            <p className={s.lead}>Muy pronto contaremos aquí nuestra historia.</p>
          )}
          <div className={s.actions}>
            <ButtonLink to="/contacto" variant="primary" iconRight="arrowRight">
              Hablemos
            </ButtonLink>
            <ButtonLink to="/beats" variant="secondary">
              Escuchar beats
            </ButtonLink>
          </div>
        </div>

        <aside className={s.sheet} aria-labelledby="ficha-titulo">
          <h2 id="ficha-titulo" className={s.sheetHead}>
            <span className="led led-on" aria-hidden="true" />
            {name}
          </h2>
          <dl className={s.sheetList}>
            <div className={s.sheetRow}>
              <dt className="label">Estudio</dt>
              <dd>Palma de Mallorca</dd>
            </div>
            <div className={s.sheetRow}>
              <dt className="label">Trabajamos</dt>
              <dd>En el estudio o a distancia</dd>
            </div>
            <div className={s.sheetRow}>
              <dt className="label">Hacemos</dt>
              <dd>Grabación · Mezcla · Master · Beats</dd>
            </div>
            {socials.length > 0 && (
              <div className={s.sheetRow}>
                <dt className="label">Redes</dt>
                <dd>
                  <ul className={s.socials}>
                    {socials.map(([label, url]) => (
                      <li key={label}>
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {label}
                          <Icon name="external" size={12} aria-hidden="true" />
                          <span className="visually-hidden">(se abre en otra pestaña)</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
        </aside>
      </div>

      <section className={`container ${s.areasBlock}`} aria-labelledby="que-hacemos">
        <h2 id="que-hacemos" className={s.areasTitle}>
          Qué hacemos
        </h2>
        <ol className={s.areas}>
          {AREAS.map((a, i) => (
            <li key={a.to}>
              <Link to={a.to} className={s.area}>
                <span className={s.channel} aria-hidden="true">
                  CH {String(i + 1).padStart(2, '0')}
                </span>
                <span className={s.areaTitle}>{a.title}</span>
                <span className={s.areaText}>{a.text}</span>
                <Icon name="arrowRight" size={18} className={s.arrow} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
