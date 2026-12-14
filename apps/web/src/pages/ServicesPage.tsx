import type { ServiceCategory } from '@beats/shared';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { RichText } from '../components/RichText';
import { useServices } from '../features/services/api';
import { ServiceCard, ServiceExtra, serviceGridClass, serviceGridWideClass } from '../features/services/ServiceCard';
import sections from '../features/services/ServiceSections.module.css';
import { ContactCta, ImportantInfo } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { servicePageTitle, servicesMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';
import hs from './ServicesPage.module.css';

/** Cabecera de cada página: titular en dos golpes (el segundo en verde) y cómo funciona, en cuatro pasos. */
const HERO: Record<ServiceCategory, { kicker: string; title: [string, string]; steps: { title: string; text: string }[] }> = {
  online: {
    kicker: 'A distancia · estés donde estés',
    title: ['Servicios', 'online'],
    steps: [
      { title: 'Nos escribes', text: 'Cuéntanos qué necesitas y mándanos tus pistas o referencias.' },
      { title: 'Precio y plazo', text: 'Te confirmamos el precio y cuándo lo tendrás.' },
      { title: 'Trabajamos tu tema', text: 'Mezcla, master, producción o plantilla: nos ponemos con ello.' },
      { title: 'Lo recibes', text: 'Te enviamos los archivos finales, listos para usar.' },
    ],
  },
  studio: {
    kicker: 'Servicios presenciales · Palma de Mallorca',
    title: ['Estudio', 'de grabación'],
    steps: [
      { title: 'Eliges paquete', text: 'Según cuántas canciones quieras sacar.' },
      { title: 'Reservas', text: 'Nos escribes y cerramos día y hora.' },
      { title: 'Grabamos', text: 'Sesión en el estudio, con dirección durante la grabación.' },
      { title: 'Te llevas el tema', text: 'Mezcla y mastering incluidos: canción terminada.' },
    ],
  },
};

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
      <section className={hs.hero} aria-labelledby="servicios-titulo">
        <div className={`container ${hs.heroGrid}`}>
          <div>
            <p className={hs.kicker}>{HERO[category].kicker}</p>
            <h1 id="servicios-titulo" className={hs.title}>
              {HERO[category].title[0]} <span className={hs.titleHit}>{HERO[category].title[1]}</span>
            </h1>
            {intro.trim() && <RichText text={intro} className={hs.lead} />}
          </div>
          <ol className={hs.steps} aria-label="Cómo funciona">
            {HERO[category].steps.map((st) => (
              <li key={st.title}>
                <span className={hs.stepTitle}>{st.title}</span>
                <span className={hs.stepText}>{st.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className={`container ${hs.body}`}>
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
