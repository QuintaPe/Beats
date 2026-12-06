import { first, type Executor } from '../../db/client.js';
import { nowIso } from '../../lib/time.js';
import type { UserRow } from './auth.types.js';

export type TokenType = 'password_reset' | 'email_verification';

const USER_COLUMNS = 'id, email, password_hash, name, role, email_verified_at, disabled_at, created_at';

export const authRepository = {
  async findUserByEmail(db: Executor, email: string) {
    return first<UserRow>(
      await db.execute({ sql: `SELECT ${USER_COLUMNS} FROM users WHERE email = ?`, args: [email] }),
    );
  },

  async findUserById(db: Executor, id: string) {
    return first<UserRow>(await db.execute({ sql: `SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, args: [id] }));
  },

  async insertUser(
    db: Executor,
    u: { id: string; email: string; passwordHash: string; name: string; role: 'admin' | 'customer' },
  ) {
    await db.execute({
      sql: 'INSERT INTO users (id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)',
      args: [u.id, u.email, u.passwordHash, u.name, u.role],
    });
  },

  async updatePassword(db: Executor, userId: string, passwordHash: string) {
    await db.execute({
      sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
      args: [passwordHash, nowIso(), userId],
    });
  },

  async updateName(db: Executor, userId: string, name: string) {
    await db.execute({ sql: 'UPDATE users SET name = ?, updated_at = ? WHERE id = ?', args: [name, nowIso(), userId] });
  },

  async markEmailVerified(db: Executor, userId: string) {
    await db.execute({
      sql: 'UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?',
      args: [nowIso(), nowIso(), userId],
    });
  },

  // ── Sesiones ─────────────────────────────────────────────
  async insertSession(
    db: Executor,
    s: { id: string; userId: string; tokenHash: string; expiresAt: string; ip?: string; userAgent?: string },
  ) {
    const now = nowIso();
    await db.execute({
      sql: `INSERT INTO sessions (id, user_id, token_hash, expires_at, last_used_at, ip, user_agent)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [s.id, s.userId, s.tokenHash, s.expiresAt, now, s.ip ?? null, s.userAgent?.slice(0, 300) ?? null],
    });
  },

  async findActiveSession(db: Executor, tokenHash: string) {
    return first<UserRow & { session_id: string; last_used_at: string }>(
      await db.execute({
        sql: `SELECT s.id AS session_id, s.last_used_at, u.id, u.email, u.password_hash, u.name, u.role,
                     u.email_verified_at, u.disabled_at, u.created_at
              FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
        args: [tokenHash, nowIso()],
      }),
    );
  },

  async touchSession(db: Executor, sessionId: string, expiresAt: string) {
    await db.execute({
      sql: 'UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?',
      args: [nowIso(), expiresAt, sessionId],
    });
  },

  async deleteSession(db: Executor, sessionId: string) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE id = ?', args: [sessionId] });
  },

  async deleteUserSessions(db: Executor, userId: string, exceptSessionId?: string) {
    await db.execute({
      sql: 'DELETE FROM sessions WHERE user_id = ? AND id IS NOT ?',
      args: [userId, exceptSessionId ?? null],
    });
  },

  // ── Tokens de un solo uso ────────────────────────────────
  async insertToken(db: Executor, t: { id: string; userId: string; type: TokenType; tokenHash: string; expiresAt: string }) {
    await db.execute({
      sql: 'INSERT INTO auth_tokens (id, user_id, type, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
      args: [t.id, t.userId, t.type, t.tokenHash, t.expiresAt],
    });
  },

  /** Invalida los tokens pendientes de un tipo (al emitir uno nuevo, solo vale el último). */
  async invalidateTokens(db: Executor, userId: string, type: TokenType) {
    await db.execute({
      sql: 'UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL',
      args: [nowIso(), userId, type],
    });
  },

  /** Consume un token de forma atómica: solo una petición puede usarlo. Devuelve el usuario o undefined. */
  async consumeToken(db: Executor, type: TokenType, tokenHash: string) {
    const now = nowIso();
    return first<{ user_id: string }>(
      await db.execute({
        sql: `UPDATE auth_tokens SET used_at = ?
              WHERE token_hash = ? AND type = ? AND used_at IS NULL AND expires_at > ?
              RETURNING user_id`,
        args: [now, tokenHash, type, now],
      }),
    );
  },

  async deleteExpired(db: Executor) {
    const now = nowIso();
    await db.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [now] });
    await db.execute({
      sql: `DELETE FROM auth_tokens WHERE expires_at <= ? OR used_at <= ?`,
      args: [now, new Date(Date.now() - 7 * 86_400_000).toISOString()],
    });
  },
};
