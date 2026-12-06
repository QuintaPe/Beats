import type { BeatStatus, PreviewStatus } from '@beats/shared';
import { Badge } from '../../components/Feedback';

export const BEAT_STATUS_LABEL: Record<BeatStatus, string> = { draft: 'Borrador', published: 'Publicado', archived: 'Archivado' };

export function BeatStatusBadge({ status }: { status: BeatStatus }) {
  const tone = status === 'published' ? 'success' : status === 'draft' ? 'info' : 'neutral';
  return (
    <Badge tone={tone} dot>
      {BEAT_STATUS_LABEL[status]}
    </Badge>
  );
}

const PREVIEW_LABEL: Record<PreviewStatus, string> = { none: 'Sin preview', processing: 'Generando…', ready: 'Preview lista', failed: 'Error en preview' };

export function PreviewStatusBadge({ status }: { status: PreviewStatus }) {
  const tone = status === 'ready' ? 'success' : status === 'failed' ? 'danger' : status === 'processing' ? 'accent' : 'neutral';
  return <Badge tone={tone}>{PREVIEW_LABEL[status]}</Badge>;
}
