import type { PublicUser, UserRole } from '@beats/shared';

export type SessionUser = PublicUser;

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  email_verified_at: string | null;
  disabled_at: string | null;
  created_at: string;
}

export const toPublicUser = (u: Omit<UserRow, 'password_hash' | 'disabled_at'>): PublicUser => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  emailVerified: u.email_verified_at !== null,
  createdAt: u.created_at,
});

export interface RequestMeta {
  ip: string | undefined;
  userAgent: string | undefined;
}
