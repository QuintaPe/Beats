import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { ErrorState, LoadingState } from '../../components/Feedback';
import { Input } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminGenres, useAdminTags } from '../../features/admin/api';
import { api, errorMessage } from '../../lib/api';

interface Item {
  id: string;
  name: string;
  slug: string;
  beatCount: number;
}

/** Lista editable (crear, renombrar, eliminar) común a géneros y etiquetas. */
function TaxonomyList({
  title,
  endpoint,
  queryKey,
  query,
}: {
  title: string;
  endpoint: 'genres' | 'tags';
  queryKey: readonly unknown[];
  query: { data?: Item[]; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey });
    void qc.invalidateQueries({ queryKey: ['catalog'] });
  };

  const wrap = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      refresh();
      toast(ok);
      return true;
    } catch (err) {
      toast(errorMessage(err), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await wrap(() => api.post(`/admin/${endpoint}`, { name: name.trim() }), 'Creado')) setName('');
  };

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing?.name.trim()) return;
    if (await wrap(() => api.patch(`/admin/${endpoint}/${editing.id}`, { name: editing.name.trim() }), 'Guardado')) setEditing(null);
  };

  return (
    <section className={a.panel} aria-label={title}>
      <h2 className={a.panelTitle}>{title}</h2>
      <form onSubmit={create} style={{ display: 'flex', gap: 'var(--s-2)' }}>
        <Input placeholder="Nombre" aria-label={`Nuevo: ${title}`} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" icon="plus" disabled={!name.trim() || busy}>
          Añadir
        </Button>
      </form>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.length === 0 ? (
        <p className={a.muted}>{endpoint === 'tags' ? 'Todavía no hay ninguna.' : 'Todavía no hay ninguno.'}</p>
      ) : (
        <div className={a.tableWrap}>
          <table className={a.table}>
            <tbody>
              {query.data!.map((it) => (
                <tr key={it.id}>
                  <td>
                    {editing?.id === it.id ? (
                      <form onSubmit={rename} style={{ display: 'flex', gap: 'var(--s-2)' }}>
                        <Input
                          autoFocus
                          aria-label="Nuevo nombre"
                          value={editing.name}
                          onChange={(e) => setEditing({ id: it.id, name: e.target.value })}
                        />
                        <Button type="submit" size="sm" variant="primary" loading={busy}>
                          Guardar
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                          Cancelar
                        </Button>
                      </form>
                    ) : (
                      <>
                        {it.name} <span className={a.muted}>/{it.slug}</span>
                      </>
                    )}
                  </td>
                  <td className="mono" style={{ width: 90 }}>
                    {it.beatCount} {it.beatCount === 1 ? 'beat' : 'beats'}
                  </td>
                  <td style={{ width: 1 }}>
                    <div className={a.actions} style={{ flexWrap: 'nowrap' }}>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="edit"
                        aria-label={`Renombrar ${it.name}`}
                        onClick={() => setEditing({ id: it.id, name: it.name })}
                      />
                      <Button size="sm" variant="ghost" icon="trash" aria-label={`Eliminar ${it.name}`} onClick={() => setDeleting(it)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        title={`Eliminar «${deleting?.name ?? ''}»`}
        confirmLabel="Eliminar"
        tone="danger"
        loading={busy}
        onConfirm={() => void wrap(() => api.delete(`/admin/${endpoint}/${deleting!.id}`), 'Eliminado').then(() => setDeleting(null))}
        onCancel={() => setDeleting(null)}
      >
        {!deleting?.beatCount
          ? 'No está asignado a ningún beat.'
          : endpoint === 'genres'
            ? `${deleting.beatCount} ${deleting.beatCount === 1 ? 'beat quedará' : 'beats quedarán'} sin género (no se borran).`
            : `Se quitará de ${deleting.beatCount} ${deleting.beatCount === 1 ? 'beat' : 'beats'}.`}
      </ConfirmDialog>
    </section>
  );
}

export default function TaxonomyPage() {
  const genres = useAdminGenres();
  const tags = useAdminTags();
  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Géneros y etiquetas</h1>
          <p className={a.sub}>Sirven para filtrar el catálogo. El nombre de la URL (slug) se genera automáticamente.</p>
        </div>
      </div>
      <div className={a.grid2} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <TaxonomyList title="Géneros" endpoint="genres" queryKey={adminKeys.genres} query={genres} />
        <TaxonomyList title="Etiquetas" endpoint="tags" queryKey={adminKeys.tags} query={tags} />
      </div>
    </>
  );
}
