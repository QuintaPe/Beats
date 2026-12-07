import { useQuery } from '@tanstack/react-query';
import type { ServiceCategory, ServiceDTO } from '@beats/shared';
import { api } from '../../lib/api';

/** Servicios activos (todos o de una categoría). El panel invalida `['services']` al editar. */
export function useServices(category?: ServiceCategory) {
  return useQuery({
    queryKey: ['services', category ?? 'all'],
    queryFn: () => api.get<{ items: ServiceDTO[] }>(category ? `/services?category=${category}` : '/services').then((r) => r.items),
    staleTime: 5 * 60_000,
  });
}

/** Enlace al formulario de contacto con el servicio ya elegido (D-36). */
export const contactServiceUrl = (s: Pick<ServiceDTO, 'slug'>) => `/contacto?servicio=${encodeURIComponent(s.slug)}`;
