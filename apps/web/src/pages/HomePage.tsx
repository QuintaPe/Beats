import { Link } from 'react-router';
import { ButtonLink } from '../components/Button';
import { Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Section } from '../components/Page';
import { BeatList } from '../features/catalog/BeatRow';
import { MiniWave } from '../features/player/MiniWave';
import { PlayButton } from '../features/player/PlayButton';
import { usePlayerTime, useTrackStatus } from '../features/player/PlayerProvider';
import { formatDuration, formatKeyLabel } from '../lib/format';
import { useFeatured } from '../features/catalog/api';
import { useProducts } from '../features/products/api';
import { ProductGrid } from '../features/products/ProductCard';
import { ContactCta } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { DEFAULT_SITE_NAME, type BeatListItem } from '@beats/shared';
import { homeMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './HomePage.module.css';

/** Accesos a los tres apartados del negocio (D-45), como canales de una mesa. Textos fijos (D-49). */
const AREAS: { to: string; channel: string; title: string; text: string; cta: string }[] = [
  {
    to: '/servicios-online',
    channel: 'CH 01',
    title: 'Servicios online',
    text: 'Mezcla, master, plantillas vocales y beats personalizados sin necesidad de venir al estudio: envíanos tus archivos y cuéntanos qué buscas.',
    cta: 'Ver servicios online',
  },
  {
    to: '/estudio',
    channel: 'CH 02',
    title: 'Estudio en Palma',
    text: 'Sesiones de grabación en nuestro estudio de Palma de Mallorca, con mezcla y mastering incluidos en todos los paquetes.',
    cta: 'Ver paquetes de estudio',
  },
  {
    to: '/productos',
    channel: 'CH 03',
    title: 'Productos digitales',
    text: 'Drumkits y plantillas vocales para FL Studio, con pago seguro y descarga inmediata.',
    cta: 'Ver productos',
  },
];

/** «Hoja de sesión» del hero: solo datos que ya da la web (D-49). Cuando haya foto del estudio (D-56) irá a su lado. */
const SESSION: [string, string][] = [
  ['Ubicación', 'Palma de Mallorca'],
  ['Modalidad', 'En el estudio o a distancia'],
  ['Paquetes de estudio', 'Mezcla y master incluidos'],
  ['Productos', 'Drumkits y plantillas para FL Studio'],
];

const GridSkeleton = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 'var(--s-5)' }}>
    {Array.from({ length: 4 }, (_, i) => (
      <Skeleton key={i} height={260} radius="var(--r-sm)" />
    ))}
  </div>
);

const ListSkeleton = () => (
  <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
    {Array.from({ length: 4 }, (_, i) => (
      <Skeleton key={i} height={60} radius="var(--r-sm)" />
    ))}
  </div>
);

/** Onda del beat de la portada; solo se suscribe al tiempo cuando es el que suena. */
function DeckWave({ beat }: { beat: BeatListItem }) {
  const { isCurrent } = useTrackStatus(beat.id);
  return isCurrent ? <PlayingWave peaks={beat.wavePeaks} /> : <MiniWave peaks={beat.wavePeaks} className={s.deckWave} />;
}

function PlayingWave({ peaks }: { peaks: number[] | null }) {
  const { currentTime, duration } = usePlayerTime();
  return <MiniWave peaks={peaks} progress={duration > 0 ? currentTime / duration : 0} active className={s.deckWave} />;
}

/** «Escucha ahora»: el primer beat destacado, listo para sonar desde la portada sin bajar a la lista. */
function HeroDeck({ beats }: { beats: BeatListItem[] }) {
  const beat = beats[0]!;
  const key = formatKeyLabel(beat.keyRoot, beat.keyMode);
  return (
    <div className={s.deck}>
      <p className="label">Escucha ahora</p>
      <div className={s.deckRow}>
        <PlayButton track={beat} queue={beats} size={48} />
        <div className={s.deckInfo}>
          <Link to={`/beats/${beat.slug}`} className={s.deckTitle}>
            {beat.title}
          </Link>
          <span className={`${s.deckMeta} mono`}>
            {beat.bpm} BPM{key ? ` · ${key}` : ''} · {formatDuration(beat.durationSeconds)}
          </span>
        </div>
      </div>
      <DeckWave beat={beat} />
    </div>
  );
}

/**
 * Portada (Fase 10, D-45; rediseño ADR-0015): presentación del estudio con su hoja de sesión → tres apartados como
 * canales → productos → beats destacados en lista de pistas (sección secundaria) → «¿Tienes un proyecto en mente?».
 */
export default function HomePage() {
  const { data: settings } = useSiteSettings();
  const products = useProducts();
  const featured = useFeatured();
  const name = settings?.producerName ?? DEFAULT_SITE_NAME;
  // La API los ordena con los destacados primero.
  const topProducts = products.data?.slice(0, 4) ?? [];

  return (
    <>
      <Seo {...homeMeta({ producerName: name, heroTagline: settings?.heroTagline ?? '' })} siteName={name} />

      <section className={s.hero} aria-labelledby="portada-titulo">
        <div className={`container ${s.heroGrid}`}>
          <div className={s.heroMain}>
            <h1 id="portada-titulo" className={s.heroTitle}>
              Servicios musicales y producción
            </h1>
            <p className={s.heroLead}>
              Grabamos, mezclamos y masterizamos tus canciones en nuestro estudio de Palma de Mallorca o a distancia, estés
              donde estés. Y si buscas sonidos para producir, tienes nuestros drumkits, plantillas y beats.
            </p>
            <div className={s.ctas}>
              <ButtonLink to="/servicios-online" variant="primary" size="lg" iconRight="arrowRight">
                Servicios online
              </ButtonLink>
              <ButtonLink to="/estudio" variant="secondary" size="lg">
                <span className="led led-rec" aria-hidden="true" />
                Grabar en el estudio
              </ButtonLink>
            </div>
          </div>

          <aside className={s.session} aria-label={`${name}: datos del estudio`}>
            <p className={s.sessionHead}>
              <span className="led led-on" aria-hidden="true" />
              {name}
            </p>
            {featured.data && featured.data.length > 0 && <HeroDeck beats={featured.data} />}
            <dl className={s.sessionList}>
              {SESSION.map(([k, v]) => (
                <div key={k} className={s.sessionRow}>
                  <dt className="label">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </section>

      <Section title="¿Qué necesitas?" id="apartados">
        <ol className={s.areas}>
          {AREAS.map((a) => (
            <li key={a.to} className={s.area}>
              <span className={`${s.areaChannel} mono`} aria-hidden="true">
                {a.channel}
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
        </ol>
      </Section>

      {(products.isPending || topProducts.length > 0) && (
        <Section title="Productos digitales" id="productos" link={{ to: '/productos', label: 'Ver todos' }}>
          {products.isPending ? <GridSkeleton /> : <ProductGrid products={topProducts} />}
        </Section>
      )}

      {(featured.isPending || (featured.data && featured.data.length > 0)) && (
        <Section title="Beats destacados" id="beats" link={{ to: '/beats', label: 'Catálogo de beats' }}>
          <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
            {featured.isPending ? <ListSkeleton /> : <BeatList beats={featured.data!} />}
            <p className={s.custom}>
              ¿Buscas algo a medida? <Link to="/servicios-online">Encarga un beat personalizado</Link>.
            </p>
          </div>
        </Section>
      )}

      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
