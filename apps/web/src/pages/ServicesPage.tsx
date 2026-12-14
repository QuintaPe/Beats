import type { ServiceCategory } from '@beats/shared';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { PageHeader } from '../components/Page';
import { RichText } from '../components/RichText';
import { useServices } from '../features/services/api';
import { ServiceCard, ServiceExtra, serviceGridClass, serviceGridWideClass } from '../features/services/ServiceCard';
import sections from '../features/services/ServiceSections.module.css';
import { ContactCta, ImportantInfo } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { servicePageTitle, servicesMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';

const EYEBROW: Record<ServiceCategory, string> = { online: 'A distancia', studio: 'Servicios presenciales' };

/**
 * `/servicios-online` y `/estudio` (D-42). Precio visible y consulta por el formulario de contacto: sin carrito ni pago.
 * - Online: tarjetas anchas con el contenido en un desplegable.
 * - Estudio: los paquetes (servicios con contenido) en columnas comparables; el resto (p. ej. horas adicionales), aparte.
 */
export default function ServicesPage({ category }: { category: ServiceCategory }) {
  const { data: settings, isPending: settingsPending } = useSiteSettings();
  const services = useServices(category);
  const items = services.data ?? [];
  const intro = settings ? (category === 'online' ? settings.servicesOnlineIntro : settings.servicesStudioIntro) : '';
  const info = settings ? (category === 'online' ? settings.servicesOnlineInfo : settings.servicesStudioInfo) : '';
  const packages = category === 'studio' ? items.filter((s) => s.body.trim()) : items;
  const extras = category === 'studio' ? items.filter((s) => !s.body.trim()) : [];

  return (
    <>
      {settings && <Seo {...servicesMeta(category, settings, items, SITE_URL)} siteName={settings.producerName} />}
      <PageHeader eyebrow={EYEBROW[category]} title={servicePageTitle(category)} />
      <div className="container">
        {intro.trim() && <RichText text={intro} className={sections.intro} />}
        {/* Se espera también a los ajustes: la introducción, si llegara después, empujaría los servicios. */}
        {services.isPending || settingsPending ? (
          <Skeleton height={480} radius="var(--r-lg)" />
        ) : services.isError ? (
          <ErrorState error={services.error} onRetry={() => void services.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon="mail" title="Pronto publicaremos los servicios">
            Mientras tanto, escríbenos y te informamos.
          </EmptyState>
        ) : (
          <>
            <ul className={category === 'online' ? serviceGridWideClass : serviceGridClass}>
              {packages.map((s) => (
                <ServiceCard key={s.id} service={s} collapsible={category === 'online'} />
              ))}
            </ul>
            {extras.length > 0 && (
              <div className={sections.extras}>
                {extras.map((s) => (
                  <ServiceExtra key={s.id} service={s} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {settings && <ImportantInfo text={info} id={`info-${category}`} />}
      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
