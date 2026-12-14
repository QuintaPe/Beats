import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  isServicePriceValid,
  serviceInputSchema,
  siteSettingsSchema,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_LABELS,
  SERVICE_PRICE_LABEL_REQUIRED,
  type ServiceCategory,
  type ServiceDTO,
  type ServiceInput,
  type SiteSettings,
} from '@beats/shared';
import { z } from 'zod';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { Badge, ErrorState, LoadingState } from '../../components/Feedback';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../../components/Form';
import { RichText } from '../../components/RichText';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { RICH_TEXT_HINT } from '../../features/admin/richTextHint';
import { settingsSubset } from '../../features/admin/settingsSubset';
import { adminKeys, useAdminServices, useAdminSettings } from '../../features/admin/api';
import { api, errorMessage } from '../../lib/api';
import { centsToInput, formatServicePrice, parseMoneyInput } from '../../lib/format';
import { useForm } from '../../lib/useForm';

/** El precio se escribe como texto («50» o «49,99»); vacío = sin precio, y entonces se muestra el texto del precio. */
const formSchema = serviceInputSchema
  .omit({ priceCents: true, slug: true })
  .extend({
    price: z
      .string()
      .refine((v) => v.trim() === '' || parseMoneyInput(v) !== null, 'Precio no válido')
      .transform((v) => (v.trim() === '' ? null : parseMoneyInput(v)!)),
  })
  .superRefine((v, ctx) => {
    if (!isServicePriceValid({ priceCents: v.price, priceLabel: v.priceLabel })) {
      ctx.addIssue({ code: 'custom', path: ['priceLabel'], message: SERVICE_PRICE_LABEL_REQUIRED });
    }
  });

const toInput = (s: ServiceDTO | undefined, category: ServiceCategory): z.input<typeof formSchema> => ({
  category: s?.category ?? category,
  title: s?.title ?? '',
  subtitle: s?.subtitle ?? '',
  price: s?.priceCents != null ? centsToInput(s.priceCents) : '',
  priceLabel: s?.priceLabel ?? '',
  summary: s?.summary ?? '',
  body: s?.body ?? '',
  note: s?.note ?? '',
  idealFor: s?.idealFor ?? '',
  isFeatured: s?.isFeatured ?? false,
  isActive: s?.isActive ?? true,
});

