import { ButtonLink } from '../components/Button';
import { EmptyState } from '../components/Feedback';
import { Seo } from '../lib/seo';

export default function NotFoundPage({ what }: { what?: string }) {
  return (
    <div className="container" style={{ paddingBlock: 'var(--s-16)' }}>
      <Seo title="Página no encontrada" noindex />
      <EmptyState
        icon="search"
        title="No encontramos lo que buscas"
        action={
          <ButtonLink to="/beats" variant="primary">
            Ir al catálogo
          </ButtonLink>
        }
      >
        {what ?? 'La página no existe o se ha movido.'}
      </EmptyState>
    </div>
  );
}
