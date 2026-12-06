import type { BeatAvailability } from '@beats/shared';
import { Badge } from '../../components/Feedback';

export function AvailabilityBadge({ availability }: { availability: BeatAvailability }) {
  if (availability === 'sold_exclusive') return <Badge tone="danger">Vendido en exclusiva</Badge>;
  if (availability === 'reserved') return <Badge tone="info">Reservado</Badge>;
  return null;
}
