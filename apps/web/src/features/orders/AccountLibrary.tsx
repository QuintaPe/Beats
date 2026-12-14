import { useState } from "react";
import { Link } from "react-router";
import { Button, ButtonAnchor, ButtonLink } from "../../components/Button";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/Feedback";
import { Icon } from "../../components/Icon";
import { RichText } from "../../components/RichText";
import { API_BASE } from "../../lib/api";
import { formatBytes, formatDate, formatMoney } from "../../lib/format";
import { useMyLicenses, useMyOrders } from "../cart/api";
import { LicensePdfDialog } from "./LicensePdfDialog";
import { OrderStatusBadge } from "./OrderStatusBadge";
import s from "./AccountLibrary.module.css";

/** Las descargas son navegaciones normales a la API: valida la sesión y redirige a una URL firmada de 5 minutos. */
const downloadUrl = (grantId: string, kind: string) =>
  `${API_BASE}/downloads/${grantId}/${kind}`;

export function LicensesList() {
  const { data, isPending, isError, error, refetch } = useMyLicenses();
  const [pdf, setPdf] = useState<{
    grantId: string;
    licenseNumber: string;
    title: string;
  } | null>(null);
  if (isPending) return <LoadingState />;
  if (isError)
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (data.length === 0) {
    return (
      <EmptyState
        icon="music"
        title="Aún no tienes compras"
        action={
          <div
            style={{
              display: "flex",
              gap: "var(--s-3)",
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            <ButtonLink to="/productos" variant="primary">
              Ver productos
            </ButtonLink>
            <ButtonLink to="/beats" variant="secondary">
              Explorar beats
            </ButtonLink>
          </div>
        }
      >
        Cuando compres un beat o un producto, aquí tendrás sus archivos (y el
        contrato de cada licencia), sin límite de descargas.
      </EmptyState>
    );
  }
  return (
    <>
      {pdf && <LicensePdfDialog {...pdf} onClose={() => setPdf(null)} />}
      <ul className={s.list}>
        {data.map((g) => {
          const product = g.kind === "product";
          return (
            <li
              key={g.id}
              className={[s.item, g.status === "revoked" && s.revoked]
                .filter(Boolean)
                .join(" ")}
            >
              <div className={s.cover}>
                {g.coverUrl ? (
                  <img src={g.coverUrl} alt="" loading="lazy" />
                ) : (
                  <Icon name={product ? "grid" : "music"} />
                )}
              </div>
              <div className={s.body}>
                <div className={s.head}>
                  <strong className={s.title}>
                    {g.slug ? (
                      <Link
                        to={`/${product ? "productos" : "beats"}/${g.slug}`}
                      >
                        {g.title}
                      </Link>
                    ) : (
                      g.title
                    )}
                  </strong>
                  <span className={s.meta}>
                    <span
                      className={[
                        s.license,
                        g.isExclusive && s.licenseExclusive,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {g.licenseName}
                    </span>
                    {g.status === "revoked" && (
                      <Badge tone="danger">Anulada</Badge>
                    )}
                  </span>
                  <span className={`${s.small} tnum`}>
                    {g.licenseNumber} · {formatDate(g.grantedAt)} · Pedido{" "}
                    {g.orderNumber}
                  </span>
                </div>
                {g.status === "active" ? (
                  <div className={s.downloads}>
                    {g.files.length === 0 && (
                      <p className={s.small}>
                        Los archivos de esta compra no están disponibles ahora
                        mismo. <Link to="/contacto">Escríbenos</Link> y te los
                        enviamos.
                      </p>
                    )}
                    {g.files.map((f) => (
                      <ButtonAnchor
                        key={f.fileType}
                        href={downloadUrl(g.id, f.fileType)}
                        size="sm"
                        icon="download"
                      >
                        {f.label}{" "}
                        <span className={s.size}>
                          {formatBytes(f.sizeBytes)}
                        </span>
                      </ButtonAnchor>
                    ))}
                    {!product && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="file"
                        onClick={() =>
                          setPdf({
                            grantId: g.id,
                            licenseNumber: g.licenseNumber,
                            title: g.title,
                          })
                        }
                      >
                        Ver contrato (PDF)
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className={s.small}>
                    Esta compra se anuló por un reembolso o una disputa del pago
                    y sus archivos ya no se pueden descargar.
                  </p>
                )}
                {g.terms && g.status === "active" && (
                  <details className={s.terms}>
                    <summary>Condiciones de uso</summary>
                    <RichText text={g.terms} />
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function OrdersList() {
  const { data, isPending, isError, error, refetch } = useMyOrders();
  if (isPending) return <LoadingState />;
  if (isError)
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (data.length === 0)
    return <EmptyState icon="receipt" title="Aún no has hecho ningún pedido" />;
  return (
    <ul className={s.list}>
      {data.map((o) => (
        <li key={o.id} className={s.order}>
          <div className={s.orderHead}>
            <strong className={`${s.orderNumber} tnum`}>{o.orderNumber}</strong>
            <OrderStatusBadge status={o.status} />
            <span className={s.small}>
              {formatDate(o.paidAt ?? o.createdAt)}
            </span>
            <strong className={`${s.total} tnum`}>
              {formatMoney(o.totalCents, o.currency)}
            </strong>
          </div>
          <ul className={s.orderItems}>
            {o.items.map((i) => (
              <li key={i.id}>
                <span>
                  {i.title} · <span className={s.small}>{i.licenseName}</span>
                </span>
                <span className="tnum">
                  {formatMoney(i.priceCents, o.currency)}
                </span>
              </li>
            ))}
          </ul>
          {o.status === "pending" && (
            <p className={s.small}>
              Pago en curso. Si lo has completado, se confirmará en unos
              segundos.
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
