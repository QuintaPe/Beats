import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FILE_TYPE_LABELS, FILE_TYPES, licenseInputSchema, type FileType, type LicenseDTO, type LicenseInput } from '@beats/shared';
import { z } from 'zod';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { Badge, ErrorState, LoadingState } from '../../components/Feedback';
import { Checkbox, Field, FormError, Input, Textarea } from '../../components/Form';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys, useAdminLicenses } from '../../features/admin/api';
import { api, errorMessage } from '../../lib/api';
import { centsToInput, formatLimit, formatMoney, parseMoneyInput } from '../../lib/format';
import { useForm } from '../../lib/useForm';

/** El formulario trabaja con texto (precio con coma, límites vacíos = ilimitado) y se convierte al esquema de la API. */
const limitField = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d+$/.test(v), 'Número entero o vacío')
  .transform((v) => (v === '' ? null : Number(v)));

const formSchema = licenseInputSchema
  .omit({ defaultPriceCents: true, maxStreams: true, maxSales: true, maxMusicVideos: true, slug: true })
  .extend({
    price: z
      .string()
      .refine((v) => parseMoneyInput(v) !== null, 'Precio no válido')
      .transform((v) => parseMoneyInput(v)!),
    maxStreams: limitField,
    maxSales: limitField,
    maxMusicVideos: limitField,
  });

const toInput = (l?: LicenseDTO): z.input<typeof formSchema> => ({
  name: l?.name ?? '',
  description: l?.description ?? '',
  terms: l?.terms ?? '',
  isExclusive: l?.isExclusive ?? false,
  price: l ? centsToInput(l.defaultPriceCents) : '',
  fileTypes: l?.fileTypes ?? ['mp3'],
  maxStreams: l?.maxStreams?.toString() ?? '',
  maxSales: l?.maxSales?.toString() ?? '',
  maxMusicVideos: l?.maxMusicVideos?.toString() ?? '',
  allowsBroadcasting: l?.allowsBroadcasting ?? false,
  sortOrder: l?.sortOrder ?? 0,
  isActive: l?.isActive ?? true,
});

function LicenseForm({ license, onDone }: { license?: LicenseDTO; onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const form = useForm(formSchema, toInput(license), async ({ price, ...rest }) => {
    const body: LicenseInput = { ...rest, defaultPriceCents: price };
    if (license) await api.patch(`/admin/licenses/${license.id}`, body);
    else await api.post('/admin/licenses', body);
    await qc.invalidateQueries({ queryKey: adminKeys.licenses });
    void qc.invalidateQueries({ queryKey: ['licenses'] });
    toast(license ? 'Licencia actualizada' : 'Licencia creada');
    onDone();
  });
  const { values, errors } = form;
  const fileTypes = values.fileTypes ?? [];
  const toggleType = (t: FileType) =>
    form.setValue('fileTypes', fileTypes.includes(t) ? fileTypes.filter((x) => x !== t) : [...fileTypes, t]);

  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <div className={a.panelHead}>
        <h2 className={a.panelTitle}>{license ? `Editar «${license.name}»` : 'Nueva licencia'}</h2>
        <Button type="button" variant="ghost" size="sm" icon="close" onClick={onDone}>
          Cancelar
        </Button>
      </div>
      <FormError>{form.formError}</FormError>
      <div className={a.formGrid}>
        <Field label="Nombre" error={errors.name}>
          <Input value={values.name} onChange={(e) => form.setValue('name', e.target.value)} />
        </Field>
        <Field label="Precio por defecto (€)" error={errors.price}>
          <Input inputMode="decimal" placeholder="29,99" value={values.price} onChange={(e) => form.setValue('price', e.target.value)} />
        </Field>
        <Field label="Orden" error={errors.sortOrder}>
          <Input type="number" min={0} value={values.sortOrder ?? 0} onChange={(e) => form.setValue('sortOrder', Number(e.target.value) || 0)} />
        </Field>
      </div>
      <Field label="Descripción breve" error={errors.description} optional>
        <Input value={values.description ?? ''} onChange={(e) => form.setValue('description', e.target.value)} />
      </Field>
      <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 'var(--s-2)' }}>
        <legend className="label" style={{ marginBottom: 'var(--s-2)' }}>
          Archivos incluidos
        </legend>
        <div className={a.actions}>
          {FILE_TYPES.map((t) => (
            <Checkbox key={t} label={FILE_TYPE_LABELS[t]} checked={fileTypes.includes(t)} onChange={() => toggleType(t)} />
          ))}
        </div>
        {errors.fileTypes && <span style={{ color: 'var(--c-danger)', fontSize: 'var(--fs-sm)' }}>{errors.fileTypes}</span>}
      </fieldset>
      <div className={a.formGrid}>
        <Field label="Máx. reproducciones" hint="Vacío = ilimitadas" error={errors.maxStreams}>
          <Input inputMode="numeric" value={values.maxStreams} onChange={(e) => form.setValue('maxStreams', e.target.value)} />
        </Field>
        <Field label="Máx. ventas/descargas" hint="Vacío = ilimitadas" error={errors.maxSales}>
          <Input inputMode="numeric" value={values.maxSales} onChange={(e) => form.setValue('maxSales', e.target.value)} />
        </Field>
        <Field label="Máx. videoclips" hint="Vacío = ilimitados" error={errors.maxMusicVideos}>
          <Input inputMode="numeric" value={values.maxMusicVideos} onChange={(e) => form.setValue('maxMusicVideos', e.target.value)} />
        </Field>
      </div>
      <div className={a.actions} style={{ gap: 'var(--s-6)' }}>
        <Checkbox label="Permite radio y TV" checked={!!values.allowsBroadcasting} onChange={(e) => form.setValue('allowsBroadcasting', e.target.checked)} />
        <Checkbox
          label="Exclusiva (se vende una sola vez)"
          checked={!!values.isExclusive}
          onChange={(e) => form.setValue('isExclusive', e.target.checked)}
        />
        <Checkbox label="Activa" checked={!!values.isActive} onChange={(e) => form.setValue('isActive', e.target.checked)} />
      </div>
      <Field label="Condiciones completas" error={errors.terms} hint="Se muestran al comprador y se incluyen en el certificado de licencia.">
        <Textarea rows={10} value={values.terms} onChange={(e) => form.setValue('terms', e.target.value)} />
      </Field>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          {license ? 'Guardar cambios' : 'Crear licencia'}
        </Button>
      </div>
    </form>
  );
}

