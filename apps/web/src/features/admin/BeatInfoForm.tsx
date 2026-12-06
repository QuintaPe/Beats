import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { beatCreateSchema, BPM_MAX, BPM_MIN, KEY_MODES, KEY_ROOTS, type AdminBeat, type BeatCreateInput, type TagDTO } from '@beats/shared';
import { Button } from '../../components/Button';
import { Checkbox, Field, FormError, Input, Select, Textarea } from '../../components/Form';
import { api, errorMessage } from '../../lib/api';
import { formatKeyLabel } from '../../lib/format';
import { useForm } from '../../lib/useForm';
import a from './admin.module.css';
import { adminKeys, useAdminGenres, useAdminTags } from './api';
import s from './BeatInfoForm.module.css';

type Values = { [K in keyof BeatCreateInput]: BeatCreateInput[K] };

const KEY_OPTIONS = KEY_ROOTS.flatMap((root) => KEY_MODES.map((mode) => ({ value: `${root}:${mode}`, label: formatKeyLabel(root, mode)! })));

export function beatToValues(b?: AdminBeat): Values {
  return {
    title: b?.title ?? '',
    slug: b?.slug,
    description: b?.description ?? null,
    genreId: b?.genreId ?? null,
    bpm: b?.bpm ?? 140,
    keyRoot: b?.keyRoot ?? null,
    keyMode: b?.keyMode ?? null,
    tagIds: b?.tagIds ?? [],
    isFeatured: b?.isFeatured ?? false,
  };
}

function TagPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const qc = useQueryClient();
  const { data: tags = [] } = useAdminTags();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const selected = new Set(value);

  const toggle = (id: string) => onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);

  const create = async () => {
    const name = draft.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    try {
      // Si ya existe, la API devuelve la etiqueta existente.
      const { tag } = await api.post<{ tag: TagDTO }>('/admin/tags', { name });
      await qc.invalidateQueries({ queryKey: adminKeys.tags });
      if (!selected.has(tag.id)) onChange([...value, tag.id]);
      setDraft('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className={s.tags}>
      <div className={s.chips} role="group" aria-label="Etiquetas">
        {tags.map((t) => (
          <button
            key={t.id}
            type="button"
            className={s.chip}
            aria-pressed={selected.has(t.id)}
            onClick={() => toggle(t.id)}
          >
            #{t.name}
          </button>
        ))}
        {tags.length === 0 && <span className={a.muted}>Aún no hay etiquetas: crea la primera.</span>}
      </div>
      <div className={s.newTag}>
        <Input
          placeholder="Nueva etiqueta"
          aria-label="Nueva etiqueta"
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void create();
            }
          }}
        />
        <Button type="button" size="sm" icon="plus" onClick={() => void create()} loading={creating} disabled={!draft.trim()}>
          Añadir
        </Button>
      </div>
      {error && <p className={s.error}>{error}</p>}
    </div>
  );
}

/** Formulario de datos del beat, compartido por el alta y la edición. */
export function BeatInfoForm({
  beat,
  submitLabel,
  onSubmit,
}: {
  beat?: AdminBeat;
  submitLabel: string;
  onSubmit: (data: BeatCreateInput) => Promise<unknown>;
}) {
  const { data: genres = [] } = useAdminGenres();
  const form = useForm(beatCreateSchema, beatToValues(beat), onSubmit);
  const { values, errors } = form;
  const keyValue = values.keyRoot && values.keyMode ? `${values.keyRoot}:${values.keyMode}` : '';

  return (
    <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
      <FormError>{form.formError}</FormError>
      <Field label="Título" error={errors.title}>
        <Input value={values.title} maxLength={100} onChange={(e) => form.setValue('title', e.target.value)} />
      </Field>
      {beat && (
        <Field label="Slug (URL)" error={errors.slug} hint={`/beats/${values.slug || beat.slug}`}>
          <Input value={values.slug ?? ''} onChange={(e) => form.setValue('slug', e.target.value || undefined)} />
        </Field>
      )}
      <div className={a.formGrid}>
        <Field label="Género" error={errors.genreId} optional>
          <Select value={values.genreId ?? ''} onChange={(e) => form.setValue('genreId', e.target.value || null)}>
            <option value="">Sin género</option>
            {genres.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="BPM" error={errors.bpm}>
          <Input
            type="number"
            inputMode="numeric"
            min={BPM_MIN}
            max={BPM_MAX}
            value={Number.isFinite(values.bpm) ? values.bpm : ''}
            onChange={(e) => form.setValue('bpm', e.target.value === '' ? Number.NaN : Number(e.target.value))}
          />
        </Field>
        <Field label="Tonalidad" error={errors.keyMode ?? errors.keyRoot} optional>
          <Select
            value={keyValue}
            onChange={(e) => {
              const [root, mode] = e.target.value.split(':') as [BeatCreateInput['keyRoot'], BeatCreateInput['keyMode']];
              form.setValues((v) => ({ ...v, keyRoot: root || null, keyMode: mode || null }));
            }}
          >
            <option value="">Sin indicar</option>
            {KEY_OPTIONS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Descripción" error={errors.description} optional>
        <Textarea rows={5} value={values.description ?? ''} maxLength={5000} onChange={(e) => form.setValue('description', e.target.value || null)} />
      </Field>
      <Field label="Etiquetas" error={errors.tagIds} optional>
        <TagPicker value={values.tagIds ?? []} onChange={(ids) => form.setValue('tagIds', ids)} />
      </Field>
      <Checkbox label="Destacado en la portada" checked={!!values.isFeatured} onChange={(e) => form.setValue('isFeatured', e.target.checked)} />
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
