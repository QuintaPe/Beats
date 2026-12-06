import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { CartItem, CheckoutSessionResult, LicenseGrantDTO, OrderDTO, Quote } from '@beats/shared';
import { api } from '../../lib/api';

export const quoteKey = (items: CartItem[], userId: string | null) => ['quote', userId, items] as const;

/** Presupuesto del carrito calculado por el servidor (precios y disponibilidad actuales). */
export const useQuote = (items: CartItem[], userId: string | null) =>
  useQuery({
    queryKey: quoteKey(items, userId),
    queryFn: () => api.post<{ quote: Quote }>('/checkout/quote', { items }).then((r) => r.quote),
    enabled: items.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

export const useStartCheckout = () =>
  useMutation({
    mutationFn: (body: { items: CartItem[]; idempotencyKey: string }) => api.post<CheckoutSessionResult>('/checkout/session', body),
  });

export const useOrder = (id: string, poll: boolean) =>
  useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get<{ order: OrderDTO }>(`/checkout/orders/${id}`).then((r) => r.order),
    enabled: !!id,
    refetchInterval: (q) => (poll && q.state.data?.status === 'pending' ? 2000 : false),
  });

export const useMyLicenses = () =>
  useQuery({ queryKey: ['account', 'licenses'], queryFn: () => api.get<{ items: LicenseGrantDTO[] }>('/account/licenses').then((r) => r.items) });

export const useMyOrders = () =>
  useQuery({ queryKey: ['account', 'orders'], queryFn: () => api.get<{ items: OrderDTO[] }>('/account/orders').then((r) => r.items) });
