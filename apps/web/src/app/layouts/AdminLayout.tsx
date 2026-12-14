import { Suspense } from 'react';
import { NavLink, Outlet, ScrollRestoration } from 'react-router';
import { LoadingState } from '../../components/Feedback';
import { Icon, type IconName } from '../../components/Icon';
import { useAdminStats } from '../../features/admin/api';
import { useLogout } from '../../features/auth/session';
import { PlayerBar } from '../../features/player/PlayerBar';
import { usePlayer } from '../../features/player/PlayerProvider';
import { useSiteName } from '../../features/site/useSiteSettings';
import { Seo } from '../../lib/seo';
import s from './AdminLayout.module.css';
import { scrollKey } from '../../lib/scrollKey';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: 'Resumen', icon: 'chart', end: true },
  { to: '/admin/servicios', label: 'Servicios', icon: 'grid' },
  { to: '/admin/productos', label: 'Productos', icon: 'download' },
  { to: '/admin/beats', label: 'Beats', icon: 'music' },
  { to: '/admin/ventas', label: 'Ventas', icon: 'receipt' },
  { to: '/admin/licencias', label: 'Licencias', icon: 'file' },
  { to: '/admin/generos', label: 'Géneros y etiquetas', icon: 'tag' },
  { to: '/admin/mensajes', label: 'Mensajes', icon: 'mail' },
  { to: '/admin/usuarios', label: 'Usuarios', icon: 'users' },
  { to: '/admin/correos', label: 'Correos enviados', icon: 'refresh' },
  { to: '/admin/ajustes', label: 'Ajustes', icon: 'settings' },
];

export function AdminLayout() {
  const { track } = usePlayer();
  const stats = useAdminStats();
  const logout = useLogout();
  const unread = stats.data?.unreadMessages ?? 0;
  const name = useSiteName();

  return (
    <div className={[s.shell, track && s.withPlayer].filter(Boolean).join(' ')}>
      <Seo title="Panel de administración" noindex />
      <aside className={s.sidebar}>
        <span className={s.brand}>
          <span className={s.dot} aria-hidden="true" />
          <span className={s.brandName}>{name}</span>
          <span className={s.brandTag}>Panel</span>
        </span>
        <nav className={s.nav} aria-label="Administración">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={s.link}>
              <Icon name={n.icon} size={18} />
              {n.label}
              {n.to === '/admin/mensajes' && unread > 0 && (
                <span className={s.count} aria-label={`${unread} sin leer`}>
                  {unread}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className={s.footer}>
          <NavLink to="/" className={s.link}>
            <Icon name="external" size={18} /> Ver la web
          </NavLink>
          <button className={s.link} onClick={() => logout.mutate()} disabled={logout.isPending}>
            <Icon name="logout" size={18} /> Cerrar sesión
          </button>
        </div>
      </aside>
      <main className={s.content} id="contenido">
        <div className={s.inner}>
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <PlayerBar />
      <ScrollRestoration getKey={scrollKey} />
    </div>
  );
}
