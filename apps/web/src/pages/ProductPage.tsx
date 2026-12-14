import { Link, useParams } from 'react-router';
import { parseRichText, PRODUCT_TYPE_LABELS } from '@beats/shared';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Section } from '../components/Page';
import { RichText } from '../components/RichText';
import { AddProductToCart } from '../features/cart/AddToCart';
import { PlayButton } from '../features/player/PlayButton';
import { useProduct, useProducts } from '../features/products/api';
import { ProductGrid, productTrack } from '../features/products/ProductCard';
import { useSiteName } from '../features/site/useSiteSettings';
import { ApiError } from '../lib/api';
import { formatBytes, formatMoney } from '../lib/format';
import { productMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';
import NotFoundPage from './NotFoundPage';
import s from './BeatPage.module.css';
import p from './ProductPage.module.css';

/**
 * «Qué incluye»: si la lista es de cantidades («20 kicks», «30 hi-hats»), cada una en grande con el total; si no, la
 * lista como etiquetas. Los párrafos sueltos se muestran debajo.
 */
function Contents({ text }: { text: string }) {
  const blocks = parseRichText(text);
  const items = blocks.flatMap((b) => (b.type === 'list' ? b.items : []));
  const counts = items.map((i) => /^(\d[\d.]*)\s+(.+)$/.exec(i.trim()));
  if (items.length === 0 || counts.some((m) => !m)) return <RichText text={text} className={`${p.text} ${p.chips}`} />;
  const total = counts.reduce((sum, m) => sum + Number(m![1]!.replace(/\./g, '')), 0);
  const prose = blocks.filter((b) => b.type === 'paragraph').map((b) => ('text' in b ? b.text : ''));
  return (
    <div className={p.contents}>
      <ul className={p.counts}>
        {counts.map((m, i) => (
          <li key={i}>
            <span className={p.countValue}>{m![1]}</span>
            <span className={p.countLabel}>{m![2]}</span>
          </li>
        ))}
        {counts.length > 1 && (
          <li className={p.countTotal}>
            <span className={p.countValue}>{new Intl.NumberFormat('es-ES').format(total)}</span>
            <span className={p.countLabel}>en total</span>
          </li>
        )}
      </ul>
      {prose.map((t, i) => (
        <p key={i} className={p.text}>
          {t}
        </p>
      ))}
    </div>
  );
}

/** Pasos de la compra de un producto: cómo funciona de verdad la tienda (Stripe, descarga en la cuenta y por correo). */
const BUY_STEPS = [
  { title: 'Añádelo al carrito', text: 'Junto con beats u otros productos, si quieres.' },
  { title: 'Paga con Stripe', text: 'Pago seguro con tarjeta.' },
  { title: 'Descárgalo al momento', text: 'Desde tu cuenta y en el correo de confirmación.' },
];

/** Otros productos (sin el actual), con las tarjetas de la portada. */
function MoreProducts({ productId }: { productId: string }) {
  const products = useProducts();
  const others = (products.data ?? []).filter((x) => x.id !== productId).slice(0, 4);
  if (others.length === 0) return null;
  return (
    <Section title="Más del arsenal" id="mas-productos" link={{ to: '/productos', label: 'Todos los productos' }}>
      <ProductGrid products={others} />
    </Section>
  );
}

/** `/productos/:slug` (Fase 9): ficha con demo, contenido, requisitos, condiciones de uso y compra directa. */
export default function ProductPage() {
  const { slug = '' } = useParams();
  const { data: product, isPending, isError, error, refetch } = useProduct(slug);
  const siteName = useSiteName();

  if (isPending) {
    return (
      <div className={`container ${s.top}`}>
        <Skeleton height={400} radius="var(--r-lg)" />
        <div className={s.info}>
          <Skeleton height={48} width="70%" />
          <Skeleton height={72} />
        </div>
      </div>
    );
  }
  if (isError) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage what="Este producto no existe o ya no está a la venta." />;
    return (
      <div className="container" style={{ paddingBlock: 'var(--s-12)' }}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );
  }

  const type = PRODUCT_TYPE_LABELS[product.type];
  const price = formatMoney(product.priceCents, product.currency);
  const hasDetails = !!(product.description.trim() || product.contents.trim() || product.requirements.trim());
  return (
    <>
      <Seo {...productMeta(product, siteName, SITE_URL)} siteName={siteName} />
      <div className={s.hero}>
        {product.coverUrl && <img className={s.backdrop} src={product.coverUrl} alt="" aria-hidden="true" decoding="async" />}
        <div className={`container ${s.top}`}>
          <div className={`${s.art} ${p.art}`}>
            {product.coverUrl && (
              <img src={product.coverUrl} alt={`Portada de ${product.title}`} width={440} height={440} fetchPriority="high" decoding="async" />
            )}
            {product.demoUrl && (
              <span className={p.artPlay}>
                <PlayButton track={productTrack(product)} size={72} overlay />
                <span className={p.artPlayLabel}>Escuchar demo</span>
              </span>
            )}
          </div>
          <div className={s.info}>
            <nav className={s.crumbs} aria-label="Ruta">
              <Link to="/productos">Productos</Link>
              <span aria-hidden="true">/</span>
              <span>{type}</span>
            </nav>
            <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
              <span className={s.status}>
                <Icon name="download" size={16} aria-hidden="true" />
                Descarga inmediata
              </span>
              <h1 className={s.title}>{product.title}</h1>
            </div>
            {product.summary && <p className={s.description}>{product.summary}</p>}

            <dl className={s.specs}>
              <div className={s.spec}>
                <dt className="label">Tipo</dt>
                <dd className={s.specValue}>{type}</dd>
              </div>
              <div className={s.spec}>
                <dt className="label">Formato</dt>
                <dd className={s.specValue}>{product.deliveryFormat || 'Descarga digital'}</dd>
              </div>
              {product.fileSizeBytes !== null && (
                <div className={s.spec}>
                  <dt className="label">Tamaño</dt>
                  <dd className={s.specValue}>{formatBytes(product.fileSizeBytes)}</dd>
                </div>
              )}
            </dl>

            <div className={s.buy}>
              <span className={`${p.price} tnum`}>{price}</span>
              <div className={p.cart}>
                <AddProductToCart productId={product.id} title={product.title} />
              </div>
            </div>
            <ul className={p.perks}>
              <li>
                <Icon name="lock" size={16} aria-hidden="true" /> Pago seguro con Stripe
              </li>
              <li>
                <Icon name="download" size={16} aria-hidden="true" /> Descarga desde tu cuenta y por correo
              </li>
            </ul>
          </div>
        </div>
      </div>

      {hasDetails && (
        <div className={`container ${p.details}`}>
          {product.description.trim() && (
            <section aria-labelledby="descripcion">
              <h2 id="descripcion" className={p.heading}>
                Descripción
              </h2>
              <RichText text={product.description} className={p.text} />
            </section>
          )}
          {product.contents.trim() && (
            <section aria-labelledby="contenido">
              <h2 id="contenido" className={p.heading}>
                Qué incluye
              </h2>
              <Contents text={product.contents} />
            </section>
          )}
          {product.requirements.trim() && (
            <section aria-labelledby="requisitos">
              <h2 id="requisitos" className={p.heading}>
                Requisitos
              </h2>
              <RichText text={product.requirements} className={p.text} />
            </section>
          )}
        </div>
      )}

      {product.terms.trim() && (
        <div className={`container ${p.termsWrap}`}>
          <details className={p.terms}>
            <summary>
              Condiciones de uso <Icon name="chevronDown" size={18} />
            </summary>
            <RichText text={product.terms} className={p.text} />
          </details>
        </div>
      )}

      <section className={`container ${p.stepsBlock}`} aria-labelledby="como-comprar">
        <h2 id="como-comprar" className={p.heading}>
          Así de fácil
        </h2>
        <ol className={p.steps}>
          {BUY_STEPS.map((st) => (
            <li key={st.title}>
              <span className={p.stepTitle}>{st.title}</span>
              <span className={p.stepText}>{st.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <MoreProducts productId={product.id} />
    </>
  );
}
