import { Button } from './Button';
import s from './Pagination.module.css';

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className={s.nav} aria-label="Paginación">
      <Button size="sm" icon="chevronLeft" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Página anterior" />
      <span className={`${s.info} mono`}>
        {page} / {pages}
      </span>
      <Button size="sm" icon="chevronRight" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Página siguiente" />
    </nav>
  );
}
