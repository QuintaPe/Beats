import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { FILE_TYPE_LABELS, type CartItem, type Quote } from '@beats/shared';
import { Button, ButtonLink } from '../components/Button';
import { Alert, EmptyState, ErrorAlert, ErrorState, LoadingState } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { useSession } from '../features/auth/session';
import { quoteKey, useQuote, useStartCheckout } from '../features/cart/api';
import { cart, cartKey, useCart } from '../features/cart/cart';
import { api, ApiError } from '../lib/api';
import { formatMoney } from '../lib/format';
import { Seo } from '../lib/seo';
import s from './CartPage.module.css';

/** Una clave de idempotencia por contenido del carrito: repetir «Pagar» con el mismo carrito reutiliza la sesión. */
function useIdempotencyKey(items: CartItem[]) {
  const ref = useRef<{ sig: string; key: string } | null>(null);
  const sig = JSON.stringify(items);
  if (ref.current?.sig !== sig) ref.current = { sig, key: crypto.randomUUID() };
  return {
    key: ref.current.key,
    /** Tras un intento rechazado se usa una clave nueva (la anterior ya está asociada a un pedido cerrado). */
    renew: () => (ref.current = { sig, key: crypto.randomUUID() }),
  };
}

export default function CartPage() {
  const { items } = useCart();
  const { data: user, isPending: sessionPending } = useSession();
  const userId = user?.id ?? null;
  const quote = useQuote(items, userId);
  const start = useStartCheckout();
  const qc = useQueryClient();
  const idem = useIdempotencyKey(items);
  const [sp, setSp] = useSearchParams();
  const [cancelled, setCancelled] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  // Vuelta desde Stripe sin pagar: se cancela el pedido para liberar la reserva al momento.
  const cancelledOrder = sp.get('cancelado');
  useEffect(() => {
    if (!cancelledOrder || sessionPending) return;
    setCancelled(true);
    if (userId) void api.post(`/checkout/orders/${cancelledOrder}/cancel`).catch(() => undefined);
    setSp(
      (prev) => {
        prev.delete('cancelado');
        return prev;
      },
      { replace: true },
    );
  }, [cancelledOrder, sessionPending, userId, setSp]);

  const pay = () => {
    start.mutate(
      { items, idempotencyKey: idem.key },
      {
        onSuccess: (res) => {
          setRedirecting(true);
          window.location.assign(res.url);
        },
        onError: (err) => {
          idem.renew();
          // El servidor devuelve el presupuesto actualizado: se muestra qué ha cambiado.
          if (err instanceof ApiError && err.code === 'CART_CHANGED' && err.details) {
            qc.setQueryData(quoteKey(items, userId), err.details as Quote);
          } else {
            void quote.refetch();
          }
        },
      },
    );
  };

  const header = (
    <section className={s.hero} aria-labelledby="carrito-titulo">
      <div className="container">
        <p className={s.kicker}>Tu compra</p>
        <h1 id="carrito-titulo" className={s.heroTitle}>
          Carrito
          {items.length > 0 && <span className={s.heroCount}>{items.length}</span>}
        </h1>
      </div>
    </section>
  );

  if (items.length === 0) {
    return (
      <>
        <Seo title="Carrito" noindex />
        {header}
        <div className="container">
          {cancelled && <Alert tone="info">Has cancelado el pago. No se ha realizado ningún cargo.</Alert>}
          <EmptyState
            icon="cart"
            title="Tu carrito está vacío"
            action={
              <div style={{ display: 'flex', gap: 'var(--s-3)', flexWrap: 'wrap', justifyContent: 'center' }}>
                <ButtonLink to="/beats" variant="primary">
                  Explorar beats
                </ButtonLink>
                <ButtonLink to="/productos" variant="secondary">
                  Ver productos
                </ButtonLink>
              </div>
            }
          >
            Elige una licencia en la ficha de un beat, o añade un drumkit o una plantilla desde Productos.
          </EmptyState>
        </div>
      </>
    );
  }

  const q = quote.data;
  const unavailable = q?.items.filter((i) => i.problem).map(cartKey) ?? [];
  const count = items.length === 1 ? '1 artículo' : `${items.length} artículos`;

  return (
    <>
      <Seo title="Carrito" noindex />
      {header}
      <div className={`container ${s.layout}`}>
        <div className={s.lines}>
          {cancelled && <Alert tone="info">Has cancelado el pago. No se ha realizado ningún cargo; tu carrito sigue aquí.</Alert>}
          {quote.isPending ? (
            <LoadingState />
          ) : quote.isError && !q ? (
            <ErrorState error={quote.error} onRetry={() => void quote.refetch()} />
          ) : (
            <ul className={s.list}>
              {q!.items.map((i) => {
                const product = i.kind === 'product';
                const href = i.slug ? `/${product ? 'productos' : 'beats'}/${i.slug}` : null;
                const fallback = product ? 'Producto no disponible' : 'Beat no disponible';
                return (
                  <li key={cartKey(i)} className={[s.line, i.problem && s.problem].filter(Boolean).join(' ')}>
                    <div className={s.cover}>
                      {i.coverUrl ? <img src={i.coverUrl} alt="" loading="lazy" /> : <Icon name={product ? 'grid' : 'music'} />}
                    </div>
                    <div className={s.info}>
                      <strong className={s.title}>{href ? <Link to={href}>{i.title}</Link> : (i.title ?? fallback)}</strong>
                      <span className={s.meta}>
                        <span className={[s.license, i.isExclusive && s.licenseExclusive].filter(Boolean).join(' ')}>
                          {i.licenseName ?? (product ? 'Producto digital' : 'Licencia no disponible')}
                        </span>
                        {i.fileTypes.length > 0 && (
                          <span className={s.files}>{i.fileTypes.map((f) => FILE_TYPE_LABELS[f].split(' ')[0]).join(' · ')}</span>
                        )}
                        {product && !i.problem && <span className={s.files}>Descarga digital</span>}
                      </span>
                      {i.problemMessage && (
                        <span className={s.problemText} role="status">
                          <Icon name="alert" size={14} /> {i.problemMessage}
                        </span>
                      )}
                    </div>
                    <span className={`${s.price} tnum`}>{i.priceCents !== null && !i.problem ? formatMoney(i.priceCents, q!.currency) : '—'}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="trash"
                      aria-label={`Quitar ${i.title ?? fallback} del carrito`}
                      onClick={() => cart.remove([cartKey(i)])}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <div className={s.keepShopping}>
            <Link to="/beats">
              <Icon name="arrowLeft" size={16} /> Seguir escuchando beats
            </Link>
            <Link to="/productos">Ver productos</Link>
          </div>
        </div>

        <aside className={s.summary} aria-label="Resumen del pedido">
          <h2 className={s.summaryTitle}>Total</h2>
          <dl className={s.totals}>
            <dt>{count} · IVA incluido</dt>
            <dd className="tnum">{q ? formatMoney(q.totalCents, q.currency) : '—'}</dd>
          </dl>

          {unavailable.length > 0 && (
            <Alert tone="danger">
              <div style={{ display: 'grid', gap: 'var(--s-3)', justifyItems: 'start' }}>
                <span>Hay productos que ya no se pueden comprar.</span>
                <Button size="sm" onClick={() => cart.remove(unavailable)}>
                  Quitar los no disponibles
                </Button>
              </div>
            </Alert>
          )}
          {start.isError && !(start.error instanceof ApiError && start.error.code === 'CART_CHANGED') && <ErrorAlert error={start.error} />}

          {sessionPending ? null : user ? (
            <Button
              variant="primary"
              size="lg"
              icon="lock"
              block
              loading={start.isPending || redirecting}
              disabled={!q?.purchasable || quote.isFetching}
              onClick={pay}
            >
              Pagar {q ? formatMoney(q.totalCents, q.currency) : ''}
            </Button>
          ) : (
            <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
              <ButtonLink to="/entrar?next=/carrito" variant="primary" size="lg" icon="user" block>
                Inicia sesión para pagar
              </ButtonLink>
              <p className={s.note}>
                ¿No tienes cuenta? <Link to="/registro?next=/carrito">Créala en un minuto</Link>: en ella tendrás siempre tus compras y descargas.
              </p>
            </div>
          )}
          <ul className={s.perks}>
            <li>
              <Icon name="lock" size={16} aria-hidden="true" /> Pago seguro con Stripe
            </li>
            <li>
              <Icon name="download" size={16} aria-hidden="true" /> Descarga al momento, en tu cuenta y por correo
            </li>
            <li>
              <Icon name="file" size={16} aria-hidden="true" /> Recibo de Stripe por correo
            </li>
          </ul>
          <p className={s.note}>
            Al pagar aceptas las <Link to="/licencias">condiciones de cada licencia</Link> y las condiciones de uso de cada producto.
          </p>
        </aside>
      </div>
    </>
  );
}
