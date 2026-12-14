import { Link, useParams } from 'react-router';
import { PRODUCT_TYPE_LABELS } from '@beats/shared';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Section } from '../components/Page';
import { RichText } from '../components/RichText';
import { AddProductToCart } from '../features/cart/AddToCart';
import { PlayButton } from '../features/player/PlayButton';
import { useProduct } from '../features/products/api';
import { productTrack } from '../features/products/ProductCard';
import { useSiteName } from '../features/site/useSiteSettings';
import { ApiError } from '../lib/api';
import { formatBytes, formatMoney } from '../lib/format';
import { productMeta } from '../lib/routeMeta';
import { Seo, SITE_URL } from '../lib/seo';
import NotFoundPage from './NotFoundPage';
import s from './BeatPage.module.css';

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
  return (
    <>
      <Seo {...productMeta(product, siteName, SITE_URL)} siteName={siteName} />
      <div className={s.hero}>
        {product.coverUrl && <img className={s.backdrop} src={product.coverUrl} alt="" aria-hidden="true" decoding="async" />}
        <div className={`container ${s.top}`}>
          <div className={s.art}>
            {product.coverUrl && (
              <img src={product.coverUrl} alt={`Portada de ${product.title}`} width={440} height={440} fetchPriority="high" decoding="async" />
            )}
          </div>
          <div className={s.info}>
            <nav className={s.crumbs} aria-label="Ruta">
              <Link to="/productos">Productos</Link>
              <span aria-hidden="true">/</span>
              <span>{type}</span>
            </nav>
            <h1 className={s.title}>{product.title}</h1>
            {product.summary && <p className={s.description}>{product.summary}</p>}
            {product.demoUrl && (
              <div className={s.playRow}>
                <PlayButton track={productTrack(product)} size={60} />
                <span className="label">Escuchar demo</span>
              </div>
            )}
            <dl className={s.specs}>
              <div className={s.spec}>
                <dt className="label">Precio</dt>
                <dd className={s.specValue}>{formatMoney(product.priceCents, product.currency)}</dd>
              </div>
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
            <div style={{ maxWidth: 360 }}>
              <AddProductToCart productId={product.id} title={product.title} />
            </div>
            <p className="label">Pago seguro con Stripe. Descarga inmediata desde tu cuenta y por correo.</p>
          </div>
        </div>
      </div>
      {product.description.trim() && (
        <Section title="Descripción" id="descripcion">
          <RichText text={product.description} />
        </Section>
      )}
      {product.contents.trim() && (
        <Section title="Qué incluye" id="contenido">
          <RichText text={product.contents} />
        </Section>
      )}
      {product.requirements.trim() && (
        <Section title="Requisitos" id="requisitos">
          <RichText text={product.requirements} />
        </Section>
      )}
      {product.terms.trim() && (
        <Section title="Condiciones de uso" id="condiciones">
          <RichText text={product.terms} />
        </Section>
      )}
    </>
  );
}
