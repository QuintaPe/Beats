import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, ButtonLink } from '../components/Button';
import { Alert, ErrorState, Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { useOrder } from '../features/cart/api';
import { cart, cartKey } from '../features/cart/cart';
import { formatMoney } from '../lib/format';
import { Seo } from '../lib/seo';
import r from './PurchaseCompletePage.module.css';

/** Tras pagar se consulta el pedido hasta 2 minutos: la venta la confirma el webhook, no esta redirección. */
const POLL_MS = 120_000;

export default function PurchaseCompletePage() {
  const [sp] = useSearchParams();
  const orderId = sp.get('pedido') ?? '';
  const [polling, setPolling] = useState(true);
  const { data: order, isError, error, refetch } = useOrder(orderId, polling);
  const qc = useQueryClient();

  useEffect(() => {
    const t = setTimeout(() => setPolling(false), POLL_MS);
    return () => clearTimeout(t);
  }, []);

  // Pagado: se quitan del carrito los beats y productos comprados y se refresca la biblioteca.
  useEffect(() => {
    if (order?.status !== 'paid') return;
    cart.remove(order.items.map(cartKey));
    void qc.invalidateQueries({ queryKey: ['account'] });
  }, [order?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = (() => {
    if (!orderId) return <Alert tone="danger">Falta el número de pedido en la dirección.</Alert>;
    if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
    if (!order || order.status === 'pending') {
      return polling ? (
        <div style={{ display: 'grid', justifyItems: 'center', gap: 'var(--s-4)', textAlign: 'center' }}>
          <Spinner size={36} label="Confirmando el pago" />
          <p>Estamos confirmando tu pago con el banco. Suele tardar unos segundos…</p>
        </div>
      ) : (
        <Alert tone="info">
          <div style={{ display: 'grid', gap: 'var(--s-3)', justifyItems: 'start' }}>
            <span>
              Todavía no hemos recibido la confirmación del pago. Si se ha completado, recibirás un correo con tus descargas en cuanto llegue y
              aparecerán en tu cuenta.
            </span>
            <Button size="sm" icon="refresh" onClick={() => void refetch()}>
              Comprobar de nuevo
            </Button>
          </div>
        </Alert>
      );
    }
    if (order.status === 'paid') {
      return (
        <div className={r.receipt}>
          <p className={r.thanks}>
            Te hemos enviado un correo con la confirmación y los enlaces de descarga. También los tienes siempre en tu cuenta.
          </p>
          <ul className={r.items}>
            {order.items.map((i) => (
              <li key={i.id}>
                <span className={r.item}>
                  <strong>{i.title}</strong>
                  <span className={r.license}>{i.licenseName}</span>
                </span>
                <span className={`${r.price} tnum`}>{formatMoney(i.priceCents, order.currency)}</span>
              </li>
            ))}
          </ul>
          <p className={r.total}>
            <span>Total pagado</span>
            <span className={`${r.totalValue} tnum`}>{formatMoney(order.totalCents, order.currency)}</span>
          </p>
          <div className={r.actions}>
            <ButtonLink to="/cuenta?tab=licencias" variant="primary" size="lg" icon="download">
              Ir a mis descargas
            </ButtonLink>
            <ButtonLink to="/beats" variant="secondary" size="lg">
              Seguir escuchando
            </ButtonLink>
          </div>
        </div>
      );
    }
    if (order.status === 'needs_review' || order.status === 'refunded') {
      return (
        <Alert tone="danger">
          Hemos recibido tu pago, pero algún artículo dejó de estar disponible mientras pagabas (o ya lo habías comprado). Te devolvemos el importe
          completo automáticamente y te lo confirmaremos por correo. Si tienes dudas, <Link to="/contacto">escríbenos</Link>.
        </Alert>
      );
    }
    return (
      <Alert tone="info">
        <div style={{ display: 'grid', gap: 'var(--s-3)', justifyItems: 'start' }}>
          <span>Este pago no se ha completado y no se ha realizado ningún cargo.</span>
          <ButtonLink to="/carrito" size="sm">
            Volver al carrito
          </ButtonLink>
        </div>
      </Alert>
    );
  })();

  const paid = order?.status === 'paid';
  return (
    <>
      <Seo title="Compra" noindex />
      <section className={r.hero} aria-labelledby="compra-titulo">
        <div className="container">
          <p className={r.kicker}>{order ? `Pedido ${order.orderNumber}` : 'Tu pedido'}</p>
          <h1 id="compra-titulo" className={r.title}>
            {paid ? (
              <>
                Ya es <span className={r.titleHit}>tuyo</span>
              </>
            ) : (
              'Tu compra'
            )}
          </h1>
          {paid && (
            <p className={r.status}>
              <Icon name="check" size={18} aria-hidden="true" /> Pago confirmado
            </p>
          )}
        </div>
      </section>
      <div className="container">
        <div className={r.body}>{body}</div>
      </div>
    </>
  );
}
