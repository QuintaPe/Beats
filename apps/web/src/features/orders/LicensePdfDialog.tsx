import { useEffect, useRef, useState } from 'react';
import { Button, ButtonAnchor } from '../../components/Button';
import { ErrorState, LoadingState } from '../../components/Feedback';
import { API_BASE, ApiError } from '../../lib/api';
import s from './LicensePdfDialog.module.css';

interface Props {
  grantId: string;
  licenseNumber: string;
  title: string;
  onClose: () => void;
}

/**
 * Vista previa del contrato de licencia en un modal, con su botón de descarga.
 * El PDF se pide con `fetch` (cookie de sesión) y se muestra desde una URL `blob:` en un iframe: la API lo sirve como
 * adjunto y no se deja enmarcar, y así no hace falta cambiarlo. La CSP de la web permite `frame-src blob:`.
 * `#navpanes=0`: sin la barra de miniaturas (Chrome y Firefox lo respetan).
 * Navegadores sin visor de PDF integrado (Chrome en Android): se ofrece abrirlo en otra pestaña o descargarlo.
 */
export function LicensePdfDialog({ grantId, licenseNumber, title, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ url: string } | { error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const directUrl = `${API_BASE}/downloads/${grantId}/pdf`;
  const filename = `licencia-${licenseNumber}.pdf`;
  const canPreview = typeof navigator === 'undefined' || navigator.pdfViewerEnabled !== false;

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    setState(null);
    (async () => {
      try {
        const res = await fetch(directUrl, { credentials: 'include', signal: controller.signal });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
          throw new ApiError(res.status, body?.error?.code ?? 'HTTP_ERROR', body?.error?.message ?? 'No se pudo cargar el contrato.');
        }
        url = URL.createObjectURL(await res.blob());
        setState({ url });
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
        setState({ error: error instanceof ApiError ? error : new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor. Revisa tu conexión.') });
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [directUrl, attempt]);

  const blobUrl = state && 'url' in state ? state.url : undefined;

  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby="license-pdf-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // clic en el fondo
      }}
    >
      <header className={s.header}>
        <div className={s.heading}>
          <h2 id="license-pdf-title" className={s.title}>
            Contrato de licencia
          </h2>
          <span className={`${s.sub} tnum`}>
            {title} · {licenseNumber}
          </span>
        </div>
        <div className={s.actions}>
          {/* Hasta que llega el blob, el enlace descarga directamente de la API (como antes). */}
          <ButtonAnchor href={blobUrl ?? directUrl} download={filename} size="sm" variant="primary" icon="download">
            Descargar
          </ButtonAnchor>
          <Button size="sm" variant="ghost" icon="close" aria-label="Cerrar" onClick={onClose} />
        </div>
      </header>
      <div className={s.viewer}>
        {state === null && <LoadingState />}
        {state && 'error' in state && <ErrorState error={state.error} onRetry={() => setAttempt((n) => n + 1)} />}
        {blobUrl &&
          (canPreview ? (
            <iframe className={s.frame} src={`${blobUrl}#navpanes=0`} title={`Contrato de licencia ${licenseNumber}`} />
          ) : (
            <div className={s.fallback}>
              <p>Tu navegador no puede mostrar el PDF aquí.</p>
              <ButtonAnchor href={blobUrl} target="_blank" rel="noopener" icon="external">
                Abrir en otra pestaña
              </ButtonAnchor>
            </div>
          ))}
      </div>
    </dialog>
  );
}
