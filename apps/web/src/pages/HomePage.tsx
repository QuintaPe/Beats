import { Link } from 'react-router';
import { ButtonLink } from '../components/Button';
import { Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Section } from '../components/Page';
import { BeatGrid } from '../features/catalog/BeatCard';
import { MiniWave } from '../features/player/MiniWave';
import { PlayButton } from '../features/player/PlayButton';
import { usePlayerTime, useTrackStatus } from '../features/player/PlayerProvider';
import { formatDuration, formatKeyLabel } from '../lib/format';
import { useFeatured } from '../features/catalog/api';
import { useBeatShelf } from '../features/catalog/useBeatShelf';
import { useProducts } from '../features/products/api';
import { ProductGrid, ProductShowcase } from '../features/products/ProductCard';
import { ContactCta } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { DEFAULT_SITE_NAME, type BeatListItem } from '@beats/shared';
import { homeMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './HomePage.module.css';

/** Accesos a los tres apartados del negocio (D-45). Textos fijos (D-49). */
const AREAS: { to: string; title: string; text: string; cta: string }[] = [
  {
    to: '/servicios-online',
    title: 'Servicios online',
    text: 'Mezcla, master, plantillas vocales y beats personalizados sin necesidad de venir al estudio: envíanos tus archivos y cuéntanos qué buscas.',
    cta: 'Ver servicios online',
  },
  {
    to: '/estudio',
    title: 'Estudio en Palma',
    text: 'Sesiones de grabación en nuestro estudio de Palma de Mallorca, con mezcla y mastering incluidos en todos los paquetes.',
    cta: 'Ver paquetes de estudio',
  },
  {
    to: '/productos',
    title: 'Productos digitales',
    text: 'Drumkits y plantillas vocales para FL Studio, con pago seguro y descarga inmediata.',
    cta: 'Ver productos',
  },
];

/** Franja bajo la portada: lo que es verdad para cualquier cliente, sin cifras inventadas. */
const PROMISES: { icon: 'mail' | 'music' | 'download' | 'lock'; text: string }[] = [
  { icon: 'music', text: 'Mezcla y master incluidos en el estudio' },
  { icon: 'mail', text: 'Trabajamos contigo a distancia' },
  { icon: 'download', text: 'Beats y productos con descarga inmediata' },
  { icon: 'lock', text: 'Pago seguro con Stripe' },
];

const GridSkeleton = () => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
      gap: 'var(--s-5)',
    }}
  >
    {Array.from({ length: 4 }, (_, i) => (
      <Skeleton key={i} height={260} radius="var(--r-md)" />
    ))}
  </div>
);

/** Onda del beat de la portada; solo se suscribe al tiempo cuando es el que suena. */
function DeckWave({ beat }: { beat: BeatListItem }) {
  const { isCurrent } = useTrackStatus(beat.id);
  return isCurrent ? <PlayingWave peaks={beat.wavePeaks} /> : <MiniWave peaks={beat.wavePeaks} className={s.releaseWave} />;
}

function PlayingWave({ peaks }: { peaks: number[] | null }) {
  const { currentTime, duration } = usePlayerTime();
  return <MiniWave peaks={peaks} progress={duration > 0 ? currentTime / duration : 0} active className={s.releaseWave} />;
}

/**
 * «Escucha ahora»: el primer beat destacado presentado como un lanzamiento (portada grande, play y onda), listo para
 * sonar desde la portada sin bajar al catálogo.
 */
function HeroRelease({ beats }: { beats: BeatListItem[] }) {
  const beat = beats[0]!;
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  return (
    <div className={s.release}>
      <div className={s.releaseArt}>
        {beat.coverUrl ? <img src={beat.coverUrl} alt="" fetchPriority="high" decoding="async" /> : <Icon name="music" size={48} />}
      </div>
      <div className={s.releaseBody}>
        <p className={s.releaseKicker}>Escucha ahora</p>
        <div className={s.releaseRow}>
          <PlayButton track={beat} queue={beats} size={52} />
          <div className={s.releaseInfo}>
            <Link to={`/beats/${beat.slug}`} className={s.releaseTitle}>
              {beat.title}
            </Link>
            <span className={`${s.releaseMeta} tnum`}>
              {beat.bpm} BPM{key ? ` · ${key}` : ''} · {formatDuration(beat.durationSeconds)}
            </span>
          </div>
        </div>
        <DeckWave beat={beat} />
      </div>
    </div>
  );
}

