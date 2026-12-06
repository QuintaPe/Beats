import { Router, type Request } from 'express';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { clearSessionCookie, currentUser, requireAuth, setSessionCookie } from '../../middleware/auth.js';
import type { Limiters } from '../../middleware/rateLimit.js';
import { parse } from '../../lib/validation.js';
import type { AuthService } from './auth.service.js';

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

export function createAuthRouter(ctx: AppContext, auth: AuthService, limits: Limiters) {
  const r = Router();
  const { config } = ctx;

  r.post('/register', limits.register, async (req, res) => {
    const s = await auth.register(parse(registerSchema, req.body), meta(req));
    setSessionCookie(res, config, s.token, s.expiresAt);
    res.status(201).json({ user: s.user });
  });

  r.post('/login', limits.loginIp, limits.loginEmail, async (req, res) => {
    const s = await auth.login(parse(loginSchema, req.body), meta(req));
    setSessionCookie(res, config, s.token, s.expiresAt);
    res.json({ user: s.user });
  });

  r.post('/logout', async (req, res) => {
    if (req.sessionId) await auth.logout(req.sessionId);
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  r.get('/me', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ user: req.user ?? null });
  });

  r.post('/forgot-password', limits.passwordReset, async (req, res) => {
    await auth.requestPasswordReset(parse(forgotPasswordSchema, req.body).email);
    res.json({ message: 'Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.' });
  });

  r.post('/reset-password', limits.passwordReset, async (req, res) => {
    await auth.resetPassword(parse(resetPasswordSchema, req.body));
    clearSessionCookie(res, config);
    res.json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
  });

  r.post('/verify-email', limits.passwordReset, async (req, res) => {
    const user = await auth.verifyEmail(parse(verifyEmailSchema, req.body).token);
    res.json({ user });
  });

  r.post('/resend-verification', requireAuth, limits.passwordReset, async (req, res) => {
    await auth.resendVerification(currentUser(req));
    res.status(202).json({ message: 'Te hemos enviado un nuevo enlace de verificación.' });
  });

  return r;
}

export function createAccountRouter(_ctx: AppContext, auth: AuthService) {
  const r = Router();
  r.use(requireAuth);

  r.patch('/profile', async (req, res) => {
    const { name } = parse(updateProfileSchema, req.body);
    res.json({ user: await auth.updateProfile(currentUser(req).id, name) });
  });

  r.post('/password', async (req, res) => {
    await auth.changePassword(currentUser(req).id, req.sessionId!, parse(changePasswordSchema, req.body));
    res.json({ message: 'Contraseña actualizada. Se han cerrado tus otras sesiones.' });
  });

  return r;
}
