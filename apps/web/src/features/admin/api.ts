import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  AdminBeat,
  AdminOrderDetail,
  AdminOrderListItem,
  AdminProduct,
  ContactMessageDTO,
  GenreDTO,
  LicenseDTO,
  Paginated,
  PublicUser,
  ServiceDTO,
  SiteSettings,
  TagDTO,
} from '@beats/shared';
import { api } from '../../lib/api';

/** Todas las claves empiezan por 'admin' para poder vaciarlas al cerrar sesión. */
export const adminKeys = {
  stats: ['admin', 'stats'] as const,
  beats: (q: object) => ['admin', 'beats', q] as const,
  beat: (id: string) => ['admin', 'beat', id] as const,
  licenses: ['admin', 'licenses'] as const,
  services: ['admin', 'services'] as const,
  products: (q: object) => ['admin', 'products', q] as const,
  product: (id: string) => ['admin', 'product', id] as const,
  genres: ['admin', 'genres'] as const,
  tags: ['admin', 'tags'] as const,
  messages: (q: object) => ['admin', 'messages', q] as const,
  message: (id: string) => ['admin', 'message', id] as const,
  users: (q: object) => ['admin', 'users', q] as const,
  emails: (q: object) => ['admin', 'emails', q] as const,
  settings: ['admin', 'settings'] as const,
  orders: (q: object) => ['admin', 'orders', q] as const,
  order: (id: string) => ['admin', 'order', id] as const,
};

export interface AdminStats {
  beatsByStatus: Partial<Record<'draft' | 'published' | 'archived', number>>;
  last30Days: {
    paidOrders: number;
    revenueCents: number;
    newCustomers: number;
    playsByDay: { day: string; plays: number }[];
    topBeats: { id: string; title: string; plays: number }[];
    /** Artículos vendidos e ingresos por tipo de línea (ADR-0014). */
    salesByKind: Record<'beat' | 'product', { items: number; revenueCents: number }>;
    topProducts: { id: string; title: string; sales: number }[];
  };
  productsByStatus: Partial<Record<'draft' | 'published' | 'archived', number>>;
  totalCustomers: number;
  unreadMessages: number;
  currency: string;
}

export interface AdminUser extends PublicUser {
  disabled: boolean;
  /** Eliminado con compras: anonimizado, sin acceso ni acciones (D-60). */
  deleted: boolean;
  paidOrders: number;
  totalSpentCents: number;
}

export interface EmailLogItem {
  id: string;
  template: string;
  to: string;
  subject: string;
  status: 'queued' | 'sent' | 'failed';
  attempts: number;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
  retryable: boolean;
}

type CountedGenre = GenreDTO & { beatCount: number };
type CountedTag = TagDTO & { beatCount: number };

export const useAdminStats = () => useQuery({ queryKey: adminKeys.stats, queryFn: () => api.get<AdminStats>('/admin/stats') });

export const useAdminBeats = (q: { page: number; q?: string; status?: string }) =>
  useQuery({
    queryKey: adminKeys.beats(q),
    queryFn: () => api.get<Paginated<AdminBeat>>('/admin/beats', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminBeat = (id: string) =>
  useQuery({
    queryKey: adminKeys.beat(id),
    queryFn: () => api.get<{ beat: AdminBeat; publishProblems: string[] }>(`/admin/beats/${id}`),
    // Mientras se genera la preview, se consulta cada 2 s hasta que termine.
    refetchInterval: (q) => (q.state.data?.beat.previewStatus === 'processing' ? 2000 : false),
  });

export const useAdminLicenses = () =>
  useQuery({ queryKey: adminKeys.licenses, queryFn: () => api.get<{ items: LicenseDTO[] }>('/admin/licenses').then((r) => r.items) });

export const useAdminProducts = (q: { page: number; q?: string; status?: string }) =>
  useQuery({
    queryKey: adminKeys.products(q),
    queryFn: () => api.get<Paginated<AdminProduct>>('/admin/products', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminProduct = (id: string) =>
  useQuery({
    queryKey: adminKeys.product(id),
    queryFn: () => api.get<{ product: AdminProduct; publishProblems: string[] }>(`/admin/products/${id}`),
    enabled: !!id,
  });

export const useAdminServices = () =>
  useQuery({ queryKey: adminKeys.services, queryFn: () => api.get<{ items: ServiceDTO[] }>('/admin/services').then((r) => r.items) });

export const useAdminGenres = () =>
  useQuery({ queryKey: adminKeys.genres, queryFn: () => api.get<{ items: CountedGenre[] }>('/admin/genres').then((r) => r.items) });

export const useAdminTags = () =>
  useQuery({ queryKey: adminKeys.tags, queryFn: () => api.get<{ items: CountedTag[] }>('/admin/tags').then((r) => r.items) });

export const useAdminMessages = (q: { page: number; status?: string; serviceId?: string }) =>
  useQuery({
    queryKey: adminKeys.messages(q),
    queryFn: () => api.get<Paginated<ContactMessageDTO> & { unread: number }>('/admin/messages', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminUsers = (q: { page: number; q?: string; role?: string }) =>
  useQuery({
    queryKey: adminKeys.users(q),
    queryFn: () => api.get<Paginated<AdminUser>>('/admin/users', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminEmails = (q: { page: number; status?: string }) =>
  useQuery({
    queryKey: adminKeys.emails(q),
    queryFn: () => api.get<Paginated<EmailLogItem>>('/admin/emails', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminSettings = () =>
  useQuery({
    queryKey: adminKeys.settings,
    queryFn: () =>
      api.get<{ settings: SiteSettings; voiceTag: { assetId: string; filename: string | null; sizeBytes: number } | null }>('/admin/settings'),
  });

export const useAdminOrders = (q: { page: number; q?: string; status?: string }) =>
  useQuery({
    queryKey: adminKeys.orders(q),
    queryFn: () => api.get<Paginated<AdminOrderListItem>>('/admin/orders', { ...q, pageSize: 25 }),
    placeholderData: keepPreviousData,
  });

export const useAdminOrder = (id: string, poll = false) =>
  useQuery({
    queryKey: adminKeys.order(id),
    queryFn: () => api.get<{ order: AdminOrderDetail }>(`/admin/orders/${id}`).then((r) => r.order),
    // Tras pedir un reembolso se consulta cada 3 s hasta que el webhook de Stripe lo confirme.
    refetchInterval: poll ? 3000 : false,
  });
