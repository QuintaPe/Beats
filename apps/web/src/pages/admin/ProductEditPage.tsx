import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import {
  PRODUCT_TYPE_LABELS,
  PRODUCT_TYPES,
  productInputSchema,
  UPLOAD_RULES,
  type AdminProduct,
  type ProductInput,
  type ProductType,
} from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { Alert, ErrorAlert, ErrorState, LoadingState } from '../../components/Feedback';
import { ConfirmDialog } from '../../components/Dialog';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminProduct } from '../../features/admin/api';
import { FileSlot } from '../../features/admin/FileSlot';
import { RICH_TEXT_HINT } from '../../features/admin/richTextHint';
import { BeatStatusBadge } from '../../features/admin/StatusBadge';
import { api } from '../../lib/api';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/format';
import { useForm } from '../../lib/useForm';

type Saved = { product: AdminProduct; publishProblems: string[] };

/** El precio se escribe como texto («19,99»); 0 o vacío solo se admite en borrador (la API lo comprueba al publicar). */
const formSchema = productInputSchema.omit({ priceCents: true }).extend({
  price: z
    .string()
    .refine((v) => v.trim() === '' || parseMoneyInput(v) !== null, 'Precio no válido')
    .transform((v) => (v.trim() === '' ? 0 : parseMoneyInput(v)!)),
});

const toInput = (p?: AdminProduct): z.input<typeof formSchema> => ({
  type: p?.type ?? 'drumkit',
  title: p?.title ?? '',
  slug: p?.slug,
  summary: p?.summary ?? '',
  description: p?.description ?? '',
  contents: p?.contents ?? '',
  deliveryFormat: p?.deliveryFormat ?? '',
  requirements: p?.requirements ?? '',
  terms: p?.terms ?? '',
  price: p && p.priceCents > 0 ? centsToInput(p.priceCents) : '',
  isFeatured: p?.isFeatured ?? false,
});

/** Tras cualquier cambio: se guarda el producto devuelto y se refrescan listados, resumen y la tienda pública. */
function useProductUpdater() {
  const qc = useQueryClient();
  return (saved: Saved) => {
    qc.setQueryData<Saved>(adminKeys.product(saved.product.id), saved);
    void qc.invalidateQueries({ queryKey: ['admin', 'products'] });
    void qc.invalidateQueries({ queryKey: adminKeys.stats });
    void qc.invalidateQueries({ queryKey: ['products'] });
  };
}

