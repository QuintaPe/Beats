import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ButtonLink } from '../components/Button';
import { EmptyState } from '../components/Feedback';

/**
 * Error de renderizado o de carga de una ruta. El caso típico en producción es un chunk que ya no existe tras un
 * despliegue: se ofrece recargar para obtener la versión nueva.
 */
export function RouteError() {
  const error = useRouteError();
  const chunk = error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(error.message);
  if (import.meta.env.DEV) console.error(error);
  return (
    <div className="container" style={{ paddingBlock: 'var(--s-16)' }}>
      <EmptyState
        icon="alert"
        title={chunk ? 'Hay una versión nueva de la web' : isRouteErrorResponse(error) && error.status === 404 ? 'Página no encontrada' : 'Algo ha fallado'}
        action={
          chunk ? (
            <button className="link" onClick={() => window.location.reload()} style={{ color: 'var(--c-accent)', textDecoration: 'underline' }}>
              Recargar la página
            </button>
          ) : (
            <ButtonLink to="/" variant="primary">
              Volver al inicio
            </ButtonLink>
          )
        }
      >
        {chunk ? 'Recarga la página para continuar.' : 'Ha ocurrido un error inesperado. Si se repite, escríbenos desde la página de contacto.'}
      </EmptyState>
    </div>
  );
}
