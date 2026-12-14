import { Link } from 'react-router';
import { ButtonLink } from '../../components/Button';
import { ErrorState, LoadingState } from '../../components/Feedback';
import a from '../../features/admin/admin.module.css';
import { useAdminStats, type AdminStats } from '../../features/admin/api';
import { formatMoney } from '../../lib/format';
import s from './DashboardPage.module.css';

const shortDay = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const nf = new Intl.NumberFormat('es-ES');

/** Rellena los días sin reproducciones para que el eje temporal sea continuo. */
function last30Days(points: AdminStats['last30Days']['playsByDay']) {
  const map = new Map(points.map((p) => [p.day, p.plays]));
  const days: { day: string; plays: number }[] = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    days.push({ day: key, plays: map.get(key) ?? 0 });
  }
  return days;
}

/** Barras de una sola serie: sin leyenda (el título la nombra), tooltip por barra y tabla equivalente. */
function PlaysChart({ points }: { points: AdminStats['last30Days']['playsByDay'] }) {
  const days = last30Days(points);
  const max = Math.max(1, ...days.map((d) => d.plays));
  const total = days.reduce((n, d) => n + d.plays, 0);
  const label = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));
  return (
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      <div className={s.chart} role="img" aria-label={`Reproducciones por día en los últimos 30 días: ${total} en total, máximo ${max} en un día.`}>
        <div className={s.yAxis} aria-hidden="true">
          <span>{nf.format(max)}</span>
          <span>{max >= 2 ? nf.format(Math.round(max / 2)) : ''}</span>
          <span>0</span>
        </div>
        <div className={s.plot} aria-hidden="true">
          {days.map((d) => (
            <div key={d.day} className={s.barSlot}>
              <div className={s.bar} style={{ height: `${(d.plays / max) * 100}%` }} />
              <span className={s.tooltip}>
                <strong>{nf.format(d.plays)}</strong> <span className={a.muted}>reproducciones · {label(d.day)}</span>
              </span>
            </div>
          ))}
        </div>
        <div className={s.xAxis} aria-hidden="true">
          <span>{label(days[0]!.day)}</span>
          <span>{label(days[29]!.day)}</span>
        </div>
      </div>
      <details>
        <summary className={a.muted} style={{ cursor: 'pointer', fontSize: 'var(--fs-sm)' }}>
          Ver como tabla
        </summary>
        <div className={a.tableWrap} style={{ marginTop: 'var(--s-3)', maxHeight: 280, overflowY: 'auto' }}>
          <table className={a.table}>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col">Reproducciones</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day}>
                  <td>{label(d.day)}</td>
                  <td className="tnum">{nf.format(d.plays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export default function DashboardPage() {
  const { data, isPending, isError, error, refetch } = useAdminStats();
  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  const b = data.beatsByStatus;
  const pr = data.productsByStatus;
  const sales = data.last30Days.salesByKind;
  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>Resumen</h1>
          <p className={a.sub}>Actividad de los últimos 30 días.</p>
        </div>
        <ButtonLink to="/admin/beats/nuevo" variant="primary" icon="plus">
          Nuevo beat
        </ButtonLink>
      </div>

      <div className={s.tiles}>
        <div className={`${s.tile} ${s.tileMain}`}>
          <span className="label">Ingresos</span>
          <span className={s.tileValue}>{formatMoney(data.last30Days.revenueCents, data.currency)}</span>
          <span className={s.tileNote}>
            {nf.format(data.last30Days.paidOrders)} pedidos · {nf.format(sales.beat.items)} licencias · {nf.format(sales.product.items)} productos
          </span>
        </div>
        <div className={s.tile}>
          <span className="label">Clientes</span>
          <span className={s.tileValue}>{nf.format(data.totalCustomers)}</span>
          <span className={s.tileNote}>+{nf.format(data.last30Days.newCustomers)} nuevos</span>
        </div>
        <div className={s.tile}>
          <span className="label">Beats publicados</span>
          <span className={s.tileValue}>{nf.format(b.published ?? 0)}</span>
          <span className={s.tileNote}>
            {nf.format(b.draft ?? 0)} borradores · {nf.format(b.archived ?? 0)} archivados
          </span>
        </div>
        <Link to="/admin/productos" className={s.tile}>
          <span className="label">Productos publicados</span>
          <span className={s.tileValue}>{nf.format(pr.published ?? 0)}</span>
          <span className={s.tileNote}>
            {formatMoney(sales.product.revenueCents, data.currency)} en ventas · {nf.format(pr.draft ?? 0)} borradores
          </span>
        </Link>
        <Link to="/admin/mensajes?status=unread" className={s.tile}>
          <span className="label">Mensajes sin leer</span>
          <span className={[s.tileValue, data.unreadMessages > 0 && s.tileHot].filter(Boolean).join(' ')}>{nf.format(data.unreadMessages)}</span>
          <span className={s.tileNote}>Ir a la bandeja</span>
        </Link>
      </div>

      <div className={a.grid2}>
        <section className={a.panel} aria-labelledby="plays-title">
          <h2 id="plays-title" className={a.panelTitle}>
            Reproducciones por día
          </h2>
          <PlaysChart points={data.last30Days.playsByDay} />
        </section>
        <section className={a.panel} aria-labelledby="top-title">
          <h2 id="top-title" className={a.panelTitle}>
            Beats más escuchados
          </h2>
          {data.last30Days.topBeats.length ? (
            <ol className={s.top}>
              {data.last30Days.topBeats.map((t) => (
                <li key={t.id}>
                  <Link to={`/admin/beats/${t.id}`}>{t.title}</Link>
                  <span className="tnum">{nf.format(t.plays)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={a.muted}>Aún no hay reproducciones.</p>
          )}
        </section>
        <section className={a.panel} aria-labelledby="top-products-title">
          <h2 id="top-products-title" className={a.panelTitle}>
            Productos más vendidos
          </h2>
          {data.last30Days.topProducts.length ? (
            <ol className={s.top}>
              {data.last30Days.topProducts.map((t) => (
                <li key={t.id}>
                  <Link to={`/admin/productos/${t.id}`}>{t.title}</Link>
                  <span className="tnum">{nf.format(t.sales)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={a.muted}>Aún no hay ventas de productos.</p>
          )}
        </section>
      </div>
    </>
  );
}
