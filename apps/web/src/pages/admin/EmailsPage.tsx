import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { emailLabel } from '../../features/admin/emailLabels';
import { useAdminEmails, type EmailLogItem } from '../../features/admin/api';
import { useListParams } from '../../features/admin/useListParams';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';

const STATUS: Record<EmailLogItem['status'], { label: string; tone: 'success' | 'danger' | 'info' }> = {
  sent: { label: 'Enviado', tone: 'success' },
  queued: { label: 'En cola', tone: 'info' },
  failed: { label: 'Fallido', tone: 'danger' },
};

export default function EmailsPage() {
  const { page, filters, set } = useListParams(['status'] as const);
  const { data, isPending, isError, error, refetch } = useAdminEmails({ page, status: filters.status });
  const qc = useQueryClient();
  const toast = useToast();
  const retry = useMutation({
    mutationFn: (id: string) => api.post<{ message: string }>(`/admin/emails/${id}/retry`),
    onSuccess: (r) => {
      toast(r.message);
      void qc.invalidateQueries({ queryKey: ['admin', 'emails'] });
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Correos enviados</h1>
          <p className={a.sub}>Registro de correos transaccionales. Los fallidos se reintentan solos; aquí puedes forzarlo.</p>
        </div>
        <Button icon="refresh" onClick={() => void refetch()}>
          Actualizar
        </Button>
      </div>
      <div className={a.toolbar}>
        <Select aria-label="Estado" value={filters.status ?? ''} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Todos</option>
          {(Object.keys(STATUS) as EmailLogItem['status'][]).map((st) => (
            <option key={st} value={st}>
              {STATUS[st].label}
            </option>
          ))}
        </Select>
      </div>
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState icon="mail" title="No hay correos" />
      ) : (
        <>
          <div className={a.tableWrap}>
            <table className={a.table}>
              <thead>
                <tr>
                  <th scope="col">Asunto</th>
                  <th scope="col">Para</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Intentos</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">
                    <span className="visually-hidden">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.subject}</strong>
                      <div className={a.muted} style={{ fontSize: 'var(--fs-xs)' }}>
                        {emailLabel(m.template)}
                      </div>
                      {m.lastError && m.status !== 'sent' && <div style={{ color: 'var(--c-danger)', fontSize: 'var(--fs-xs)' }}>{m.lastError}</div>}
                    </td>
                    <td>{m.to}</td>
                    <td>
                      <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                    </td>
                    <td className="tnum">{m.attempts}</td>
                    <td className={a.muted} style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(m.sentAt ?? m.createdAt)}
                    </td>
                    <td>
                      {m.retryable && (
                        <Button size="sm" icon="refresh" loading={retry.isPending && retry.variables === m.id} onClick={() => retry.mutate(m.id)}>
                          Reintentar
                        </Button>
                      )}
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
