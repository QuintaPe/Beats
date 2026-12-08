import { Link } from 'react-router';
import { ErrorState, Skeleton } from '../components/Feedback';
import { PageHeader } from '../components/Page';
import { LicenseCard, licenseGridClass } from '../features/beat/LicenseCard';
import { useLicenses } from '../features/catalog/api';
import { useSiteName } from '../features/site/useSiteSettings';
import { licensesMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';

export default function LicensesPage() {
  const { data, isPending, isError, error, refetch } = useLicenses();
  const siteName = useSiteName();
  return (
    <>
      <Seo {...licensesMeta()} siteName={siteName} />
      <PageHeader
        eyebrow={
          <>
            <Link to="/beats">Beats</Link> / Licencias
          </>
        }
        title="Elige cómo usar cada beat"
        lead="Precios orientativos: cada beat puede tener su propio precio por licencia. Las licencias no exclusivas pueden venderse a varios artistas; la exclusiva solo una vez."
      />
      <div className="container">
        {isPending ? (
          <Skeleton height={420} radius="var(--r-lg)" />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <ul className={licenseGridClass}>
            {data.map((l) => (
              <LicenseCard key={l.id} license={l} priceCents={l.defaultPriceCents} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
