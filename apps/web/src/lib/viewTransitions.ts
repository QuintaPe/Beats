import type { createBrowserRouter } from 'react-router';

type Router = ReturnType<typeof createBrowserRouter>;

/** ¿La navegación lleva a otra página? Cambiar solo la búsqueda o el ancla (filtros, paginación) no cuenta. */
function changesPage(to: unknown): boolean {
  if (typeof to === 'string') {
    if (to.startsWith('?') || to.startsWith('#')) return false;
    return new URL(to, window.location.href).pathname !== window.location.pathname;
  }
  if (to && typeof to === 'object' && 'pathname' in to && typeof to.pathname === 'string') {
    return new URL(to.pathname, window.location.href).pathname !== window.location.pathname;
  }
  return false;
}

/**
 * Activa las View Transitions del navegador en todos los cambios de página (enlaces, `navigate`, `<Navigate>`)
 * sin tener que marcar cada `<Link>`. Respeta un `viewTransition: false` explícito (ojo: `<Link>` manda `viewTransition: undefined`, por eso `??`). Los navegadores sin la API
 * navegan igual que antes; con «reducir movimiento» la animación la anula el CSS (`global.css`).
 */
export function enableViewTransitions(router: Router) {
  if (typeof document === 'undefined' || !('startViewTransition' in document)) return;
  const navigate = router.navigate.bind(router);
  router.navigate = ((to: Parameters<Router['navigate']>[0], opts?: Parameters<Router['navigate']>[1]) =>
    typeof to === 'number'
      ? navigate(to, opts)
      : navigate(to, changesPage(to) ? { ...opts, viewTransition: opts?.viewTransition ?? true } : opts)) as Router['navigate'];
}
