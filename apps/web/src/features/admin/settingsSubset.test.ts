import { describe, expect, it } from 'vitest';
import { siteSettingsSchema } from '@beats/shared';
import { settingsSubset } from './settingsSubset';

describe('settingsSubset', () => {
  it('toma solo las claves del formulario (el esquema estricto rechazaría el resto)', () => {
    const all = siteSettingsSchema.parse({ producerName: 'MPR Beats', productsIntro: 'Hola' });
    const schema = siteSettingsSchema.pick({ productsIntro: true, productsInfo: true });
    expect(() => schema.parse(all)).toThrow();
    expect(settingsSubset(schema, all)).toEqual({ productsIntro: 'Hola', productsInfo: '' });
  });
});
