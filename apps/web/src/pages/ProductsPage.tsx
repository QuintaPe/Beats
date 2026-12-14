import { PRODUCT_TYPES, type ProductType } from '@beats/shared';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { PageHeader, Section } from '../components/Page';
import { RichText } from '../components/RichText';
import { useProducts } from '../features/products/api';
import { ProductGrid } from '../features/products/ProductCard';
import sections from '../features/services/ServiceSections.module.css';
import { ContactCta, ImportantInfo } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { productsMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';

/** Título y texto editable de cada grupo. «Otros productos» no tiene texto propio. */
const GROUPS: Record<ProductType, { title: string; anchor: string; text?: 'productsDrumkitsText' | 'productsTemplatesText' }> = {
  drumkit: { title: 'Drumkits', anchor: 'drumkits', text: 'productsDrumkitsText' },
  vocal_template: { title: 'Plantillas vocales', anchor: 'plantillas-vocales', text: 'productsTemplatesText' },
  other: { title: 'Otros productos', anchor: 'otros' },
};

/** `/productos` (Fase 9): productos digitales agrupados por tipo, con compra directa y descarga inmediata. */
export default function ProductsPage() {
  const { data: settings, isPending: settingsPending } = useSiteSettings();
  const products = useProducts();
  const items = products.data ?? [];
  // Se espera también a los ajustes (introducción y textos de cada grupo): si llegan después, empujarían la lista.
  const loading = products.isPending || settingsPending;
  const groups = loading ? [] : PRODUCT_TYPES.map((type) => ({ type, items: items.filter((p) => p.type === type) })).filter((g) => g.items.length > 0);

  return (
    <>
      {settings && <Seo {...productsMeta(settings, items, SITE_URL)} siteName={settings.producerName} />}
      <PageHeader eyebrow="Descarga digital" title="Productos" />
      <div className="container">
        {settings?.productsIntro.trim() && <RichText text={settings.productsIntro} className={sections.intro} />}
        {loading ? (
          <Skeleton height={360} radius="var(--r-lg)" />
        ) : products.isError ? (
          <ErrorState error={products.error} onRetry={() => void products.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon="grid" title="Pronto publicaremos los productos">
            Mientras tanto, escríbenos si buscas algo concreto.
          </EmptyState>
        ) : null}
      </div>
      {groups.map((g) => {
        const group = GROUPS[g.type];
        const body = settings && group.text ? settings[group.text] : '';
        return (
          <Section key={g.type} title={group.title} id={group.anchor}>
            <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
              {body.trim() && <RichText text={body} />}
              <ProductGrid products={g.items} />
            </div>
          </Section>
        );
      })}
      {settings && <ImportantInfo text={settings.productsInfo} id="info-productos" />}
      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