function ProductForm({ product, onSaved }: { product?: AdminProduct; onSaved: (saved: Saved) => void }) {
  const form = useForm(formSchema, toInput(product), async ({ price, ...rest }) => {
    const body: ProductInput = { ...rest, priceCents: price };
    onSaved(product ? await api.patch<Saved>(`/admin/products/${product.id}`, body) : await api.post<Saved>('/admin/products', body));
  });
  const { values, errors } = form;
  const text = (key: 'title' | 'slug' | 'summary' | 'description' | 'contents' | 'deliveryFormat' | 'requirements' | 'terms' | 'price') => ({
    value: values[key] ?? '',
    onChange: (e: { target: { value: string } }) => form.setValue(key, e.target.value),
  });

  return (
    <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
      <FormError>{form.formError}</FormError>
      <div className={a.formGrid}>
        <Field label="Tipo" error={errors.type}>
          <Select value={values.type} onChange={(e) => form.setValue('type', e.target.value as ProductType)}>
            {PRODUCT_TYPES.map((t) => (
              <option key={t} value={t}>
                {PRODUCT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Precio (€)" error={errors.price} hint="Necesario para publicar.">
          <Input inputMode="decimal" {...text('price')} />
        </Field>
      </div>
      <Field label="Título" error={errors.title}>
        <Input maxLength={100} {...text('title')} />
      </Field>
      {product && (
        <Field label="Slug (URL)" error={errors.slug} hint={`/productos/${values.slug || product.slug}`}>
          <Input {...text('slug')} />
        </Field>
      )}
      <Field label="Resumen" error={errors.summary} hint="Una frase que se ve en la tarjeta del producto." optional>
        <Input maxLength={300} {...text('summary')} />
      </Field>
      <Field label="Descripción" error={errors.description} hint={RICH_TEXT_HINT} optional>
        <Textarea rows={6} {...text('description')} />
      </Field>
      <Field label="Qué incluye" error={errors.contents} hint="Por ejemplo, una lista con «- 120 one-shots»." optional>
        <Textarea rows={6} {...text('contents')} />
      </Field>
      <div className={a.grid2}>
        <Field label="Formato de entrega" error={errors.deliveryFormat} hint="Por ejemplo, «ZIP · WAV 24 bits»." optional>
          <Input maxLength={160} {...text('deliveryFormat')} />
        </Field>
        <Field label="Requisitos" error={errors.requirements} hint="DAW, versión, plugins…" optional>
          <Textarea rows={3} {...text('requirements')} />
        </Field>
      </div>
      <Field
        label="Condiciones de uso"
        error={errors.terms}
        hint="Se muestran en la ficha, se envían en el correo de entrega y quedan guardadas con cada compra."
        optional
      >
        <Textarea rows={8} {...text('terms')} />
      </Field>
      <Checkbox label="Destacado" checked={!!values.isFeatured} onChange={(e) => form.setValue('isFeatured', e.target.checked)} />
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          {product ? 'Guardar cambios' : 'Crear producto'}
        </Button>
      </div>
    </form>
  );
}

function MediaPanel({ product }: { product: AdminProduct }) {
  const apply = useProductUpdater();
  const put = async (slot: 'cover' | 'demo' | 'file', assetId: string) =>
    apply(await api.put<Saved>(`/admin/products/${product.id}/assets/${slot}`, { assetId }));
  const remove = async (slot: 'cover' | 'demo' | 'file') => apply(await api.delete<Saved>(`/admin/products/${product.id}/assets/${slot}`));
  const published = product.status === 'published';
  return (
    <section className={a.panel} aria-labelledby="media-title">
      <div>
        <h2 id="media-title" className={a.panelTitle}>
          Portada y archivos
        </h2>
        <p className={a.sub}>
          El archivo del producto se guarda en el almacenamiento privado y solo se entrega a quien lo compra. Si lo sustituyes, los compradores
          descargan la versión nueva.
        </p>
      </div>
      <FileSlot
        label="Portada"
        kind="cover"
        accept={UPLOAD_RULES.cover.mimeTypes.join(',')}
        current={null}
        imageUrl={product.coverUrl}
        onUploaded={(id) => put('cover', id)}
      />
      <FileSlot
        label={`${UPLOAD_RULES.preview.label} · opcional`}
        kind="preview"
        accept=".mp3,audio/mpeg"
        current={product.demo}
        onUploaded={(id) => put('demo', id)}
        onRemove={() => remove('demo')}
      />
      <FileSlot
        label={UPLOAD_RULES.document.label}
        kind="document"
        accept=".zip,application/zip"
        current={product.file}
        onUploaded={(id) => put('file', id)}
        onRemove={published ? undefined : () => remove('file')}
      />
    </section>
  );
}

type Action = 'publish' | 'unpublish' | 'archive' | 'delete';

const ACTIONS: Record<Action, { title: string; body: string; confirm: string; tone: 'primary' | 'danger' }> = {
  publish: { title: 'Publicar producto', body: 'Aparecerá en la página de productos y podrá comprarse.', confirm: 'Publicar', tone: 'primary' },
  unpublish: {
    title: 'Retirar de la venta',
    body: 'Volverá a borrador. Quien ya lo compró lo sigue pudiendo descargar.',
    confirm: 'Pasar a borrador',
    tone: 'primary',
  },
  archive: {
    title: 'Archivar producto',
    body: 'Deja de mostrarse y de venderse. Los compradores conservan sus descargas.',
    confirm: 'Archivar',
    tone: 'danger',
  },
  delete: {
    title: 'Eliminar producto',
    body: 'Se borrará definitivamente junto con sus archivos. Solo es posible si nunca se ha vendido.',
    confirm: 'Eliminar',
    tone: 'danger',
  },
};

function StatusPanel({ product, problems }: { product: AdminProduct; problems: string[] }) {
  const apply = useProductUpdater();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [pending, setPending] = useState<Action | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async () => {
    if (!pending) return;
    setRunning(true);
    setError(null);
    try {
      if (pending === 'delete') {
        await api.delete(`/admin/products/${product.id}`);
        qc.removeQueries({ queryKey: adminKeys.product(product.id) });
        void qc.invalidateQueries({ queryKey: ['admin'] });
        void qc.invalidateQueries({ queryKey: ['products'] });
        toast('Producto eliminado');
        navigate('/admin/productos', { replace: true });
        return;
      }
      apply(await api.post<Saved>(`/admin/products/${product.id}/${pending}`));
      toast(pending === 'publish' ? 'Producto publicado' : pending === 'archive' ? 'Producto archivado' : 'Producto pasado a borrador');
    } catch (err) {
      setError(err);
    } finally {
      setPending(null);
      setRunning(false);
    }
  };

  return (
    <section className={a.panel} aria-labelledby="status-title">
      <div className={a.panelHead}>
        <h2 id="status-title" className={a.panelTitle}>
          Publicación
        </h2>
        <BeatStatusBadge status={product.status} />
      </div>
      {product.status !== 'published' && problems.length > 0 && (
        <Alert tone="info">
          <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
            <strong>Para publicar falta:</strong>
            <ul style={{ paddingLeft: 'var(--s-5)' }}>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </Alert>
      )}
      <ErrorAlert error={error} />
      <dl className={a.figures}>
        <div>
          <dt>Precio</dt>
          <dd className="tnum">{product.priceCents > 0 ? formatMoney(product.priceCents) : '—'}</dd>
        </div>
        <div>
          <dt>Ventas</dt>
          <dd className="tnum">{product.salesCount}</dd>
        </div>
      </dl>
      <div className={a.actions}>
        {product.status !== 'published' && (
          <Button variant="primary" onClick={() => setPending('publish')} disabled={problems.length > 0}>
            Publicar
          </Button>
        )}
        {product.status === 'published' && (
          <>
            <ButtonLink to={`/productos/${product.slug}`} variant="secondary" icon="external" target="_blank">
              Ver en la web
            </ButtonLink>
            <Button onClick={() => setPending('unpublish')}>Pasar a borrador</Button>
          </>
        )}
        {product.status !== 'archived' && (
          <Button variant="ghost" onClick={() => setPending('archive')}>
            Archivar
          </Button>
        )}
      </div>
      {product.salesCount === 0 && (
        <div className={a.danger}>
          <span className={a.muted}>Solo mientras no se haya vendido.</span>
          <Button variant="danger" size="sm" icon="trash" onClick={() => setPending('delete')}>
            Eliminar
          </Button>
        </div>
      )}
      {pending && (
        <ConfirmDialog
          open
          title={ACTIONS[pending].title}
          confirmLabel={ACTIONS[pending].confirm}
          tone={ACTIONS[pending].tone}
          loading={running}
          onConfirm={() => void run()}
          onCancel={() => setPending(null)}
        >
          «{product.title}». {ACTIONS[pending].body}
        </ConfirmDialog>
      )}
    </section>
  );
}

/** /admin/productos/nuevo y /admin/productos/:id (Fase 9). */
export default function ProductEditPage() {
  const { id = '' } = useParams();
  const isNew = id === 'nuevo';
  const { data, isPending, isError, error, refetch } = useAdminProduct(isNew ? '' : id);
  const apply = useProductUpdater();
  const toast = useToast();
  const navigate = useNavigate();

  const back = (
    <Link to="/admin/productos" className={a.muted}>
      ← Productos
    </Link>
  );

  if (isNew) {
    return (
      <>
        <div className={a.head}>
          <div>
            {back}
            <h1 className={a.title}>Nuevo producto</h1>
            <p className={a.sub}>Después de crearlo podrás subir la portada, la demo y el archivo, y publicarlo.</p>
          </div>
        </div>
        <section className={a.panel} style={{ maxWidth: 860 }}>
          <ProductForm
            onSaved={(saved) => {
              apply(saved);
              toast('Producto creado');
              navigate(`/admin/productos/${saved.product.id}`, { replace: true });
            }}
          />
        </section>
      </>
    );
  }

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const { product, publishProblems } = data;

  return (
    <>
      <div className={a.head}>
        <div>
          {back}
          <h1 className={a.title}>{product.title}</h1>
          <div style={{ display: 'flex', gap: 'var(--s-2)', marginTop: 'var(--s-2)' }}>
            <BeatStatusBadge status={product.status} />
            <span className="label">{PRODUCT_TYPE_LABELS[product.type]}</span>
          </div>
        </div>
      </div>
      <div className={a.grid2}>
        <section className={a.panel} aria-labelledby="info-title">
          <h2 id="info-title" className={a.panelTitle}>
            Información
          </h2>
          <ProductForm
            key={product.updatedAt}
            product={product}
            onSaved={(saved) => {
              apply(saved);
              toast('Cambios guardados');
            }}
          />
        </section>
        <div className={a.aside}>
          <StatusPanel product={product} problems={publishProblems} />
          <MediaPanel product={product} />
        </div>
      </div>
    </>
  );
}
