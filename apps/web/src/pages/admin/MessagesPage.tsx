import { Link } from 'react-router';
import { MESSAGE_STATUSES, SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS, type MessageStatus } from '@beats/shared';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import a from '../../features/admin/admin.module.css';
import { useAdminMessages, useAdminServices } from '../../features/admin/api';
import { useListParams } from '../../features/admin/useListParams';
import { formatDateTime } from '../../lib/format';

const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = { unread: 'Sin leer', read: 'Leídos', archived: 'Archivados' };

export default function MessagesPage() {
  const { page, filters, set } = useListParams(['status', 'serviceId'] as const);
  const { data, isPending, isError, error, refetch } = useAdminMessages({ page, status: filters.status, serviceId: filters.serviceId });
  const services = useAdminServices();
  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Mensajes</h1>
          <p className={a.sub}>{data ? `${data.unread} sin leer` : ' '}</p>
        </div>
      </div>
      <div className={a.toolbar}>
        <Select aria-label="Filtrar por estado" value={filters.status ?? ''} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Todos</option>
          {MESSAGE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {MESSAGE_STATUS_LABEL[st]}
            </option>
          ))}
        </Select>
        <Select aria-label="Filtrar por servicio" value={filters.serviceId ?? ''} onChange={(e) => set({ serviceId: e.target.value })}>
          <option value="">Todos los servicios</option>
          {SERVICE_CATEGORIES.map((c) => (
            <optgroup key={c} label={SERVICE_CATEGORY_LABELS[c]}>
              {services.data
                ?.filter((s) => s.category === c)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </div>
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState icon="mail" title="No hay mensajes" />
      ) : (
        <>
          <div className={a.tableWrap}>
            <table className={a.table}>
              <thead>
                <tr>
                  <th scope="col">De</th>
                  <th scope="col">Asunto</th>
                  <th scope="col">Recibido</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id} className={m.status === 'unread' ? a.unread : m.status === 'archived' ? a.archived : undefined}>
                    <td>
                      {m.status === 'unread' && (
                        <span className={a.unreadDot}>
                          <span className="visually-hidden">Sin leer: </span>
                        </span>
                      )}
                      {m.name} <span className={a.muted}>· {m.email}</span>
                    </td>
                    <td>
                      <Link to={`/admin/mensajes/${m.id}`} className={a.rowLink} style={{ fontWeight: m.status === 'unread' ? 700 : 400 }}>
                        {m.subject}
                      </Link>
                      {m.serviceTitle && (
                        <>
                          {' '}
                          <Badge tone="accent">{m.serviceTitle}</Badge>
                        </>
                      )}
                      {m.status === 'archived' && (
                        <>
                          {' '}
                          <Badge>Archivado</Badge>
                        </>
                      )}
                    </td>
                    <td className={a.muted} style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(m.createdAt)}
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
