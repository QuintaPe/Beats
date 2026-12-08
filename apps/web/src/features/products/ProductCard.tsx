import { Link } from 'react-router';
import { PRODUCT_TYPE_LABELS, type ProductDTO } from '@beats/shared';
import { formatMoney } from '../../lib/format';
import { PlayButton } from '../player/PlayButton';
import { useTrackStatus, type Track } from '../player/PlayerProvider';
import s from '../catalog/BeatCard.module.css';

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
            <PlayButton track={productTrack(product)} queue={queue} size={52} />
          </span>
        )}
      </div>
      <Link to={`/productos/${product.slug}`} className={s.title}>
        {product.title}
      </Link>
      {product.summary && <span className={s.summary}>{product.summary}</span>}
      <div className={`${s.meta} mono`}>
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
