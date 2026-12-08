import type { z } from 'zod';
import type { SiteSettings } from '@beats/shared';

/**
 * Valores iniciales de un formulario que edita solo algunos ajustes del sitio: se toman únicamente las claves del
 * esquema, que es estricto (`siteSettingsSchema.pick`) y rechazaría el resto.
 */
export function settingsSubset<S extends z.ZodObject>(schema: S, settings: SiteSettings): z.output<S> {
  const keys = Object.keys(schema.shape) as (keyof SiteSettings)[];
  return schema.parse(Object.fromEntries(keys.map((k) => [k, settings[k]])));
}
