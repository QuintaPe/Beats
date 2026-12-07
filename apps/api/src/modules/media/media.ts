import { Router } from 'express';
import type { AppContext } from '../../context.js';
import { first } from '../../db/client.js';
import type { Limiters } from '../../middleware/rateLimit.js';

/**
 * Portadas y previews sin bucket público (ADR-0013). `PUBLIC_ASSETS_URL` apunta a `https://api…/media` y esta ruta
 * redirige a una URL firmada del almacenamiento. Solo sirve objetos registrados como públicos en `media_assets`:
 * aunque portadas, previews y originales compartan bucket, un original nunca sale por aquí.
 *
 * La firma se fija al comienzo de cada hora (`signingDate`), así la URL es idéntica durante esa hora y el navegador
 * cachea la redirección y el archivo. Cada URL firmada vale dos horas: nunca caduca mientras está en caché.
 */
const WINDOW_S = 3600;
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}$/;

export function signingWindow(now = Date.now()) {
  const start = Math.floor(now / (WINDOW_S * 1000)) * WINDOW_S * 1000;
  const remaining = Math.max(60, Math.floor((start + WINDOW_S * 1000 - now) / 1000));
  return { signingDate: new Date(start), expiresIn: WINDOW_S * 2, maxAge: remaining };
}

export function createMediaRouter(ctx: AppContext, limits: Limiters) {
  const r = Router();
  r.get('/media/*key', limits.media, async (req, res) => {
    const key = (req.params as { key: string[] }).key.join('/');
    // Se pueden cargar desde la web (otro origen) como <img> y <audio>.
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    if (!SAFE_KEY.test(key) || key.includes('..')) return void res.status(404).end();

    const asset = first<{ id: string }>(
      await ctx.db.execute({
        sql: "SELECT id FROM media_assets WHERE storage_bucket = 'public' AND storage_key = ? AND status = 'ready'",
        args: [key],
      }),
    );
    if (!asset) return void res.status(404).set('Cache-Control', 'no-store').end();

    const w = signingWindow();
    const url = await ctx.storage.presignView({ scope: 'public', key, expiresIn: w.expiresIn, signingDate: w.signingDate });
    res.set('Cache-Control', `public, max-age=${w.maxAge}`).redirect(302, url);
  });
  return r;
}