/**
 * Portada (Fase 10, D-45; ADR-0015 revisado): presentación del estudio con el beat destacado como lanzamiento (su
 * portada tiñe el fondo) → beats destacados con portada → tres apartados → productos → «¿Tienes un proyecto en mente?».
 */
export default function HomePage() {
  const { data: settings } = useSiteSettings();
  const products = useProducts();
  const featured = useFeatured();
  const name = settings?.producerName ?? DEFAULT_SITE_NAME;
  // La API los ordena con los destacados primero.
  const topProducts = products.data?.slice(0, 4) ?? [];
  const heroCover = featured.data?.[0]?.coverUrl ?? null;
  // Fila de 4 portadas: destacados, completados con los más recientes.
  const { beats: shelf, isPending: shelfPending } = useBeatShelf();

  return (
    <>
      <Seo
        {...homeMeta({
          producerName: name,
          heroTagline: settings?.heroTagline ?? '',
        })}
        siteName={name}
      />

      <section className={s.hero} aria-labelledby="portada-titulo">
        {heroCover && <img className={s.heroBackdrop} src={heroCover} alt="" aria-hidden="true" decoding="async" />}
        <div className={`container ${s.heroGrid}`}>
          <div className={s.heroMain}>
            <p className={s.heroKicker}>Estudio en Palma de Mallorca · online</p>
            <h1 id="portada-titulo" className={s.heroTitle}>
              Servicios musicales <span className={s.heroHit}>y producción</span>
            </h1>
            <p className={s.heroLead}>
              Grabamos, mezclamos y masterizamos tus temas para que suenen como tienen que sonar: en nuestro estudio de Palma de Mallorca o a
              distancia, estés donde estés. Y si produces, aquí tienes nuestros beats, drumkits y plantillas.
            </p>
            <div className={s.ctas}>
              <ButtonLink to="/servicios-online" variant="primary" size="lg" iconRight="arrowRight">
                Servicios online
              </ButtonLink>
              <ButtonLink to="/estudio" variant="secondary" size="lg">
                Grabar en el estudio
              </ButtonLink>
            </div>
          </div>
          {featured.data && featured.data.length > 0 && <HeroRelease beats={featured.data} />}
        </div>
      </section>

      <ul className={`container ${s.promises}`} aria-label="Por qué con nosotros">
        {PROMISES.map((pr) => (
          <li key={pr.text}>
            <Icon name={pr.icon} size={18} aria-hidden="true" /> {pr.text}
          </li>
        ))}
      </ul>

      {(shelfPending || shelf.length > 0) && (
        <Section title="Beats destacados" id="beats" link={{ to: '/beats', label: 'Todos los beats' }}>
          <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
            {shelfPending ? <GridSkeleton /> : <BeatGrid beats={shelf} shelf />}
            <p className={s.custom}>
              ¿Buscas algo a medida? <Link to="/servicios-online">Encarga un beat personalizado</Link>.
            </p>
          </div>
        </Section>
      )}

      <Section title="¿Qué necesitas?" id="apartados">
        <ul className={s.areas}>
          {AREAS.map((a, i) => (
            <li key={a.to} className={s.area}>
              <span className={s.areaNumber} aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h3 className={s.areaTitle}>
                <Link to={a.to}>{a.title}</Link>
              </h3>
              <p className={s.areaText}>{a.text}</p>
              <span className={s.areaCta} aria-hidden="true">
                {a.cta} <Icon name="arrowRight" size={16} />
              </span>
            </li>
          ))}
        </ul>
      </Section>

      {(products.isPending || topProducts.length > 0) && (
        <Section title="Productos digitales" id="productos" link={{ to: '/productos', label: 'Ver todos' }}>
          {products.isPending ? (
            <GridSkeleton />
          ) : topProducts.length <= 2 ? (
            <ProductShowcase products={topProducts} />
          ) : (
            <ProductGrid products={topProducts} />
          )}
        </Section>
      )}

      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
