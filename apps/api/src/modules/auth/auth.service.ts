import type {
  ChangePasswordInput,
  LoginInput,
  PublicUser,
  RegisterInput,
  ResetPasswordInput,
} from '@beats/shared';
import type { AppContext } from '../../context.js';
import { randomToken, sha256, uuidv7 } from '../../lib/crypto.js';
import { AppError, badRequest, conflict, unauthorized } from '../../lib/errors.js';
import { getDummyHash, hashPassword, isCommonPassword, verifyPassword } from '../../lib/password.js';
import { addDays, addHours, addMinutes } from '../../lib/time.js';
import { authRepository as repo } from './auth.repository.js';
import { toPublicUser, type RequestMeta, type UserRow } from './auth.types.js';

const RESET_TOKEN_MINUTES = 30;
const VERIFY_TOKEN_HOURS = 48;
/** Frecuencia máxima con la que se renueva la caducidad deslizante de una sesión. */
const SESSION_TOUCH_MS = 5 * 60_000;

export interface IssuedSession {
  user: PublicUser;
  token: string;
  expiresAt: string;
}

export function createAuthService(ctx: AppContext) {
  const { db, config, mailer, logger } = ctx;

  const sessionExpiry = (role: UserRow['role']) =>
    role === 'admin' ? addHours(config.session.adminTtlHours) : addDays(config.session.customerTtlDays);

  function assertStrongPassword(password: string, field = 'password') {
    if (isCommonPassword(password)) {
      throw badRequest('WEAK_PASSWORD', 'Esa contraseña es demasiado común. Elige otra.', [
        { path: field, message: 'Contraseña demasiado común' },
      ]);
    }
  }

  async function issueSession(user: UserRow, meta: RequestMeta): Promise<IssuedSession> {
    const token = randomToken(32);
    const expiresAt = sessionExpiry(user.role);
    await repo.insertSession(db, {
      id: uuidv7(),
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { user: toPublicUser(user), token, expiresAt };
  }

  async function sendVerification(user: Pick<UserRow, 'id' | 'name' | 'email'>, template: 'welcome' | 'verifyEmail') {
    await repo.invalidateTokens(db, user.id, 'email_verification');
    const token = randomToken(32);
    await repo.insertToken(db, {
      id: uuidv7(),
      userId: user.id,
      type: 'email_verification',
      tokenHash: sha256(token),
      expiresAt: addHours(VERIFY_TOKEN_HOURS),
    });
    const verifyUrl = `${config.appUrl}/verificar-email?token=${encodeURIComponent(token)}`;
    await mailer.queue(template, user.email, { name: user.name, verifyUrl });
  }

  return {
    async register(input: RegisterInput, meta: RequestMeta): Promise<IssuedSession> {
      assertStrongPassword(input.password);
      if (await repo.findUserByEmail(db, input.email)) {
        throw conflict('EMAIL_IN_USE', 'Ya existe una cuenta con ese correo. ¿Quieres iniciar sesión?');
      }
      const id = uuidv7();
      await repo.insertUser(db, {
        id,
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(input.password),
        role: 'customer',
      });
      const user = (await repo.findUserById(db, id))!;
      const session = await issueSession(user, meta);
      await sendVerification(user, 'welcome');
      logger.info({ userId: id }, 'Usuario registrado');
      return session;
    },

    async login(input: LoginInput, meta: RequestMeta): Promise<IssuedSession> {
      const user = await repo.findUserByEmail(db, input.email);
      // Se verifica siempre un hash para que el tiempo de respuesta no revele si el correo existe.
      const ok = await verifyPassword(input.password, user?.password_hash ?? (await getDummyHash()));
      if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
      if (user.disabled_at) throw new AppError(403, 'ACCOUNT_DISABLED', 'Esta cuenta está desactivada');
      return issueSession(user, meta);
    },

    async logout(sessionId: string) {
      await repo.deleteSession(db, sessionId);
    },

    /** Resuelve la cookie de sesión. Renueva la caducidad deslizante como mucho cada 5 minutos. */
    async resolveSession(token: string): Promise<{ user: PublicUser; sessionId: string } | null> {
      if (token.length < 20 || token.length > 100) return null;
      const row = await repo.findActiveSession(db, sha256(token));
      if (!row) return null;
      if (Date.now() - Date.parse(row.last_used_at) > SESSION_TOUCH_MS) {
        await repo.touchSession(db, row.session_id, sessionExpiry(row.role));
      }
      return { user: toPublicUser(row), sessionId: row.session_id };
    },

    /** Siempre termina igual exista o no la cuenta (sin enumeración de usuarios). */
    async requestPasswordReset(email: string) {
      const user = await repo.findUserByEmail(db, email);
      if (!user || user.disabled_at) {
        await getDummyHash();
        return;
      }
      await repo.invalidateTokens(db, user.id, 'password_reset');
      const token = randomToken(32);
      await repo.insertToken(db, {
        id: uuidv7(),
        userId: user.id,
        type: 'password_reset',
        tokenHash: sha256(token),
        expiresAt: addMinutes(RESET_TOKEN_MINUTES),
      });
      await mailer.queue('passwordReset', user.email, {
        name: user.name,
        resetUrl: `${config.appUrl}/restablecer-contrasena?token=${encodeURIComponent(token)}`,
        expiresMinutes: RESET_TOKEN_MINUTES,
      });
    },

    async resetPassword(input: ResetPasswordInput) {
      assertStrongPassword(input.password);
      const passwordHash = await hashPassword(input.password);
      const user = await db.tx(async (tx) => {
        const consumed = await repo.consumeToken(tx, 'password_reset', sha256(input.token));
        if (!consumed) {
          throw badRequest('INVALID_TOKEN', 'El enlace no es válido o ha caducado. Solicita uno nuevo.');
        }
        await repo.updatePassword(tx, consumed.user_id, passwordHash);
        await repo.deleteUserSessions(tx, consumed.user_id);
        // Quien recibe el enlace en su correo demuestra que el correo es suyo.
        await repo.markEmailVerified(tx, consumed.user_id);
        return (await repo.findUserById(tx, consumed.user_id))!;
      });
      await mailer.queue('passwordChanged', user.email, { name: user.name });
      logger.info({ userId: user.id }, 'Contraseña restablecida');
    },

    async verifyEmail(token: string) {
      const consumed = await repo.consumeToken(db, 'email_verification', sha256(token));
      if (!consumed) throw badRequest('INVALID_TOKEN', 'El enlace no es válido o ha caducado.');
      await repo.markEmailVerified(db, consumed.user_id);
      return toPublicUser((await repo.findUserById(db, consumed.user_id))!);
    },

    async resendVerification(user: PublicUser) {
      if (user.emailVerified) throw badRequest('ALREADY_VERIFIED', 'Tu correo ya está verificado');
      await sendVerification(user, 'verifyEmail');
    },

    async updateProfile(userId: string, name: string) {
      await repo.updateName(db, userId, name);
      return toPublicUser((await repo.findUserById(db, userId))!);
    },

    /** Cambia la contraseña y cierra el resto de sesiones (mantiene la actual). */
    async changePassword(userId: string, currentSessionId: string, input: ChangePasswordInput) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw unauthorized();
      if (!(await verifyPassword(input.currentPassword, user.password_hash))) {
        throw badRequest('INVALID_PASSWORD', 'La contraseña actual no es correcta', [
          { path: 'currentPassword', message: 'Contraseña incorrecta' },
        ]);
      }
      assertStrongPassword(input.newPassword, 'newPassword');
      const hash = await hashPassword(input.newPassword);
      await db.tx(async (tx) => {
        await repo.updatePassword(tx, userId, hash);
        await repo.deleteUserSessions(tx, userId, currentSessionId);
      });
      await mailer.queue('passwordChanged', user.email, { name: user.name });
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
