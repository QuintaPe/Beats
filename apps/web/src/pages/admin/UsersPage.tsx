import { useEffect, useState } from 'react';
import { USER_ROLES } from '@beats/shared';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Input, Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import a from '../../features/admin/admin.module.css';
import { useAdminUsers } from '../../features/admin/api';
import { useListParams } from '../../features/admin/useListParams';
import { formatDate, formatMoney } from '../../lib/format';

const ROLE_LABEL: Record<string, string> = { customer: 'Clientes', admin: 'Administradores' };

export default function UsersPage() {
  const { page, filters, set } = useListParams(['q', 'role'] as const);
  const [search, setSearch] = useState(filters.q ?? '');
  const { data, isPending, isError, error, refetch } = useAdminUsers({ page, q: filters.q, role: filters.role });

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
          <h1 className={a.title}>Usuarios</h1>
          <p className={a.sub}>{data ? `${data.total} cuentas` : ' '}</p>
        </div>
      </div>
      <div className={a.toolbar}>
        <Input type="search" placeholder="Buscar por nombre o correo…" aria-label="Buscar usuarios" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Rol" value={filters.role ?? ''} onChange={(e) => set({ role: e.target.value })}>
          <option value="">Todos los roles</option>
          {USER_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r] ?? r}
            </option>
          ))}
        </Select>
      </div>
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState icon="users" title="Ningún usuario coincide" />
      ) : (
        <>
          <div className={a.tableWrap}>
            <table className={a.table}>
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Correo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Pedidos</th>
                  <th scope="col">Gastado</th>
                  <th scope="col">Alta</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong> {u.role === 'admin' && <Badge tone="accent">Admin</Badge>}
                    </td>
                    <td>{u.email}</td>
                    <td>
                      {u.disabled ? (
                        <Badge tone="danger">Bloqueado</Badge>
                      ) : u.emailVerified ? (
                        <Badge tone="success">Verificado</Badge>
                      ) : (
                        <Badge>Sin verificar</Badge>
                      )}
                    </td>
                    <td className="mono">{u.paidOrders}</td>
                    <td className="mono">{formatMoney(u.totalSpentCents)}</td>
                    <td className={a.muted}>{formatDate(u.createdAt)}</td>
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
