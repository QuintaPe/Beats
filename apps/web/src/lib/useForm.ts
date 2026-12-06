import { useCallback, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import { ApiError } from './api';

/**
 * Formularios validados con los mismos esquemas Zod que la API (@beats/shared).
 * - Valida en cliente antes de enviar; los errores de campo del servidor se muestran en el mismo sitio.
 * - `formError` recoge los errores que no son de un campo concreto.
 */
export function useForm<S extends z.ZodType>(
  schema: S,
  initial: z.input<S>,
  onSubmit: (data: z.output<S>) => Promise<unknown>,
) {
  const [values, setValues] = useState<z.input<S>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const setValue = useCallback(<K extends keyof z.input<S>>(key: K, value: z.input<S>[K]) => {
    setValues((v) => ({ ...(v as object), [key]: value }) as z.input<S>);
    setErrors((e) => {
      if (!e[key as string]) return e;
      const { [key as string]: _removed, ...rest } = e;
      return rest;
    });
  }, []);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;
    setFormError(null);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path.join('.');
        if (!next[path]) next[path] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors;
        if (Object.keys(fields).length) setErrors(fields);
        setFormError(err.message);
      } else {
        setFormError('Ha ocurrido un error inesperado. Inténtalo de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setValue, setValues, errors, formError, setFormError, submitting, handleSubmit };
}
