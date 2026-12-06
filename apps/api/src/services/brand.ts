import type { Db } from '../db/client.js';
import type { Brand } from '../emails/layout.js';
import { settingsRepository } from '../modules/settings/settings.js';

/** Nombre de marca para los correos, leído de los ajustes con una caché de 60 s. */
export function createBrandProvider(db: Db, appUrl: string): () => Promise<Brand> {
  let cached: { brand: Brand; at: number } | undefined;
  return async () => {
    if (cached && Date.now() - cached.at < 60_000) return cached.brand;
    const s = await settingsRepository.getPublic(db);
    cached = { brand: { name: s.producerName, appUrl }, at: Date.now() };
    return cached.brand;
  };
}
