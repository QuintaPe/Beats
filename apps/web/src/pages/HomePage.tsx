import { useMemo } from 'react';
import { ButtonLink } from '../components/Button';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Prose, Section, pageStyles } from '../components/Page';
import { BeatGrid } from '../features/catalog/BeatCard';
import { BeatList } from '../features/catalog/BeatRow';
import { useFeatured, useLatest, useLicenses } from '../features/catalog/api';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { formatMoney } from '../lib/format';
import { Seo } from '../lib/seo';
import s from './HomePage.module.css';

function Spectrum() {
  // Perfil pseudoaleatorio determinista (siempre igual, sin parpadeos entre renders).
  const bars = useMemo(
    () => Array.from({ length: 64 }, (_, i) => 18 + Math.abs(Math.sin(i * 0.9) * 50 + Math.sin(i * 0.23) * 32)),
    [],
  );
  return (
    <div className={s.spectrum} aria-hidden="true">
      {bars.map((h, i) => (
        <span key={i} style={{ height: `${Math.min(100, h)}%` }} />
      ))}
    </div>
  );
}

function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={64} />
      ))}
    </div>
  );
}

export default function HomePage() {
  const { data: settings } = useSiteSettings();
  const featured = useFeatured();
  const latest = useLatest();
  const licenses = useLicenses();
  const name = settings?.producerName ?? 'Beats';
  const minPrice = licenses.data?.length ? Math.min(...licenses.data.map((l) => l.defaultPriceCents)) : null;

  return (
    <>
      <Seo
        title={name}
        siteName={name}
        path="/"
        description={settings?.heroTagline || `Instrumentales originales de ${name}. Escucha, elige tu licencia y descarga al instante.`}
      />

      <section className={s.hero}>
        <Spectrum />
        <div className={`container ${s.heroInner}`}>
          <p className="label">{name} · Beats originales</p>
          <h1 className={s.heroTitle}>
            {settings?.heroTagline ? (
              settings.heroTagline
            ) : (
              <>
                Instrumentales para tu <em>próximo tema</em>.
              </>
            )}
          </h1>
          <p className={s.heroLead}>
            Escucha cada beat completo, elige la licencia que encaja con tu lanzamiento y descarga los archivos al momento.
          </p>
          <div className={s.ctas}>
            <ButtonLink to="/beats" variant="primary" size="lg" iconRight="arrowRight">
              Explorar beats
            </ButtonLink>
            <ButtonLink to="/licencias" variant="secondary" size="lg">
              Ver licencias
            </ButtonLink>
          </div>
          <div className={`${s.specs} label`}>
            <span>MP3 · WAV · Stems</span>
            <span>Descarga inmediata</span>
            <span>Licencias exclusivas</span>
          </div>
        </div>
      </section>

      {(featured.isPending || (featured.data && featured.data.length > 0)) && (
        <Section title="Destacados" id="destacados" link={{ to: '/beats', label: 'Ver todos' }}>
          {featured.isPending ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 'var(--s-5)' }}>
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} height={260} radius="var(--r-md)" />
              ))}
            </div>
          ) : (
            <BeatGrid beats={featured.data!} />
          )}
        </Section>
      )}

      <Section title="Últimos lanzamientos" id="ultimos" link={{ to: '/beats', label: 'Catálogo completo' }}>
        {latest.isPending ? (
          <ListSkeleton />
        ) : latest.isError ? (
          <ErrorState error={latest.error} onRetry={() => void latest.refetch()} />
        ) : latest.data.length ? (
          <BeatList beats={latest.data} />
        ) : (
          <p style={{ color: 'var(--c-text-muted)' }}>Muy pronto publicaremos los primeros beats.</p>
        )}
      </Section>

      {settings?.aboutBody && (
        <Section id="sobre">
          <div className={`${pageStyles.card} ${s.aboutGrid}`}>
            <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
              <p className="label">Sobre el productor</p>
              <h2 className={pageStyles.sectionTitle}>{settings.aboutTitle || name}</h2>
            </div>
            <div style={{ display: 'grid', gap: 'var(--s-5)', justifyItems: 'start' }}>
              <Prose text={settings.aboutBody.split(/\n{2,}/)[0] ?? ''} />
              <ButtonLink to="/sobre-nosotros" variant="ghost" iconRight="arrowRight">
                Conocer más
              </ButtonLink>
            </div>
          </div>
        </Section>
      )}

      {licenses.data && licenses.data.length > 0 && (
        <Section id="licencias">
          <div className={s.licenseStrip}>
            <div style={{ display: 'grid', gap: 'var(--s-4)' }}>
              <h2 className={pageStyles.sectionTitle}>
                Licencias {minPrice !== null && <>desde {formatMoney(minPrice)}</>}
              </h2>
              <ul className={s.licenseList}>
                {licenses.data.map((l) => (
                  <li key={l.id} className={s.licenseItem}>
                    <strong>{l.name}</strong>
                    <span className="label">{l.fileTypes.join(' · ')}</span>
                  </li>
                ))}
              </ul>
            </div>
            <ButtonLink to="/licencias" variant="secondary" iconRight="arrowRight">
              Comparar licencias
            </ButtonLink>
          </div>
        </Section>
      )}
    </>
  );
}
