import { DEFAULT_SITE_NAME } from '@beats/shared';
import { ButtonLink } from '../components/Button';
import { ErrorState, Skeleton } from '../components/Feedback';
import { PageHeader, Prose } from '../components/Page';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { aboutMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';

export default function AboutPage() {
  const { data: settings, isPending, isError, error, refetch } = useSiteSettings();
  const name = settings?.producerName ?? DEFAULT_SITE_NAME;
  return (
    <>
      <Seo {...aboutMeta({ producerName: name, heroTagline: '', aboutBody: settings?.aboutBody ?? '' })} siteName={name} />
      <PageHeader eyebrow="Sobre nosotros" title={settings?.aboutTitle || name} />
      <div className="container" style={{ display: 'grid', gap: 'var(--s-10)' }}>
        {isPending ? (
          <Skeleton height={200} />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : settings.aboutBody ? (
          <Prose text={settings.aboutBody} />
        ) : (
          <p style={{ color: 'var(--c-text-muted)' }}>Muy pronto contaremos aquí nuestra historia.</p>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--s-3)' }}>
          <ButtonLink to="/beats" variant="primary" iconRight="arrowRight">
            Escuchar beats
          </ButtonLink>
          <ButtonLink to="/contacto" variant="secondary">
            Hablemos
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
