import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import type { ContactMessageDTO, MessageStatus } from '@beats/shared';
import { Button, ButtonAnchor } from '../../components/Button';
import { Badge, ErrorState, LoadingState } from '../../components/Feedback';
import { useToast } from '../../components/Toast';
import a from '../../features/admin/admin.module.css';
import { adminKeys } from '../../features/admin/api';
import { api, errorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';

export default function MessageDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const {
    data: m,
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: adminKeys.message(id),
    queryFn: () => api.get<{ message: ContactMessageDTO }>(`/admin/messages/${id}`).then((r) => r.message),
  });

  const setStatus = useMutation({
    mutationFn: (status: MessageStatus) => api.patch<{ message: ContactMessageDTO }>(`/admin/messages/${id}`, { status }),
    onSuccess: ({ message }) => {
      qc.setQueryData(adminKeys.message(id), message);
      void qc.invalidateQueries({ queryKey: ['admin', 'messages'] });
      void qc.invalidateQueries({ queryKey: adminKeys.stats });
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  // Abrir un mensaje sin leer lo marca como leído (una sola vez).
  const marked = useRef(false);
  useEffect(() => {
    if (m?.status === 'unread' && !marked.current) {
      marked.current = true;
      setStatus.mutate('read');
    }
  }, [m?.status, setStatus]);

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;

  const reply = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`;

  return (
    <>
      <div className={a.head}>
        <div>
          <Link to="/admin/mensajes" className={a.muted}>
            ← Mensajes
          </Link>
          <h1 className={a.title}>{m.subject}</h1>
          <p className={a.sub}>{formatDateTime(m.createdAt)}</p>
        </div>
        {m.status === 'archived' && <Badge>Archivado</Badge>}
      </div>
      <div className={a.grid2}>
        <article className={a.panel}>
          <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{m.message}</p>
          <div className={a.actions}>
            <ButtonAnchor href={reply} variant="primary" icon="mail">
              Responder por correo
            </ButtonAnchor>
            {m.status === 'archived' ? (
              <Button onClick={() => setStatus.mutate('read')} loading={setStatus.isPending}>
                Desarchivar
              </Button>
            ) : (
              <Button onClick={() => setStatus.mutate('archived')} loading={setStatus.isPending}>
                Archivar
              </Button>
            )}
            {m.status === 'read' && (
              <Button variant="ghost" onClick={() => setStatus.mutate('unread')} loading={setStatus.isPending}>
                Marcar como no leído
              </Button>
            )}
          </div>
        </article>
        {/* Quién escribe y cómo contestarle, en filas etiqueta / valor. */}
        <aside className={a.panel} aria-labelledby="remitente">
          <h2 id="remitente" className={a.panelTitle}>
            Remitente
          </h2>
          <dl className={a.facts}>
            <div>
              <dt>Nombre</dt>
              <dd>{m.name}</dd>
            </div>
            <div>
              <dt>Correo</dt>
              <dd>
                <a href={reply} className={a.rowLink}>
                  {m.email}
                </a>
              </dd>
            </div>
            {m.replyContact && (
              <div>
                <dt>Instagram o teléfono</dt>
                <dd>{m.replyContact}</dd>
              </div>
            )}
            <div>
              <dt>Servicio</dt>
              <dd>
                {m.serviceTitle ? (
                  <>
                    <Badge tone="accent">{m.serviceTitle}</Badge>
                    {!m.serviceId && <span className={a.muted}> (ya no existe en el catálogo)</span>}
                  </>
                ) : (
                  <span className={a.muted}>Sin elegir</span>
                )}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
