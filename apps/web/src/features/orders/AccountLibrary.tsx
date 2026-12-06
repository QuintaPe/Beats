import { Link } from 'react-router';
import { ButtonAnchor, ButtonLink } from '../../components/Button';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { API_BASE } from '../../lib/api';
import { formatBytes, formatDate, formatMoney } from '../../lib/format';
import { useMyLicenses, useMyOrders } from '../cart/api';
import { OrderStatusBadge } from './OrderStatusBadge';
import s from './AccountLibrary.module.css';

/** Las descargas son navegaciones normales a la API: valida la sesión y redirige a una URL firmada de 5 minutos. */
const downloadUrl = (grantId: string, kind: string) => `${API_BASE}/downloads/${grantId}/${kind}`;

export function LicensesList() {
  const { data, isPending, isError, error, refetch } = useMyLicenses();
  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (data.length === 0) {
    return (
      <EmptyState icon="music" title="Aún no tienes licencias" action={<ButtonLink to="/beats" variant="primary">Explorar beats</ButtonLink>}>
        Cuando compres un beat, aquí tendrás sus archivos y el contrato de licencia, sin límite de descargas.
      </EmptyState>
    );
  }
  return (
    <ul className={s.list}>
      {data.map((g) => (
        <li key={g.id} className={[s.item, g.status === 'revoked' && s.revoked].filter(Boolean).join(' ')}>
          <div className={s.cover}>{g.coverUrl ? <img src={g.coverUrl} alt="" loading="lazy" /> : <Icon name="music" />}</div>
          <div className={s.body}>
            <div className={s.head}>
              <strong className={s.title}>{g.beatSlug ? <Link to={`/beats/${g.beatSlug}`}>{g.beatTitle}</Link> : g.beatTitle}</strong>
              <span className={s.meta}>
                {g.licenseName}
                {g.isExclusive && <Badge tone="accent">Exclusiva</Badge>}
                {g.status === 'revoked' && <Badge tone="danger">Anulada</Badge>}
              </span>
              <span className={`${s.small} mono`}>
                {g.licenseNumber} · {formatDate(g.grantedAt)} · Pedido {g.orderNumber}
              </span>
            </div>
            {g.status === 'active' ? (
              <div className={s.downloads}>
                {g.files.length === 0 && (
                  <p className={s.small}>
                    Los archivos de esta licencia no están disponibles ahora mismo. <Link to="/contacto">Escríbenos</Link> y te los enviamos.
                  </p>
                )}
                {g.files.map((f) => (
                  <ButtonAnchor key={f.fileType} href={downloadUrl(g.id, f.fileType)} size="sm" icon="download">
                    {f.label} <span className={s.size}>{formatBytes(f.sizeBytes)}</span>
                  </ButtonAnchor>
                ))}
                <ButtonAnchor href={downloadUrl(g.id, 'pdf')} size="sm" variant="ghost" icon="file">
                  Contrato (PDF)
                </ButtonAnchor>
              </div>
            ) : (
              <p className={s.small}>Esta licencia se anuló por un reembolso o una disputa del pago y sus archivos ya no se pueden descargar.</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OrdersList() {
  const { data, isPending, isError, error, refetch } = useMyOrders();
  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (data.length === 0) return <EmptyState icon="receipt" title="Aún no has hecho ningún pedido" />;
  return (
    <ul className={s.list}>
      {data.map((o) => (
        <li key={o.id} className={s.order}>
          <div className={s.orderHead}>
            <strong className="mono">{o.orderNumber}</strong>
            <OrderStatusBadge status={o.status} />
            <span className={s.small}>{formatDate(o.paidAt ?? o.createdAt)}</span>
            <strong className={`${s.total} mono`}>{formatMoney(o.totalCents, o.currency)}</strong>
          </div>
          <ul className={s.orderItems}>
            {o.items.map((i) => (
              <li key={i.id}>
                <span>
                  {i.beatTitle} · <span className={s.small}>{i.licenseName}</span>
                </span>
                <span className="mono">{formatMoney(i.priceCents, o.currency)}</span>
              </li>
            ))}
          </ul>
          {o.status === 'pending' && (
            <p className={s.small}>Pago en curso. Si lo has completado, se confirmará en unos segundos.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
