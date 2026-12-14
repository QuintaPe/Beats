import { Link } from 'react-router';
import { PRODUCT_TYPE_LABELS, type ProductDTO } from '@beats/shared';
import { formatMoney } from '../../lib/format';
import { PlayButton } from '../player/PlayButton';
import { useTrackStatus, type Track } from '../player/PlayerProvider';
import { Icon } from '../../components/Icon';
import s from '../catalog/BeatCard.module.css';
import show from './ProductShowcase.module.css';

/** Pista del reproductor para la demo de un producto (sin BPM ni recuento de escuchas). */
export const productTrack = (p: ProductDTO): Track => ({
  id: p.id,
  slug: p.slug,
  title: p.title,
  coverUrl: p.coverUrl,
  previewUrl: p.demoUrl,
  durationSeconds: null,
  kind: 'product',
  subtitle: `${PRODUCT_TYPE_LABELS[p.type]} · demo`,
});

/** Tarjeta de producto: misma presentación que la de un beat (portada, demo, título y precio). */
export function ProductCard({ product, queue }: { product: ProductDTO; queue: Track[] }) {
  const { isCurrent } = useTrackStatus(product.id);
  return (
    <li className={[s.card, isCurrent && s.current].filter(Boolean).join(' ')}>
      <div className={s.art}>
        {product.coverUrl && <img src={product.coverUrl} alt="" loading="lazy" decoding="async" />}
        {product.demoUrl && (
          <span className={s.play}>
            <PlayButton track={productTrack(product)} queue={queue} size={52} overlay />
          </span>
        )}
      </div>
      <Link to={`/productos/${product.slug}`} className={s.title}>
        {product.title}
      </Link>
      {product.summary && <span className={s.summary}>{product.summary}</span>}
      <div className={`${s.meta} tnum`}>
        <span>{PRODUCT_TYPE_LABELS[product.type]}</span>
        <span className={s.price}>{formatMoney(product.priceCents, product.currency)}</span>
      </div>
    </li>
  );
}

export function ProductGrid({ products }: { products: ProductDTO[] }) {
  const queue = products.filter((p) => p.demoUrl).map(productTrack);
  return (
    <ul className={s.grid}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} queue={queue} />
      ))}
    </ul>
  );
}

/**
 * Escaparate de `/productos`: cada producto en grande (portada con la demo, tipo, título, resumen, precio y acceso a
 * la ficha), apilados. Pensado para catálogos cortos, donde la rejilla de tarjetas dejaba huecos.
 */
export function ProductShowcase({ products }: { products: ProductDTO[] }) {
  const queue = products.filter((p) => p.demoUrl).map(productTrack);
  return (
    <ul className={show.list}>
      {products.map((p) => (
        <li key={p.id} className={show.item}>
          <div className={show.art}>
            {p.coverUrl && <img src={p.coverUrl} alt="" loading="lazy" decoding="async" />}
            {p.demoUrl && (
              <span className={show.play}>
                <PlayButton track={productTrack(p)} queue={queue} size={52} overlay />
              </span>
            )}
          </div>
          <div className={show.body}>
            <span className={show.type}>
              {PRODUCT_TYPE_LABELS[p.type]}
              {p.demoUrl && ' · con demo'}
            </span>
            <Link to={`/productos/${p.slug}`} className={show.title}>
              {p.title}
            </Link>
            {p.summary && <p className={show.summary}>{p.summary}</p>}
            <div className={show.buy}>
              <span className={`${show.price} tnum`}>{formatMoney(p.priceCents, p.currency)}</span>
              <span className={show.cta} aria-hidden="true">
                Ver producto <Icon name="arrowRight" size={16} />
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
