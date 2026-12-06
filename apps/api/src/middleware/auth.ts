import type { CookieOptions, RequestHandler, Response } from 'express';
import type { UserRole } from '@beats/shared';
import type { Config } from '../config/env.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { AuthService } from '../modules/auth/auth.service.js';

function cookieOptions(config: Config): CookieOptions {
  return {
    httpOnly: true,
    secure: config.session.secureCookie,
    sameSite: 'lax',
    path: '/',
    domain: config.session.cookieDomain,
  };
}

export function setSessionCookie(res: Response, config: Config, token: string, expiresAt: string) {
  res.cookie(config.session.cookieName, token, { ...cookieOptions(config), expires: new Date(expiresAt) });
}

export function clearSessionCookie(res: Response, config: Config) {
  res.clearCookie(config.session.cookieName, cookieOptions(config));
}

/** Carga el usuario de la cookie (si la hay) en `req.user`. No bloquea: eso lo hacen requireAuth/requireRole. */
export function loadSession(config: Config, auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[config.session.cookieName];
    if (typeof token !== 'string' || !token) return next();
    const session = await auth.resolveSession(token);
    if (session) {
      req.user = session.user;
      req.sessionId = session.sessionId;
    } else {
      clearSessionCookie(res, config);
    }
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => next(req.user ? undefined : unauthorized());

export function requireRole(role: UserRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    next(req.user.role === role ? undefined : forbidden());
  };
}

/** Acceso tipado al usuario en rutas protegidas por requireAuth. */
export function currentUser(req: { user?: import('@beats/shared').PublicUser }) {
  if (!req.user) throw unauthorized();
  return req.user;
}
