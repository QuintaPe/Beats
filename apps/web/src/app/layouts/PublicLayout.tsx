import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { ButtonLink } from '../../components/Button';
import { LoadingState } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { useSession } from '../../features/auth/session';
import { useCart } from '../../features/cart/cart';
import { PlayerBar } from '../../features/player/PlayerBar';
import { usePlayer } from '../../features/player/PlayerProvider';
import { useSiteSettings } from '../../features/site/useSiteSettings';
import s from './PublicLayout.module.css';

/** Navegación (D-41). «Productos» se añade con la tienda de productos digitales (Fase 9). */
const NAV = [
  { to: '/servicios-online', label: 'Servicios online' },
  { to: '/estudio', label: 'Estudio' },
  { to: '/beats', label: 'Beats' },
  { to: '/sobre-nosotros', label: 'Sobre nosotros' },
  { to: '/contacto', label: 'Contacto' },
];

/** El pie añade las licencias de los beats, que ya no están en la navegación principal. */
const FOOTER_NAV = [...NAV, { to: '/licencias', label: 'Licencias' }];

function Logo({ name }: { name: string }) {
  return (
    <Link to="/" className={s.logo} aria-label={`${name}, inicio`}>
      <span className={s.logoMark} aria-hidden="true">
        <span style={{ height: '40%' }} />
        <span style={{ height: '100%' }} />
        <span style={{ height: '65%' }} />
        <span style={{ height: '85%' }} />
      </span>
      {name}
    </Link>
  );
}

function AccountAction() {
  const { data: user, isPending } = useSession();
  if (isPending) return null;
  if (!user) {
    return (
      <ButtonLink to="/entrar" variant="ghost" size="sm" icon="user">
        Entrar
      </ButtonLink>
    );
  }
  return user.role === 'admin' ? (
    <ButtonLink to="/admin" variant="secondary" size="sm" icon="settings">
      Panel
    </ButtonLink>
  ) : (
    <ButtonLink to="/cuenta" variant="secondary" size="sm" icon="user">
      Mi cuenta
    </ButtonLink>
  );
}

function CartAction() {
  const { count } = useCart();
  return (
    <Link to="/carrito" className={s.cartLink} aria-label={count ? `Carrito, ${count} ${count === 1 ? 'beat' : 'beats'}` : 'Carrito vacío'}>
      <Icon name="cart" />
      {count > 0 && (
        <span className={s.cartCount} aria-hidden="true">
          {count}
        </span>
      )}
    </Link>
  );
}

export function PublicLayout() {
  const { data: settings } = useSiteSettings();
  const { track } = usePlayer();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const name = settings?.producerName ?? 'Beats';

  useEffect(() => setMenuOpen(false), [location.pathname]);

  const socials = [
    ['Instagram', settings?.instagramUrl],
    ['YouTube', settings?.youtubeUrl],
    ['Spotify', settings?.spotifyUrl],
    ['SoundCloud', settings?.soundcloudUrl],
    ['TikTok', settings?.tiktokUrl],
  ].filter((x): x is [string, string] => !!x[1]);

  return (
    <div className={[s.shell, track && s.withPlayer].filter(Boolean).join(' ')}>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <header className={s.header}>
        <div className={`container ${s.headerInner}`}>
          <Logo name={name} />
          <nav className={s.nav} aria-label="Principal">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={s.navLink}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className={s.actions}>
            <ButtonLink to="/beats" variant="ghost" size="sm" icon="search" aria-label="Buscar beats" className={s.hideMobile} />
            <CartAction />
            <AccountAction />
            <button
              className={s.menuButton}
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="menu-movil"
              aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} />
            </button>
          </div>
        </div>
      </header>
      {menuOpen && (
        <nav id="menu-movil" className={s.mobileNav} aria-label="Principal">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={s.navLink}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      )}

      <main id="contenido" className={s.main} tabIndex={-1}>
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className={s.footer}>
        <div className="container">
          <div className={s.footerGrid}>
            <div>
              <Logo name={name} />
              {settings?.heroTagline && <p style={{ marginTop: 'var(--s-3)', maxWidth: '40ch' }}>{settings.heroTagline}</p>}
            </div>
            <nav className={s.footerNav} aria-label="Pie de página">
              {FOOTER_NAV.map((n) => (
                <Link key={n.to} to={n.to}>
                  {n.label}
                </Link>
              ))}
            </nav>
            {socials.length > 0 && (
              <div className={s.socials}>
                {socials.map(([label, url]) => (
                  <a key={label} href={url} target="_blank" rel="noopener noreferrer">
                    {label}
                  </a>
                ))}
              </div>
            )}
          </div>
          <p className={s.copy}>
            © {new Date().getFullYear()} {name}. Todos los derechos reservados.
          </p>
        </div>
      </footer>
      <PlayerBar />
      <ScrollRestoration />
    </div>
  );
}