function ServiceForm({ service, category, onDone }: { service?: ServiceDTO; category: ServiceCategory; onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const form = useForm(formSchema, toInput(service, category), async ({ price, ...rest }) => {
    const body: ServiceInput = { ...rest, priceCents: price };
    if (service) await api.patch(`/admin/services/${service.id}`, body);
    else await api.post('/admin/services', body);
    await qc.invalidateQueries({ queryKey: adminKeys.services });
    void qc.invalidateQueries({ queryKey: ['services'] });
    toast(service ? 'Servicio actualizado' : 'Servicio creado');
    onDone();
  });
  const { values, errors } = form;
  const text = (key: 'title' | 'subtitle' | 'priceLabel' | 'summary' | 'body' | 'note' | 'idealFor' | 'price') => ({
    value: values[key] ?? '',
    onChange: (e: { target: { value: string } }) => form.setValue(key, e.target.value),
  });

  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <div className={a.panelHead}>
        <h2 className={a.panelTitle}>{service ? `Editar «${service.title}»` : 'Nuevo servicio'}</h2>
        <Button type="button" variant="ghost" size="sm" icon="close" onClick={onDone}>
          Cancelar
        </Button>
      </div>
      <FormError>{form.formError}</FormError>
      <div className={a.formGrid}>
        <Field label="Categoría" error={errors.category}>
          <Select value={values.category} onChange={(e) => form.setValue('category', e.target.value as ServiceCategory)}>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {SERVICE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Título" error={errors.title}>
          <Input {...text('title')} />
        </Field>
        <Field label="Subtítulo" error={errors.subtitle} hint="Por ejemplo, «2 canciones completas»." optional>
          <Input {...text('subtitle')} />
        </Field>
      </div>
      <div className={a.formGrid}>
        <Field label="Precio (€)" error={errors.price} hint="Vacío si no tiene precio fijo." optional>
          <Input inputMode="decimal" placeholder="50" {...text('price')} />
        </Field>
        <Field label="Texto del precio" error={errors.priceLabel} hint="«por canción», o sin precio: «Consultar», «Presupuesto personalizado»…">
          <Input {...text('priceLabel')} />
        </Field>
      </div>
      <Field label="Resumen" error={errors.summary} hint="Una o dos frases que se ven siempre, antes del contenido completo." optional>
        <Textarea rows={3} {...text('summary')} />
      </Field>
      <div className={a.grid2}>
        <Field label="Contenido" error={errors.body} hint={RICH_TEXT_HINT} optional>
          <Textarea rows={16} {...text('body')} />
        </Field>
        <div>
          <span className="label">Vista previa</span>
          <div className={a.panel} style={{ marginTop: 'var(--s-2)', maxHeight: 420, overflow: 'auto' }}>
            {values.body?.trim() ? <RichText text={values.body} /> : <p className={a.muted}>El contenido aparecerá aquí.</p>}
          </div>
        </div>
      </div>
      <div className={a.grid2}>
        <Field label="Ideal para" error={errors.idealFor} optional>
          <Textarea rows={3} {...text('idealFor')} />
        </Field>
        <Field label="Nota importante" error={errors.note} hint="Condiciones o aclaraciones que se destacan al final." optional>
          <Textarea rows={3} {...text('note')} />
        </Field>
      </div>
      <div className={a.actions} style={{ gap: 'var(--s-6)' }}>
        <Checkbox label="Destacado" checked={!!values.isFeatured} onChange={(e) => form.setValue('isFeatured', e.target.checked)} />
        <Checkbox label="Activo (visible en la web)" checked={!!values.isActive} onChange={(e) => form.setValue('isActive', e.target.checked)} />
      </div>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          {service ? 'Guardar cambios' : 'Crear servicio'}
        </Button>
      </div>
    </form>
  );
}

/** Textos de las páginas de servicios (se guardan en los ajustes del sitio, solo estos campos). */
const textsSchema = siteSettingsSchema.pick({
  servicesOnlineIntro: true,
  servicesOnlineInfo: true,
  servicesStudioIntro: true,
  servicesStudioInfo: true,
  contactCtaTitle: true,
  contactCtaBody: true,
});

function ServicesTextsForm({ initial, onDone }: { initial: SiteSettings; onDone: () => void }) {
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
        <h2 className={a.panelTitle}>Textos de las páginas de servicios</h2>
        <Button type="button" variant="ghost" size="sm" icon="close" onClick={onDone}>
          Cancelar
        </Button>
      </div>
      <FormError>{form.formError}</FormError>
      <p className={a.sub}>{RICH_TEXT_HINT}</p>
      <div className={a.grid2}>
        <Field label="Servicios online · introducción" error={errors.servicesOnlineIntro} optional>
          <Textarea rows={4} {...text('servicesOnlineIntro')} />
        </Field>
        <Field label="Servicios presenciales · introducción" error={errors.servicesStudioIntro} optional>
          <Textarea rows={4} {...text('servicesStudioIntro')} />
        </Field>
        <Field label="Servicios online · información importante" error={errors.servicesOnlineInfo} optional>
          <Textarea rows={6} {...text('servicesOnlineInfo')} />
        </Field>
        <Field label="Servicios presenciales · información importante" error={errors.servicesStudioInfo} optional>
          <Textarea rows={6} {...text('servicesStudioInfo')} />
        </Field>
      </div>
      <div className={a.grid2}>
        <Field label="Cierre · título" error={errors.contactCtaTitle} hint="Por ejemplo, «¿Tienes un proyecto en mente?»." optional>
          <Input {...text('contactCtaTitle')} />
        </Field>
        <Field label="Cierre · texto" error={errors.contactCtaBody} optional>
          <Textarea rows={4} {...text('contactCtaBody')} />
        </Field>
      </div>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          Guardar textos
        </Button>
      </div>
    </form>
  );
}

