import type { RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';
import type { ApiErrorBody } from '@beats/shared';

/**
 * Límites por ámbito (docs/06). Almacén en memoria: válido para una instancia.
 * Para varias instancias, sustituir `store` por uno compartido.
 */
type Limiter = RequestHandler;

const tooMany: ApiErrorBody = {
  error: { code: 'RATE_LIMITED', message: 'Demasiadas peticiones. Espera un momento e inténtalo de nuevo.' },
};

const MIN = 60_000;

export function createLimiters(enabled: boolean) {
  const make = (opts: Partial<Options>): Limiter =>
    enabled
      ? rateLimit({ standardHeaders: 'draft-8', legacyHeaders: false, message: tooMany, ...opts })
      : (_req, _res, next) => next();

  const ip = (req: Parameters<NonNullable<Options['keyGenerator']>>[0]) => ipKeyGenerator(req.ip ?? '');
  const emailKey = (req: { body?: { email?: unknown } }) =>
    `email:${String(req.body?.email ?? '').trim().toLowerCase()}`;

  return {
    global: make({ windowMs: 5 * MIN, limit: 300 }),
    loginIp: make({ windowMs: 15 * MIN, limit: 10 }),
    loginEmail: make({ windowMs: 15 * MIN, limit: 5, keyGenerator: emailKey, skipSuccessfulRequests: true }),
    register: make({ windowMs: 60 * MIN, limit: 5 }),
    passwordReset: make({ windowMs: 60 * MIN, limit: 5 }),
    contact: make({ windowMs: 60 * MIN, limit: 3 }),
    /** Una reproducción contada por beat, IP y 10 minutos; el exceso se ignora sin error. */
    play: make({
      windowMs: 10 * MIN,
      limit: 1,
      keyGenerator: (req) => `${ip(req)}:${String(req.params.id ?? '')}`,
      handler: (_req, res) => void res.status(204).end(),
    }),
    downloads: make({ windowMs: 60 * MIN, limit: 30 }),
    admin: make({ windowMs: 5 * MIN, limit: 600 }),
    /** Portadas y previews (/media): muchas por página, pero cada una es una redirección barata. */
    media: make({ windowMs: 5 * MIN, limit: 1500 }),
    /** Imágenes para redes (/api/v1/og): las piden los rastreadores al compartir un enlace; cada render cuesta CPU. */
    shareImage: make({ windowMs: 5 * MIN, limit: 120 }),
  };
}

export type Limiters = ReturnType<typeof createLimiters>;
