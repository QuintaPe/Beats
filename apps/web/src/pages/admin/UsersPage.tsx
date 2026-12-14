import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { USER_ROLES } from '@beats/shared';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { Badge, EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Input, Select } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import a from '../../features/admin/admin.module.css';
import { useToast } from '../../components/Toast';
import { useAdminUsers, type AdminUser } from '../../features/admin/api';
import { useSession } from '../../features/auth/session';
import { api, errorMessage } from '../../lib/api';
import { useListParams } from '../../features/admin/useListParams';
import { formatDate, formatMoney } from '../../lib/format';

const ROLE_LABEL: Record<string, string> = { customer: 'Clientes', admin: 'Administradores' };

export default function UsersPage() {
  const { page, filters, set } = useListParams(['q', 'role'] as const);
  const [search, setSearch] = useState(filters.q ?? '');
  const { data, isPending, isError, error, refetch } = useAdminUsers({ page, q: filters.q, role: filters.role });
  const me = useSession().data;
  const qc = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<{ user: AdminUser; action: 'disable' | 'delete' } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'users'] });

  const enable = async (u: AdminUser) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { disabled: false });
      await refresh();
      toast(`${u.name} puede volver a entrar`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const confirm = async () => {
    if (!pending) return;
    const { user, action } = pending;
    setBusy(true);
    try {
      if (action === 'disable') {
        await api.patch(`/admin/users/${user.id}`, { disabled: true });
        toast(`Cuenta de ${user.name} desactivada`);
      } else {
        const { result } = await api.delete<{ result: 'deleted' | 'anonymized' }>(`/admin/users/${user.id}`);
        toast(result === 'deleted' ? 'Usuario eliminado' : 'Usuario eliminado. Sus pedidos y licencias se conservan, sin sus datos de cuenta');
      }
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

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
          <p className={a.sub}>{data ? `${data.total} ${data.total === 1 ? 'cuenta' : 'cuentas'}` : ' '}</p>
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
                  <th scope="col">
                    <span className="visually-hidden">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong> {u.role === 'admin' && <Badge tone="info">Admin</Badge>}
                    </td>
                    <td>{u.email}</td>
                    <td>
                      {u.deleted ? (
                        <Badge>Eliminado</Badge>
                      ) : u.disabled ? (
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
                    <td>
                      {/* Sin acciones sobre administradores, la propia cuenta ni cuentas ya eliminadas (la API también lo impide). */}
                      {!u.deleted && u.role !== 'admin' && u.id !== me?.id && (
                        <div className={a.actions} style={{ justifyContent: 'flex-end' }}>
                          {u.disabled ? (
                            <Button size="sm" onClick={() => void enable(u)}>
                              Reactivar
                            </Button>
                          ) : (
                            <Button size="sm" onClick={() => setPending({ user: u, action: 'disable' })}>
                              Desactivar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="trash"
                            aria-label={`Eliminar a ${u.name}`}
                            onClick={() => setPending({ user: u, action: 'delete' })}
                          />
                        </div>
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
      <ConfirmDialog
        open={!!pending}
        title={pending?.action === 'delete' ? 'Eliminar usuario' : 'Desactivar cuenta'}
        confirmLabel={pending?.action === 'delete' ? 'Eliminar' : 'Desactivar'}
        tone="danger"
        loading={busy}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      >
        {pending?.action === 'delete' ? (
          <>
            <p>
              Se eliminará la cuenta de <strong>{pending.user.name}</strong> ({pending.user.email}) y no podrá volver a entrar. No se
              puede deshacer.
            </p>
            <p style={{ marginTop: 'var(--s-2)' }}>
              {pending.user.paidOrders > 0
                ? 'Tiene compras: sus pedidos y licencias se conservan como registro de venta (con el nombre y el correo de la compra), pero la cuenta se queda sin datos personales.'
                : 'Si tiene pedidos sin completar, se conservan sin sus datos de cuenta; si no, se borra todo.'}
            </p>
          </>
        ) : (
          <p>
            <strong>{pending?.user.name}</strong> no podrá entrar en su cuenta hasta que la reactives. Sus compras no cambian.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
