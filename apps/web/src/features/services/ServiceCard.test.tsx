import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { ServiceDTO } from '@beats/shared';
import { ServiceCard } from './ServiceCard';

const base: ServiceDTO = {
  id: '01938000-0000-7000-8000-000000000201', category: 'online', title: 'Mezcla y master', subtitle: '', slug: 'mezcla-y-master',
  priceCents: 5000, priceLabel: 'por canción', summary: 'Resumen.', body: '## Incluye\n- Ecualización', note: 'Nota <b>importante</b>',
  idealFor: '', sortOrder: 10, isFeatured: false, isActive: true,
};
const renderCard = (s: Partial<ServiceDTO>, collapsible = false) =>
  render(<MemoryRouter><ul><ServiceCard service={{ ...base, ...s }} collapsible={collapsible} /></ul></MemoryRouter>);

describe('ServiceCard', () => {
  afterEach(cleanup);

  it('muestra precio y texto, el contenido con formato y la consulta con el servicio (sin compra)', () => {
    renderCard({});
    expect(screen.getByText(/50,00/)).toBeTruthy();
    expect(screen.getByText('por canción')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Incluye' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Consultar este servicio/ }).getAttribute('href')).toBe('/contacto?servicio=mezcla-y-master');
    expect(screen.queryByRole('button')).toBeNull();
    // El texto se pinta tal cual: nunca como HTML.
    expect(screen.getByText('Nota <b>importante</b>')).toBeTruthy();
  });

  it('sin precio muestra solo el texto; en modo desplegable el contenido va dentro de <details>', () => {
    const { container } = renderCard({ priceCents: null, priceLabel: 'Presupuesto personalizado' }, true);
    expect(screen.getByText('Presupuesto personalizado')).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
    expect(container.querySelector('details')?.textContent).toContain('Ecualización');
  });
});