export default function LicensesAdminPage() {
  const { data, isPending, isError, error, refetch } = useAdminLicenses();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<LicenseDTO | 'new' | null>(null);
  const [deleting, setDeleting] = useState<LicenseDTO | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete(`/admin/licenses/${deleting.id}`);
      await qc.invalidateQueries({ queryKey: adminKeys.licenses });
      toast('Licencia eliminada');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Licencias</h1>
          <p className={a.sub}>Plantillas de licencia. Cada beat elige cuáles vende y a qué precio.</p>
        </div>
        {!editing && (
          <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
            Nueva licencia
          </Button>
        )}
      </div>
      {editing && (
        <div style={{ marginBottom: 'var(--s-6)' }}>
          <LicenseForm key={editing === 'new' ? 'new' : editing.id} license={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </div>
      )}
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <div className={a.tableWrap}>
          <table className={a.table}>
            <thead>
              <tr>
                <th scope="col">Licencia</th>
                <th scope="col">Precio</th>
                <th scope="col">Archivos</th>
                <th scope="col">Límites</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong>{l.name}</strong> {l.isExclusive && <Badge tone="accent">Exclusiva</Badge>}
                  </td>
                  <td className="mono">{formatMoney(l.defaultPriceCents)}</td>
                  <td>{l.fileTypes.map((t) => t.toUpperCase()).join(' · ')}</td>
                  <td className={a.muted}>{formatLimit(l.maxStreams, 'reproducciones')}</td>
                  <td>{l.isActive ? <Badge tone="success">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                  <td>
                    <div className={a.actions} style={{ justifyContent: 'flex-end' }}>
                      <Button size="sm" icon="edit" onClick={() => setEditing(l)}>
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" icon="trash" aria-label={`Eliminar ${l.name}`} onClick={() => setDeleting(l)} />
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
        title="Eliminar licencia"
        confirmLabel="Eliminar"
        tone="danger"
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      >
        Solo se puede eliminar «{deleting?.name}» si ningún beat la usa ni se ha vendido. Si está en uso, desactívala.
      </ConfirmDialog>
    </>
  );
}
