import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ORDER_STATUSES } from '@beats/shared';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Input, Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import a from '../../features/admin/admin.module.css';
import { useAdminOrders } from '../../features/admin/api';
import { useListParams } from '../../features/admin/useListParams';
import { ORDER_STATUS_LABEL, OrderStatusBadge } from '../../features/orders/OrderStatusBadge';
import { formatDateTime, formatMoney } from '../../lib/format';

export default function SalesPage() {
  const { page, filters, set } = useListParams(['q', 'status'] as const);
  const [search, setSearch] = useState(filters.q ?? '');
  const { data, isPending, isError, error, refetch } = useAdminOrders({ page, q: filters.q, status: filters.status });

  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.q ?? '') !== search.trim()) set({ q: search.trim() });
    }, 300);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Ventas</h1>
          <p className={a.sub}>{data ? `${data.total} pedidos` : ' '}</p>
        </div>
      </div>
      <div className={a.toolbar}>
        <Input type="search" placeholder="Nº de pedido, nombre o correo…" aria-label="Buscar pedidos" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Estado" value={filters.status ?? ''} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Todos menos abandonados</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {ORDER_STATUS_LABEL[st]}
            </option>
          ))}
        </Select>
      </div>
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState icon="receipt" title={filters.q || filters.status ? 'Ningún pedido coincide' : 'Todavía no hay ventas'} />
      ) : (
        <>
          <div className={a.tableWrap}>
            <table className={a.table}>
              <thead>
                <tr>
                  <th scope="col">Pedido</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Licencias</th>
                  <th scope="col">Total</th>
                  <th scope="col">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link to={`/admin/ventas/${o.id}`} className={`${a.rowLink} mono`}>
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td>
                      {o.customerName}
                      <br />
                      <span className={a.muted}>{o.customerEmail}</span>
                    </td>
                    <td>
                      <OrderStatusBadge status={o.status} />
                    </td>
                    <td className="mono">
                      {o.itemCount} {o.hasExclusive && <Badge tone="accent">Exclusiva</Badge>}
                    </td>
                    <td className="mono">{formatMoney(o.totalCents, o.currency)}</td>
                    <td className={a.muted} style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(o.paidAt ?? o.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(p) => set({ page: p })} />
        </>
      )}
    </>
  );
}
