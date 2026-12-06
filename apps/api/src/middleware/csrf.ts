import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protección CSRF (docs/06): en métodos que modifican estado se exige
 * 1) la cabecera `X-Requested-With` (fuerza preflight CORS: un formulario de otro sitio no puede enviarla) y
 * 2) si hay `Origin`, que esté en la lista blanca.
 * La cookie además es SameSite=Lax. Los webhooks se montan antes de este middleware (se autentican por firma).
 */
export function csrfProtection(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin && !allowed.has(origin)) return next(new AppError(403, 'CSRF_ORIGIN', 'Origen no permitido'));
    if (!req.get('x-requested-with')) {
      return next(new AppError(403, 'CSRF_HEADER', 'Falta la cabecera X-Requested-With'));
    }
    next();
  };
}
