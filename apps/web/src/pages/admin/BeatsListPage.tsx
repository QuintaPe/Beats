import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BEAT_STATUSES, type BeatStatus } from '@beats/shared';
import { ButtonLink } from '../../components/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Input, Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import { AvailabilityBadge } from '../../features/catalog/Availability';
import a from '../../features/admin/admin.module.css';
import { useAdminBeats } from '../../features/admin/api';
import { BEAT_STATUS_LABEL, BeatStatusBadge, PreviewStatusBadge } from '../../features/admin/StatusBadge';
import { useListParams } from '../../features/admin/useListParams';
import { formatDate, formatKeyLabel } from '../../lib/format';

export default function BeatsListPage() {
  const { page, filters, set } = useListParams(['q', 'status'] as const);
  const [search, setSearch] = useState(filters.q ?? '');
  const { data, isPending, isError, error, refetch } = useAdminBeats({ page, q: filters.q, status: filters.status });

  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.q ?? '') !== search.trim()) set({ q: search.trim() });
    }, 300);
    return () => clearTimeout(t);
    // Solo debe reaccionar al texto escrito.
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Beats</h1>
          <p className={a.sub}>{data ? `${data.total} en total` : ' '}</p>
        </div>
        <ButtonLink to="/admin/beats/nuevo" variant="primary" icon="plus">
          Nuevo beat
        </ButtonLink>
      </div>
      <div className={a.toolbar}>
        <Input type="search" placeholder="Buscar por título…" aria-label="Buscar beats" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Estado" value={filters.status ?? ''} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Todos los estados</option>
          {BEAT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {BEAT_STATUS_LABEL[st as BeatStatus]}
            </option>
          ))}
        </Select>
      </div>

      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon="music"
          title={filters.q || filters.status ? 'Ningún beat coincide' : 'Aún no hay beats'}
          action={
            <ButtonLink to="/admin/beats/nuevo" variant="primary" icon="plus">
              Crear el primero
            </ButtonLink>
          }
        />
      ) : (
        <>
          <div className={a.tableWrap}>
            <table className={a.table}>
              <thead>
                <tr>
                  <th scope="col">Beat</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Preview</th>
                  <th scope="col">Disponibilidad</th>
                  <th scope="col">BPM · Tono</th>
                  <th scope="col">Escuchas</th>
                  <th scope="col">Ventas</th>
                  <th scope="col">Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
                        {b.coverUrl ? <img src={b.coverUrl} alt="" className={a.thumb} width={40} height={40} loading="lazy" decoding="async" /> : <span className={a.thumb} />}
                        <Link to={`/admin/beats/${b.id}`} className={a.rowLink}>
                          {b.title}
                        </Link>
                        {b.isFeatured && <span className="label">★</span>}
                      </div>
                    </td>
                    <td>
                      <BeatStatusBadge status={b.status} />
                    </td>
                    <td>
                      <PreviewStatusBadge status={b.previewStatus} />
                    </td>
                    <td>
                      <AvailabilityBadge availability={b.availability} />
                    </td>
                    <td className="mono">
                      {b.bpm} · {formatKeyLabel(b.keyRoot, b.keyMode) ?? '—'}
                    </td>
                    <td className="mono">{b.playCount}</td>
                    <td className="mono">{b.salesCount}</td>
                    <td className={a.muted}>{formatDate(b.updatedAt)}</td>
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
