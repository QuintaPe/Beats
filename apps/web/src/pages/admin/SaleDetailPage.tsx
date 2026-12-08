import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { Alert, Badge, ErrorAlert, ErrorState, LoadingState } from '../../components/Feedback';
import { Field, Textarea } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminOrder } from '../../features/admin/api';
import { OrderStatusBadge } from '../../features/orders/OrderStatusBadge';
import { api } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';

const PAYMENT_LABEL = { created: 'Iniciado', succeeded: 'Cobrado', failed: 'Fallido', refunded: 'Reembolsado', disputed: 'En disputa' } as const;
const EMAIL_LABEL: Record<string, string> = {
  orderConfirmation: 'Confirmación de pedido',
  licenseDelivery: 'Entrega de licencias',
  adminNewSale: 'Aviso de venta (admin)',
  orderRefunded: 'Reembolso (cliente)',
  adminOrderAlert: 'Alerta (admin)',
};

export default function SaleDetailPage() {
  const { id = '' } = useParams();
  const [awaitingRefund, setAwaitingRefund] = useState(false);
  const { data: order, isPending, isError, error, refetch } = useAdminOrder(id, awaitingRefund);
  const qc = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<'refund' | 'resend' | null>(null);
  const [reason, setReason] = useState('');
  const [running, setRunning] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [reasonError, setReasonError] = useState<string | undefined>();
  const refunded = order?.payments.some((p) => p.status === 'refunded') ?? false;

  useEffect(() => {
    if (refunded) setAwaitingRefund(false);
  }, [refunded]);

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;

  const charged = order.payments.find((p) => p.status === 'succeeded');

  const run = async () => {
    if (dialog === 'refund' && reason.trim().length < 3) {
      setReasonError('Indica el motivo del reembolso');
      return;
    }
    setRunning(true);
    setActionError(null);
    try {
      if (dialog === 'refund') {
        await api.post(`/admin/orders/${id}/refund`, { reason: reason.trim() });
        toast('Reembolso solicitado. El pedido se actualizará cuando Stripe lo confirme.');
        setAwaitingRefund(true);
      } else {
        await api.post(`/admin/orders/${id}/resend-delivery`);
        toast('Correo de entrega reenviado con enlaces nuevos');
      }
      setDialog(null);
      void qc.invalidateQueries({ queryKey: adminKeys.order(id) });
    } catch (err) {
      setActionError(err);
      setDialog(null);
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <div className={a.head}>
        <div>
          <Link to="/admin/ventas" className={a.muted}>
            ← Ventas
          </Link>
          <h1 className={`${a.title} mono`}>{order.orderNumber}</h1>
          <div style={{ display: 'flex', gap: 'var(--s-2)', marginTop: 'var(--s-2)', alignItems: 'center' }}>
            <OrderStatusBadge status={order.status} />
            <span className={a.muted}>{formatDateTime(order.createdAt)}</span>
          </div>
        </div>
        <div className={a.actions}>
          {order.status === 'paid' && (
            <Button icon="mail" onClick={() => setDialog('resend')}>
              Reenviar entrega
            </Button>
          )}
          {charged && (
            <Button variant="danger" icon="refresh" onClick={() => setDialog('refund')} disabled={awaitingRefund}>
              Reembolsar
            </Button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gap: 'var(--s-6)' }}>
        {actionError != null && <ErrorAlert error={actionError} />}
        {awaitingRefund && <Alert tone="info">Esperando la confirmación del reembolso por parte de Stripe…</Alert>}
        {order.status === 'needs_review' && (
          <Alert tone="danger">
            Se cobró este pedido pero no se pudo entregar (consulta el correo de alerta). Se solicitó el reembolso automático; si no aparece como
            reembolsado en unos minutos, revisa el pago en el dashboard de Stripe.
          </Alert>
        )}

        <div className={a.grid2}>
          <section className={a.panel} aria-labelledby="items-title">
            <h2 id="items-title" className={a.panelTitle}>
              Artículos
            </h2>
            <div className={a.tableWrap}>
              <table className={a.table}>
                <tbody>
                  {order.items.map((i) => {
                    const grant = order.grants.find((g) => g.orderItemId === i.id);
                    return (
                      <tr key={i.id}>
                        <td>
                          <Link to={i.kind === 'product' ? `/admin/productos/${i.productId}` : `/admin/beats/${i.beatId}`} className={a.rowLink}>
                            {i.title}
                          </Link>
                          <br />
                          <span className={a.muted}>
                            {i.licenseName} {i.isExclusive && <Badge tone="accent">Exclusiva</Badge>}
                          </span>
                          {grant && (
                            <>
                              <br />
                              <span className={`${a.muted} mono`}>
                                {grant.licenseNumber} · {grant.downloads} {grant.downloads === 1 ? 'descarga' : 'descargas'}
                              </span>{' '}
                              {grant.status === 'revoked' && <Badge tone="danger">Anulada</Badge>}
                            </>
                          )}
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatMoney(i.priceCents, order.currency)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td>
                      <strong>Total (IVA incluido)</strong>
                    </td>
                    <td className="mono" style={{ textAlign: 'right' }}>
                      <strong>{formatMoney(order.totalCents, order.currency)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <div style={{ display: 'grid', gap: 'var(--s-6)', alignContent: 'start' }}>
            <section className={a.panel} aria-labelledby="customer-title">
              <h2 id="customer-title" className={a.panelTitle}>
                Cliente
              </h2>
              <p>
                {order.customerName}
                <br />
                <a href={`mailto:${order.customerEmail}`} className={a.rowLink}>
                  {order.customerEmail}
                </a>
              </p>
            </section>

            <section className={a.panel} aria-labelledby="payments-title">
              <h2 id="payments-title" className={a.panelTitle}>
                Pagos (Stripe)
              </h2>
              {order.payments.length === 0 ? (
                <p className={a.muted}>No se llegó a crear la sesión de pago.</p>
              ) : (
                <ul style={{ display: 'grid', gap: 'var(--s-3)', margin: 0, padding: 0, listStyle: 'none' }}>
                  {order.payments.map((p) => (
                    <li key={p.id} style={{ display: 'grid', gap: 'var(--s-1)' }}>
                      <span style={{ display: 'flex', gap: 'var(--s-2)', alignItems: 'center' }}>
                        <Badge tone={p.status === 'succeeded' ? 'success' : p.status === 'created' ? 'info' : 'danger'}>{PAYMENT_LABEL[p.status]}</Badge>
                        <span className="mono">{formatMoney(p.amountCents, p.currency)}</span>
                      </span>
                      {p.providerPaymentId && <span className={`${a.muted} mono`}>{p.providerPaymentId}</span>}
                      {p.failureReason && <span className={a.muted}>{p.failureReason}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={a.panel} aria-labelledby="emails-title">
              <h2 id="emails-title" className={a.panelTitle}>
                Correos
              </h2>
              {order.emails.length === 0 ? (
                <p className={a.muted}>Ninguno.</p>
              ) : (
                <ul style={{ display: 'grid', gap: 'var(--s-2)', margin: 0, padding: 0, listStyle: 'none' }}>
                  {order.emails.map((e) => (
                    <li key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--s-3)' }}>
                      <span>{EMAIL_LABEL[e.template] ?? e.template}</span>
                      <Badge tone={e.status === 'sent' ? 'success' : e.status === 'failed' ? 'danger' : 'info'}>
                        {e.status === 'sent' ? 'Enviado' : e.status === 'failed' ? 'Fallido' : 'En cola'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={dialog !== null}
        title={dialog === 'refund' ? `¿Reembolsar ${formatMoney(order.totalCents, order.currency)}?` : '¿Reenviar el correo de entrega?'}
        confirmLabel={dialog === 'refund' ? 'Reembolsar' : 'Reenviar'}
        tone={dialog === 'refund' ? 'danger' : 'primary'}
        loading={running}
        onConfirm={() => void run()}
        onCancel={() => {
          setDialog(null);
          setReasonError(undefined);
        }}
      >
        {dialog === 'refund' ? (
          <div style={{ display: 'grid', gap: 'var(--s-4)' }}>
            <p>Se devolverá el importe completo al cliente y se anularán sus licencias: dejará de poder descargar los archivos.</p>
            <Field label="Motivo" hint="Queda en el registro de auditoría y en Stripe." error={reasonError}>
              <Textarea
                rows={3}
                value={reason}
                maxLength={300}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError(undefined);
                }}
              />
            </Field>
          </div>
        ) : (
          <>Se enviará a {order.customerEmail} con enlaces de descarga nuevos, válidos 7 días.</>
        )}
      </ConfirmDialog>
    </>
  );
}
