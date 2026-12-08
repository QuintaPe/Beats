import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicUser } from '@beats/shared';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { ReactNode } from 'react';
import { api } from '../../lib/api';
import { LoadingState } from '../../components/Feedback';

export const SESSION_KEY = ['session'] as const;

/** Usuario actual (null si no hay sesión). La cookie httpOnly la gestiona el navegador. */
export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => api.get<{ user: PublicUser | null }>('/auth/me').then((r) => r.user),
    staleTime: 5 * 60_000,
  });
}

export function useSetSession() {
  const qc = useQueryClient();
  return (user: PublicUser | null) => qc.setQueryData(SESSION_KEY, user);
}

/**
 * Cierra la sesión y lleva a la portada. Primero se navega y después se vacía la sesión: al revés, una ruta protegida
 * (p. ej. /cuenta) vería la sesión vacía y redirigiría a /entrar antes de llegar a la portada.
 */
export function useLogout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSettled: async () => {
      await navigate('/', { replace: true });
      qc.setQueryData(SESSION_KEY, null);
      // Nada de datos privados en caché tras cerrar sesión.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] === 'admin' || q.queryKey[0] === 'account' });
    },
  });
}

/** Protege rutas de cliente: redirige a /entrar conservando el destino. */
export function RequireAuth({ children, role }: { children: ReactNode; role?: PublicUser['role'] }) {
  const { data: user, isPending } = useSession();
  const location = useLocation();
  if (isPending) return <LoadingState />;
  if (!user) return <Navigate to={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  // La autorización real la hace el backend; esto solo evita mostrar pantallas inútiles.
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * Para /entrar y /registro: si ya hay sesión, no tiene sentido mostrarlas. Respeta `?next=` para que el destino sea
 * el mismo tanto si se llega con sesión como justo después de iniciarla.
 */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { data: user, isPending } = useSession();
  const location = useLocation();
  if (isPending) return <LoadingState />;
  if (user) {
    const next = new URLSearchParams(location.search).get('next');
    return <Navigate to={safeNext(next, user.role === 'admin' ? '/admin' : '/cuenta')} replace />;
  }
  return <>{children}</>;
}

/** Solo permite redirecciones internas tras el login (evita open redirects). */
export function safeNext(next: string | null, fallback: string): string {
  // Solo rutas internas: ni `//host` ni `/\host` (los navegadores tratan `\` como `/`), ni caracteres de control.
  return next && /^\/(?![/\\])/.test(next) && !/[\\\u0000-\u001f]/.test(next) ? next : fallback;
}
