import { Link, useParams } from 'react-router';
import { Alert, ErrorState, Skeleton } from '../components/Feedback';
import { Section } from '../components/Page';
import { ApiError } from '../lib/api';
import { formatDuration, formatKeyLong } from '../lib/format';
import { JsonLd, Seo, SITE_URL } from '../lib/seo';
import { LicenseCard, licenseGridClass } from '../features/beat/LicenseCard';
import { AddToCart } from '../features/cart/AddToCart';
import { useBeat } from '../features/catalog/api';
import { AvailabilityBadge } from '../features/catalog/Availability';
import { PlayButton } from '../features/player/PlayButton';
import { Waveform } from '../features/player/Waveform';
import { useSiteName } from '../features/site/useSiteSettings';
import NotFoundPage from './NotFoundPage';
import s from './BeatPage.module.css';

export default function BeatPage() {
  const { slug = '' } = useParams();
  const { data: beat, isPending, isError, error, refetch } = useBeat(slug);
  const siteName = useSiteName();

  if (isPending) {
    return (
      <div className={`container ${s.top}`}>
        <Skeleton height={400} radius="var(--r-lg)" />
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
  const prices = beat.licenses.map((l) => l.priceCents);
  const description =
    beat.description?.slice(0, 155) ||
    `${beat.title}: instrumental ${beat.genre?.name ?? ''} a ${beat.bpm} BPM${key ? ` en ${key}` : ''}. Escucha la preview y elige tu licencia.`;

  return (
    <>
      <Seo title={`${beat.title} · ${beat.bpm} BPM`} siteName={siteName} path={`/beats/${beat.slug}`} description={description} image={beat.coverUrl} />
      {prices.length > 0 && (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: beat.title,
            description,
            image: beat.coverUrl ?? undefined,
            url: `${SITE_URL}/beats/${beat.slug}`,
            brand: { '@type': 'Brand', name: siteName },
            offers: {
              '@type': 'AggregateOffer',
              priceCurrency: beat.currency.toUpperCase(),
              lowPrice: (Math.min(...prices) / 100).toFixed(2),
              highPrice: (Math.max(...prices) / 100).toFixed(2),
              offerCount: prices.length,
              availability: beat.availability === 'available' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            },
          }}
        />
      )}

      <div className={`container ${s.top}`}>
        <div className={s.art}>{beat.coverUrl && <img src={beat.coverUrl} alt={`Portada de ${beat.title}`} width={440} height={440} />}</div>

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
          <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
            <h1 className={s.title}>{beat.title}</h1>
            <div>
              <AvailabilityBadge availability={beat.availability} />
            </div>
          </div>

          <div className={s.playRow}>
            <PlayButton track={beat} size={60} />
            {beat.waveform ? <Waveform track={beat} peaks={beat.waveform} /> : <span className="label">Preview</span>}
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

      <Section title="Licencias" id="licencias">
        <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
          {beat.availability === 'sold_exclusive' && (
            <Alert tone="danger">Este beat se ha vendido en exclusiva y ya no está a la venta. Las licencias vendidas anteriormente siguen siendo válidas.</Alert>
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
