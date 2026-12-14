import { useState, type ReactNode } from 'react';
import type { BeatStatus } from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { Alert, ErrorAlert } from '../../components/Feedback';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import a from './admin.module.css';
import { BeatStatusBadge } from './StatusBadge';

export type PublishAction = 'publish' | 'unpublish' | 'archive' | 'delete';

export type PublishTexts = Record<PublishAction, { title: string; body: string; confirm: string; tone: 'primary' | 'danger' }>;

const DONE: Record<PublishAction, string> = { publish: 'publicado', unpublish: 'pasado a borrador', archive: 'archivado', delete: 'eliminado' };

/**
 * Panel «Publicación» de la edición de un beat o un producto: estado, qué falta para publicar, cifras y las acciones
 * (publicar, pasar a borrador, archivar y, si nunca se ha vendido, eliminar), cada una con su confirmación.
 */
export function PublicationPanel({
  noun,
  item,
  publicPath,
  problems,
  texts,
  figures,
  onAction,
}: {
  /** «Beat» o «Producto», para los avisos («Beat publicado»). */
  noun: string;
  item: { title: string; status: BeatStatus; salesCount: number };
  publicPath: string;
  problems: string[];
  texts: PublishTexts;
  /** Contenido del `<dl>` de cifras. */
  figures: ReactNode;
  /** Llama a la API y actualiza la caché; tras eliminar, navega fuera. */
  onAction: (action: PublishAction) => Promise<void>;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<PublishAction | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async () => {
    if (!pending) return;
    setRunning(true);
    setError(null);
    try {
      await onAction(pending);
      toast(`${noun} ${DONE[pending]}`);
    } catch (err) {
      setError(err);
    } finally {
      setPending(null);
      setRunning(false);
    }
  };

  return (
    <section className={a.panel} aria-labelledby="status-title">
      <div className={a.panelHead}>
        <h2 id="status-title" className={a.panelTitle}>
          Publicación
        </h2>
        <BeatStatusBadge status={item.status} />
      </div>
      {item.status !== 'published' && problems.length > 0 && (
        <Alert tone="info">
          <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
            <strong>Para publicar falta:</strong>
            <ul style={{ paddingLeft: 'var(--s-5)' }}>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </Alert>
      )}
      <ErrorAlert error={error} />
      <dl className={a.figures}>{figures}</dl>
      <div className={a.actions}>
        {item.status !== 'published' && (
          <Button variant="primary" onClick={() => setPending('publish')} disabled={problems.length > 0}>
            Publicar
          </Button>
        )}
        {item.status === 'published' && (
          <>
            <ButtonLink to={publicPath} variant="secondary" icon="external" target="_blank">
              Ver en la web
            </ButtonLink>
            <Button onClick={() => setPending('unpublish')}>Pasar a borrador</Button>
          </>
        )}
        {item.status !== 'archived' && (
          <Button variant="ghost" onClick={() => setPending('archive')}>
            Archivar
          </Button>
        )}
      </div>
      {item.salesCount === 0 && (
        <div className={a.danger}>
          <span className={a.muted}>Solo mientras no se haya vendido.</span>
          <Button variant="danger" size="sm" icon="trash" onClick={() => setPending('delete')}>
            Eliminar
          </Button>
        </div>
      )}
      {pending && (
        <ConfirmDialog
          open
          title={texts[pending].title}
          confirmLabel={texts[pending].confirm}
          tone={texts[pending].tone}
          loading={running}
          onConfirm={() => void run()}
          onCancel={() => setPending(null)}
        >
          «{item.title}». {texts[pending].body}
        </ConfirmDialog>
      )}
    </section>
  );
}
