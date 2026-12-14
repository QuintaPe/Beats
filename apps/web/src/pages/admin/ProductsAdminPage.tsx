import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { BEAT_STATUSES, PRODUCT_TYPE_LABELS, siteSettingsSchema, type BeatStatus, type SiteSettings } from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/Feedback';
import { Field, FormError, Input, Select, Textarea } from '../../components/Form';
import { Pagination } from '../../components/Pagination';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { RICH_TEXT_HINT } from '../../features/admin/richTextHint';
import { settingsSubset } from '../../features/admin/settingsSubset';
import { adminKeys, useAdminProducts, useAdminSettings } from '../../features/admin/api';
import { BEAT_STATUS_LABEL, BeatStatusBadge } from '../../features/admin/StatusBadge';
import { useListParams } from '../../features/admin/useListParams';
import { api } from '../../lib/api';
import { formatDate, formatMoney } from '../../lib/format';
import { useForm } from '../../lib/useForm';

/** Textos de la página /productos (se guardan en los ajustes del sitio, solo estos campos). */
const textsSchema = siteSettingsSchema.pick({
  productsIntro: true,
  productsDrumkitsText: true,
  productsTemplatesText: true,
  productsInfo: true,
});

function ProductsTextsForm({ initial, onDone }: { initial: SiteSettings; onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const form = useForm(textsSchema, settingsSubset(textsSchema, initial), async (data) => {
    const res = await api.put<{ settings: SiteSettings }>('/admin/settings', data);
    qc.setQueryData(['site-settings'], res.settings);
    void qc.invalidateQueries({ queryKey: adminKeys.settings });
    toast('Textos guardados');
    onDone();
  });
  const { values, errors } = form;
  const text = (key: keyof z.input<typeof textsSchema>) => ({
    value: values[key] ?? '',
    onChange: (e: { target: { value: string } }) => form.setValue(key, e.target.value),
  });
  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <div className={a.panelHead}>
        <h2 className={a.panelTitle}>Textos de la página de productos</h2>
        <Button type="button" variant="ghost" size="sm" icon="close" onClick={onDone}>
          Cancelar
        </Button>
      </div>
      <FormError>{form.formError}</FormError>
      <p className={a.sub}>{RICH_TEXT_HINT}</p>
      <Field label="Introducción" error={errors.productsIntro} optional>
        <Textarea rows={4} {...text('productsIntro')} />
      </Field>
      <div className={a.grid2}>
        <Field label="Drumkits · texto" error={errors.productsDrumkitsText} optional>
          <Textarea rows={5} {...text('productsDrumkitsText')} />
        </Field>
        <Field label="Plantillas vocales · texto" error={errors.productsTemplatesText} optional>
          <Textarea rows={5} {...text('productsTemplatesText')} />
        </Field>
      </div>
      <Field label="Información importante" error={errors.productsInfo} optional>
        <Textarea rows={6} {...text('productsInfo')} />
      </Field>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          Guardar textos
        </Button>
      </div>
    </form>
  );
}

/** /admin/productos (Fase 9): listado de productos digitales y textos de la página pública. */
export default function ProductsAdminPage() {
  const { page, filters, set } = useListParams(['q', 'status'] as const);
  const [search, setSearch] = useState(filters.q ?? '');
  const [editingTexts, setEditingTexts] = useState(false);
  const settings = useAdminSettings();
  const { data, isPending, isError, error, refetch } = useAdminProducts({ page, q: filters.q, status: filters.status });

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
          <h1 className={a.title}>Productos</h1>
          <p className={a.sub}>Drumkits, plantillas vocales y otros productos digitales que se pagan y se descargan en la web.</p>
        </div>
        <div className={a.actions}>
          <Button icon="edit" onClick={() => setEditingTexts(true)} disabled={!settings.data}>
            Textos de la página
          </Button>
          <ButtonLink to="/admin/productos/nuevo" variant="primary" icon="plus">
            Nuevo producto
          </ButtonLink>
        </div>
      </div>

      {editingTexts && settings.data && (
        <div style={{ marginBottom: 'var(--s-6)' }}>
          <ProductsTextsForm initial={settings.data.settings} onDone={() => setEditingTexts(false)} />
        </div>
      )}

      <div className={a.toolbar}>
        <Input type="search" placeholder="Buscar por título…" aria-label="Buscar productos" value={search} onChange={(e) => setSearch(e.target.value)} />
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
          icon="grid"
          title={filters.q || filters.status ? 'Ningún producto coincide' : 'Aún no hay productos'}
          action={
            <ButtonLink to="/admin/productos/nuevo" variant="primary" icon="plus">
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
                  <th scope="col">Producto</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Precio</th>
                  <th scope="col">Ventas</th>
                  <th scope="col">Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)' }}>
                        {p.coverUrl ? <img src={p.coverUrl} alt="" className={a.thumb} width={40} height={40} loading="lazy" decoding="async" /> : <span className={a.thumb} />}
                        <Link to={`/admin/productos/${p.id}`} className={a.rowLink}>
                          {p.title}
                        </Link>
                        {p.isFeatured && <span className="label">★</span>}
                      </div>
                    </td>
                    <td>{PRODUCT_TYPE_LABELS[p.type]}</td>
                    <td>
                      <BeatStatusBadge status={p.status} />
                    </td>
                    <td className="mono">{p.priceCents > 0 ? formatMoney(p.priceCents) : '—'}</td>
                    <td className="mono">{p.salesCount}</td>
                    <td className={a.muted}>{formatDate(p.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(pg) => set({ page: pg })} />
        </>
      )}
    </>
  );
}
