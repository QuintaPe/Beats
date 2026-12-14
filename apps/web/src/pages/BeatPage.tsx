import { Link, useParams } from 'react-router';
import { Alert, ErrorState, Skeleton } from '../components/Feedback';
import { Section } from '../components/Page';
import { ApiError } from '../lib/api';
import { formatDuration, formatKeyLong } from '../lib/format';
import { beatMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';
import { LicenseCard, licenseGridClass } from '../features/beat/LicenseCard';
import { AddToCart } from '../features/cart/AddToCart';
import { useBeat } from '../features/catalog/api';
import { AvailabilityBadge } from '../features/catalog/Availability';
import { PlayButton } from '../features/player/PlayButton';
import { usePlayer, usePlayerTime, type Track } from '../features/player/PlayerProvider';
import { Waveform } from '../features/player/Waveform';
import { useSiteName } from '../features/site/useSiteSettings';
import NotFoundPage from './NotFoundPage';
import s from './BeatPage.module.css';

/** Tiempo transcurrido y total bajo la onda; solo avanza si este beat es el que suena. */
function DeckTimes({ track }: { track: Track }) {
  const player = usePlayer();
  const { currentTime, duration } = usePlayerTime();
  const isCurrent = player.track?.id === track.id;
  return (
    <div className={`${s.times} tnum`} aria-hidden="true">
      <span className={isCurrent ? s.timeNow : undefined}>{formatDuration(isCurrent ? currentTime : 0)}</span>
      <span>Haz clic en la onda o usa ← → para saltar</span>
      <span>{formatDuration((isCurrent && duration) || track.durationSeconds)}</span>
    </div>
  );
}

export default function BeatPage() {
  const { slug = '' } = useParams();
  const { data: beat, isPending, isError, error, refetch } = useBeat(slug);
  const siteName = useSiteName();

  if (isPending) {
    return (
      <div className={`container ${s.top}`}>
        <Skeleton height={280} width={280} radius="var(--r-sm)" />
        <div className={s.info}>
          <Skeleton height={48} width="70%" />
          <Skeleton height={72} />
          <Skeleton height={80} />
        </div>
      </div>
    );
  }
  if (isError) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage what="Esta instrumental no existe o ya no está publicada." />;
    return (
      <div className="container" style={{ paddingBlock: 'var(--s-12)' }}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );
  }

  const key = formatKeyLong(beat.keyRoot, beat.keyMode);

  return (
    <>
      <Seo {...beatMeta(beat, siteName, SITE_URL)} siteName={siteName} />

      {/* La portada, ampliada y desenfocada, tiñe la cabecera: cada beat tiene su propio color. */}
      <div className={s.hero}>
        {beat.coverUrl && <img className={s.backdrop} src={beat.coverUrl} alt="" aria-hidden="true" decoding="async" />}
        <div className={`container ${s.top}`}>
          <div className={s.art}>
            {beat.coverUrl && (
              <img src={beat.coverUrl} alt={`Portada de ${beat.title}`} width={440} height={440} fetchPriority="high" decoding="async" />
            )}
          </div>

          <div className={s.info}>
            <nav className={s.crumbs} aria-label="Ruta">
              <Link to="/beats">Beats</Link>
              {beat.genre && (
                <>
                  <span aria-hidden="true">/</span>
                  <Link to={`/beats?genre=${beat.genre.slug}`}>{beat.genre.name}</Link>
                </>
              )}
            </nav>
            <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
              {beat.availability === 'available' ? (
                <span className={s.status}>
                  <span className="led led-on" aria-hidden="true" />
                  Disponible para licenciar
                </span>
              ) : (
                <div>
                  <AvailabilityBadge availability={beat.availability} />
                </div>
              )}
              <h1 className={s.title}>{beat.title}</h1>
            </div>

            <dl className={s.specs}>
              <div className={s.spec}>
                <dt className="label">BPM</dt>
                <dd className={s.specValue}>{beat.bpm}</dd>
              </div>
              <div className={s.spec}>
                <dt className="label">Tonalidad</dt>
                <dd className={s.specValue}>{key ?? '—'}</dd>
              </div>
              <div className={s.spec}>
                <dt className="label">Género</dt>
                <dd className={s.specValue}>{beat.genre?.name ?? '—'}</dd>
              </div>
              <div className={s.spec}>
                <dt className="label">Duración</dt>
                <dd className={s.specValue}>{formatDuration(beat.durationSeconds)}</dd>
              </div>
            </dl>

            {beat.tags.length > 0 && (
              <div className={s.tags}>
                {beat.tags.map((t) => (
                  <Link key={t.slug} to={`/beats?tag=${t.slug}`} className={s.tag}>
                    #{t.name}
                  </Link>
                ))}
              </div>
            )}

            {beat.description && <p className={s.description}>{beat.description}</p>}
          </div>
        </div>

        {/* Pletina: la forma de onda real a todo el ancho, con su cabezal y los tiempos. */}
        <div className={`container ${s.deck}`}>
          <PlayButton track={beat} size={64} />
          {beat.waveform ? (
            <div className={s.deckWave}>
              <Waveform track={beat} peaks={beat.waveform} height={112} />
              <DeckTimes track={beat} />
            </div>
          ) : (
            <span className="label">Escucha la vista previa</span>
          )}
        </div>
      </div>

      <Section title="Licencias" id="licencias">
        <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
          {beat.availability === 'sold_exclusive' && (
            <Alert tone="danger">
              Este beat se ha vendido en exclusiva y ya no está a la venta. Las licencias vendidas anteriormente siguen siendo válidas.
            </Alert>
          )}
          {beat.availability === 'reserved' && (
            <Alert tone="info">Hay una compra de la licencia exclusiva en curso. Vuelve a intentarlo en unos minutos.</Alert>
          )}
          {beat.licenses.length === 0 ? (
            <p style={{ color: 'var(--c-text-muted)' }}>No hay licencias disponibles para este beat.</p>
          ) : (
            <ul className={licenseGridClass}>
              {beat.licenses.map((l) => (
                <LicenseCard key={l.licenseId} license={l} priceCents={l.priceCents}>
                  <AddToCart beatId={beat.id} offer={l} beatTitle={beat.title} />
                </LicenseCard>
              ))}
            </ul>
          )}
        </div>
      </Section>
    </>
  );
}