function CategoryTable({
  category,
  items,
  onEdit,
  onDelete,
}: {
  category: ServiceCategory;
  items: ServiceDTO[];
  onEdit: (s: ServiceDTO) => void;
  onDelete: (s: ServiceDTO) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [moving, setMoving] = useState<string | null>(null);

  const move = async (index: number, delta: -1 | 1) => {
    const ids = items.map((s) => s.id);
    const target = index + delta;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setMoving(items[index]!.id);
    try {
      const res = await api.put<{ items: ServiceDTO[] }>('/admin/services/order', { ids });
      qc.setQueryData(adminKeys.services, res.items);
      void qc.invalidateQueries({ queryKey: ['services'] });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setMoving(null);
    }
  };

  return (
    <section style={{ marginBottom: 'var(--s-8)' }} aria-labelledby={`cat-${category}`}>
      <h2 id={`cat-${category}`} className={a.panelTitle} style={{ marginBottom: 'var(--s-3)' }}>
        {SERVICE_CATEGORY_LABELS[category]}
      </h2>
      {items.length === 0 ? (
        <p className={a.muted}>No hay servicios en esta categoría.</p>
      ) : (
        <div className={a.tableWrap}>
          <table className={`${a.table} ${a.fixed}`}>
            {/* Mismos anchos en las dos tablas (online y presenciales) para que las columnas queden alineadas. */}
            <colgroup>
              <col style={{ width: 104 }} />
              <col />
              <col style={{ width: '30%' }} />
              <col style={{ width: 120 }} />
              <col style={{ width: 150 }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Orden</th>
                <th scope="col">Servicio</th>
                <th scope="col">Precio</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((s, i) => (
                <tr key={s.id}>
                  <td>
                    <div className={a.actions} style={{ gap: 'var(--s-1)', flexWrap: 'nowrap' }}>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Subir ${s.title}`}
                        disabled={i === 0 || !!moving}
                        onClick={() => void move(i, -1)}
                      >
                        ↑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Bajar ${s.title}`}
                        disabled={i === items.length - 1 || !!moving}
                        onClick={() => void move(i, 1)}
                      >
                        ↓
                      </Button>
                    </div>
                  </td>
                  <td>
                    <strong>{s.title}</strong>
                    {s.subtitle && <span className={a.muted}> · {s.subtitle}</span>} {s.isFeatured && <Badge tone="accent">Destacado</Badge>}
                  </td>
                  <td>{formatServicePrice(s)}</td>
                  <td>{s.isActive ? <Badge tone="success">Activo</Badge> : <Badge>Oculto</Badge>}</td>
                  <td>
                    <div className={a.actions} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                      <Button size="sm" icon="edit" onClick={() => onEdit(s)}>
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" icon="trash" aria-label={`Eliminar ${s.title}`} onClick={() => onDelete(s)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function ServicesAdminPage() {
  const services = useAdminServices();
  const settings = useAdminSettings();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<ServiceDTO | 'new' | null>(null);
  const [editingTexts, setEditingTexts] = useState(false);
  const [deleting, setDeleting] = useState<ServiceDTO | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete(`/admin/services/${deleting.id}`);
      await qc.invalidateQueries({ queryKey: adminKeys.services });
      void qc.invalidateQueries({ queryKey: ['services'] });
      toast('Servicio eliminado');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const closeForms = () => {
    setEditing(null);
    setEditingTexts(false);
  };

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Servicios</h1>
          <p className={a.sub}>
            Servicios online y presenciales. Se muestran con su precio y se consultan por el formulario de contacto, sin pago en la web.
          </p>
        </div>
        {!editing && !editingTexts && (
          <div className={a.actions}>
            <Button icon="edit" onClick={() => setEditingTexts(true)} disabled={!settings.data}>
              Textos de las páginas
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
              Nuevo servicio
            </Button>
          </div>
        )}
      </div>
      {editingTexts && settings.data && (
        <div style={{ marginBottom: 'var(--s-6)' }}>
          <ServicesTextsForm initial={settings.data.settings} onDone={closeForms} />
        </div>
      )}
      {editing && (
        <div style={{ marginBottom: 'var(--s-6)' }}>
          <ServiceForm
            key={editing === 'new' ? 'new' : editing.id}
            service={editing === 'new' ? undefined : editing}
            category="online"
            onDone={closeForms}
          />
        </div>
      )}
      {services.isPending ? (
        <LoadingState />
      ) : services.isError ? (
        <ErrorState error={services.error} onRetry={() => void services.refetch()} />
      ) : (
        SERVICE_CATEGORIES.map((c) => (
          <CategoryTable
            key={c}
            category={c}
            items={services.data.filter((s) => s.category === c)}
            onEdit={(s) => {
              setEditingTexts(false);
              setEditing(s);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onDelete={setDeleting}
          />
        ))
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Eliminar servicio"
        confirmLabel="Eliminar"
        tone="danger"
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      >
        Se eliminará «{deleting?.title}». Los mensajes recibidos sobre este servicio conservan su nombre. Si solo quieres ocultarlo de la web, edítalo
        y desmarca «Activo».
      </ConfirmDialog>
    </>
  );
}
