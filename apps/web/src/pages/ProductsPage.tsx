import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { PRODUCT_TYPES, type ProductType } from '@beats/shared';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { RichText } from '../components/RichText';
import { useProducts } from '../features/products/api';
import { ProductShowcase } from '../features/products/ProductCard';
import { ContactCta, ImportantInfo } from '../features/services/ServiceSections';
import { useSiteSettings } from '../features/site/useSiteSettings';
import { productsMeta } from '../lib/routeMeta';
import { formatMoney } from '../lib/format';
import { Seo, SITE_URL } from '../lib/seo';
import s from './ProductsPage.module.css';

/** Título y texto editable de cada grupo. «Otros productos» no tiene texto propio. */
const GROUPS: Record<ProductType, { title: string; anchor: string; text?: 'productsDrumkitsText' | 'productsTemplatesText' }> = {
  drumkit: { title: 'Drumkits', anchor: 'drumkits', text: 'productsDrumkitsText' },
  vocal_template: { title: 'Plantillas vocales', anchor: 'plantillas-vocales', text: 'productsTemplatesText' },
  other: { title: 'Otros productos', anchor: 'otros' },
};

/** Lo que tienen en común todos los productos (cierto por cómo funciona la tienda: pago y descarga desde la cuenta). */
const PERKS = [
  { icon: 'download', text: 'Descarga al momento tras el pago' },
  { icon: 'user', text: 'Siempre disponible en tu cuenta' },
  { icon: 'file', text: 'Sonidos en WAV y plantillas para FL Studio' },
] as const;

/** Carpetas de ejemplo de un drumkit (lo que describe el texto de drumkits de Ajustes). */
const PACK_FOLDERS = ['808s', 'Kicks', 'Snares y claps', 'Hi-hats', 'Percusiones', 'Risers y FX'];

/**
 * `/productos`: cabecera de flyer con accesos a cada grupo; cada grupo en dos columnas (título y descripción fijos a
 * la izquierda, productos a la derecha) para que los productos no queden enterrados bajo el texto.
 */
export default function ProductsPage() {
  const { data: settings, isPending: settingsPending } = useSiteSettings();
  const products = useProducts();
  const items = products.data ?? [];
  // Se espera también a los ajustes (introducción y textos de cada grupo): si llegan después, empujarían la lista.
  const loading = products.isPending || settingsPending;
  const stack = items.slice(0, 3);
  const groups = loading
    ? []
    : PRODUCT_TYPES.map((type) => ({ type, items: items.filter((p) => p.type === type) })).filter((g) => g.items.length > 0);

  return (
    <>
      {settings && <Seo {...productsMeta(settings, items, SITE_URL)} siteName={settings.producerName} />}

      <section className={s.hero} aria-labelledby="productos-titulo">
        <div className={`container ${s.heroGrid}`}>
          <div>
            <p className={s.kicker}>Productos digitales</p>
            <h1 id="productos-titulo" className={s.title}>
              El arsenal <span className={s.titleHit}>del estudio</span>
            </h1>
            <div className={s.heroFoot}>
              {settings?.productsIntro.trim() ? (
                <RichText text={settings.productsIntro} className={s.lead} />
              ) : (
                <p className={s.lead}>Drumkits y plantillas para que empieces con el mismo material con el que trabajamos.</p>
              )}
              {groups.length > 1 && (
                <nav className={s.jump} aria-label="Ir a">
                  {groups.map((g) => (
                    <a key={g.type} href={`#${GROUPS[g.type].anchor}`}>
                      {GROUPS[g.type].title}
                      <span className={s.jumpCount}>{g.items.length}</span>
                    </a>
                  ))}
                </nav>
              )}
            </div>
          </div>

          {/* Las portadas de los productos, abanicadas: la de delante enlaza a su ficha con el precio. */}
          {stack.length > 0 ? (
            <div className={s.stack} data-count={stack.length}>
              {stack
                .slice()
                .reverse()
                .map((p, i, arr) => (
                  <Link
                    key={p.id}
                    to={`/productos/${p.slug}`}
                    className={s.stackCover}
                    style={{ '--i': arr.length - 1 - i } as CSSProperties}
                    tabIndex={i === arr.length - 1 ? 0 : -1}
                    aria-hidden={i === arr.length - 1 ? undefined : true}
                  >
                    {p.coverUrl ? <img src={p.coverUrl} alt="" /> : <span className={s.stackBlank} />}
                    {i === arr.length - 1 && (
                      <span className={s.stackTag}>
                        <span className={s.stackName}>{p.title}</span>
                        <span className={`${s.stackPrice} tnum`}>{formatMoney(p.priceCents, p.currency)}</span>
                      </span>
                    )}
                  </Link>
                ))}
            </div>
          ) : (
            /* Sin productos publicados: qué trae un pack, como un listado de carpetas con su forma de onda. */
            <div className={s.pack} aria-hidden="true">
              <div className={s.packHead}>
                <Icon name="download" size={16} />
                <span>Drumkit.zip</span>
                <span className={s.packSize}>WAV</span>
              </div>
              <ul>
                {PACK_FOLDERS.map((f, n) => (
                  <li key={f}>
                    <span className={s.packName}>{f}</span>
                    <span className={s.packWave} style={{ '--seed': n } as CSSProperties} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ul className={s.perks}>
            {PERKS.map((p) => (
              <li key={p.text}>
                <Icon name={p.icon} size={18} aria-hidden="true" />
                {p.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container">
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
          <section key={g.type} id={group.anchor} className={`container ${s.group}`} aria-labelledby={`${group.anchor}-titulo`}>
            <div className={s.groupInfo}>
              <h2 id={`${group.anchor}-titulo`} className={s.groupTitle}>
                {group.title}
              </h2>
              {body.trim() && <RichText text={body} className={s.groupText} />}
            </div>
            <ProductShowcase products={g.items} />
          </section>
        );
      })}

      {settings && <ImportantInfo text={settings.productsInfo} id="info-productos" />}
      {settings && <ContactCta title={settings.contactCtaTitle} body={settings.contactCtaBody} />}
    </>
  );
}
