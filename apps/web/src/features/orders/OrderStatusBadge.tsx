import type { OrderStatus } from '@beats/shared';
import { Badge } from '../../components/Feedback';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pendiente de pago',
  paid: 'Pagado',
  failed: 'Pago fallido',
  expired: 'Caducado',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
  needs_review: 'En revisión',
};

const TONE: Record<OrderStatus, 'success' | 'info' | 'danger' | 'neutral' | 'accent'> = {
  pending: 'info',
  paid: 'success',
  failed: 'danger',
  expired: 'neutral',
  cancelled: 'neutral',
  refunded: 'neutral',
  needs_review: 'accent',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge tone={TONE[status]} dot>
      {ORDER_STATUS_LABEL[status]}
    </Badge>
  );
}
