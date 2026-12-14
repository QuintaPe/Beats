import { useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import type { SiteSettings } from '@beats/shared';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { useForm } from '../../lib/useForm';
import { adminKeys } from './api';
import { settingsSubset } from './settingsSubset';

/**
 * Formulario que edita ajustes del sitio (todos o una parte, según `schema`): guarda con `PUT /admin/settings`,
 * actualiza la caché pública y la del panel y avisa. `text(clave)` da `value` y `onChange` para un campo de texto.
 */
export function useSettingsForm<S extends z.ZodObject>(schema: S, initial: SiteSettings, opts: { saved: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  // Los textos de los ajustes entran y salen igual del esquema (sin transformaciones).
  const form = useForm(schema, settingsSubset(schema, initial) as z.input<S>, async (data) => {
    const res = await api.put<{ settings: SiteSettings }>('/admin/settings', data);
    qc.setQueryData(['site-settings'], res.settings);
    void qc.invalidateQueries({ queryKey: adminKeys.settings });
    toast(opts.saved);
    opts.onDone?.();
  });
  const text = (key: keyof z.input<S> & string) => ({
    value: String(form.values[key] ?? ''),
    onChange: (e: { target: { value: string } }) => form.setValue(key, e.target.value as z.input<S>[typeof key]),
  });
  return { form, text };
}
