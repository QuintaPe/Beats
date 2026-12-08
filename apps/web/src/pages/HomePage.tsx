import { useMemo } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '../components/Button';
import { Skeleton } from '../components/Feedback';
import { Icon, type IconName } from '../components/Icon';
import { Section } from '../components/Page';
import { BeatGrid } from '../features/catalog/BeatCard';
import { useFeatured } from '../features/catalog/api';
import { useProducts } from '../features/products/api';
import { ProductGrid } from '../features/products/ProductCard';
import { ContactCta } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { DEFAULT_SITE_NAME } from '@beats/shared';
import { homeMeta } from '../lib/routeMeta';
import { Seo } from '../lib/seo';
import s from './HomePage.module.css';

/** Accesos a los tres apartados del negocio (D-45). Textos fijos (D-49). */
const AREAS: { to: string; icon: IconName; title: string; text: string; cta: string }[] = [
  {
    to: '/servicios-online',
    icon: 'mail',
    title: 'Servicios online',
    text: 'Mezcla, master, plantillas vocales y beats personalizados sin necesidad de venir al estudio: envíanos tus archivos y cuéntanos qué buscas.',
    cta: 'Ver servicios online',
  },
  {
    to: '/estudio',
    icon: 'music',
    title: 'Estudio en Palma',
    text: 'Sesiones de grabación en nuestro estudio de Palma de Mallorca, con mezcla y mastering incluidos en todos los paquetes.',
    cta: 'Ver paquetes de estudio',
  },
  {
    to: '/productos',
    icon: 'download',
    title: 'Productos digitales',
    text: 'Drumkits y plantillas vocales para FL Studio, con pago seguro y descarga inmediata.',
    cta: 'Ver productos',
  },
];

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

const GridSkeleton = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 'var(--s-5)' }}>
    {Array.from({ length: 4 }, (_, i) => (
      <Skeleton key={i} height={260} radius="var(--r-md)" />
    ))}
  </div>
);

/**
 * Portada (Fase 10, D-45): presentación del estudio → tres apartados → productos → beats destacados (sección
 * secundaria) → «¿Tienes un proyecto en mente?».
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

      <section className={s.hero}>
        <Spectrum />
        <div className={`container ${s.heroInner}`}>
          <p className="label">{name} · Palma de Mallorca y online</p>
          <h1 className={s.heroTitle}>
            Servicios musicales <em>y producción</em>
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
              Grabar en el estudio
            </ButtonLink>
          </div>
        </div>
      </section>

      <Section title="¿Qué necesitas?" id="apartados">
        <ul className={s.areas}>
          {AREAS.map((a) => (
            <li key={a.to} className={s.area}>
              <span className={s.areaIcon} aria-hidden="true">
                <Icon name={a.icon} size={22} />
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
          {products.isPending ? <GridSkeleton /> : <ProductGrid products={topProducts} />}
        </Section>
      )}

      {(featured.isPending || (featured.data && featured.data.length > 0)) && (
        <Section title="Beats destacados" id="beats" link={{ to: '/beats', label: 'Catálogo de beats' }}>
          <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
            {featured.isPending ? <GridSkeleton /> : <BeatGrid beats={featured.data!} />}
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
