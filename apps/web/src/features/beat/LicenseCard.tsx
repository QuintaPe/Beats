import type { ReactNode } from 'react';
import { FILE_TYPE_LABELS, type FileType } from '@beats/shared';
import { Icon } from '../../components/Icon';
import { formatMoney } from '../../lib/format';
import s from './LicenseCard.module.css';

interface LicenseLike {
  name: string;
  description: string;
  terms: string;
  isExclusive: boolean;
  fileTypes: FileType[];
  maxStreams: number | null;
  maxSales: number | null;
  maxMusicVideos: number | null;
  allowsBroadcasting: boolean;
}

const count = (value: number | null, unlimited: string) => (value === null ? unlimited : new Intl.NumberFormat('es-ES').format(value));

/**
 * Condiciones de una licencia con las mismas claves en todas: así las columnas se comparan fila a fila
 * (las condiciones completas van en el desplegable).
 */
type RowValue = string | boolean;

function licenseRows(l: LicenseLike): [string, RowValue][] {
  return [
    ['Archivos', l.fileTypes.map((f) => FILE_TYPE_LABELS[f].split(' ')[0]).join(' · ')],
    ['Reproducciones', count(l.maxStreams, 'Ilimitadas')],
    ['Ventas', count(l.maxSales, 'Ilimitadas')],
    ['Videoclips', count(l.maxMusicVideos, 'Ilimitados')],
    ['Radio y TV', l.allowsBroadcasting],
    ['Exclusiva', l.isExclusive],
  ];
}

/** Valor de una condición: sí/no con icono (verde o tenue); «Ilimitad…» se destaca en verde. */
function RowValueView({ value }: { value: RowValue }) {
  if (typeof value === 'boolean') {
    return (
      <span className={value ? s.yes : s.no}>
        <Icon name={value ? 'check' : 'close'} size={16} aria-hidden="true" />
        {value ? 'Sí' : 'No'}
      </span>
    );
  }
  return <span className={value.startsWith('Ilimitad') ? s.unlimited : undefined}>{value}</span>;
}

/**
 * Filas de la rejilla que ocupa cada columna: cabecera + 6 condiciones (licenseRows; `.rows` en el CSS ocupa 6) +
 * desplegable, y una más si hay acción.
 */
const ROWS = 1 + 6 + 1;

/**
 * Columna de una licencia dentro de la comparativa (`licenseGridClass`). Todas las columnas comparten filas (subgrid),
 * así que precio, archivos y límites quedan alineados como en una tabla; en móvil se apilan.
 */
export function LicenseCard({ license, priceCents, children, id }: { license: LicenseLike; priceCents: number; children?: ReactNode; id?: string }) {
  return (
    <li
      id={id}
      className={[s.card, license.isExclusive && s.exclusive].filter(Boolean).join(' ')}
      style={{ gridRow: `span ${ROWS + (children ? 1 : 0)}` }}
    >
      <div className={s.head}>
        <div className={s.nameRow}>
          <h3 className={s.name}>{license.name}</h3>
          {license.isExclusive && <span className={s.flag}>Exclusiva</span>}
        </div>
        <span className={s.price}>{formatMoney(priceCents)}</span>
        {license.description && <p className={s.desc}>{license.description}</p>}
      </div>
      <dl className={s.rows}>
        {licenseRows(license).map(([k, v]) => (
          <div key={k} className={s.row}>
            <dt>{k}</dt>
            <dd>
              <RowValueView value={v} />
            </dd>
          </div>
        ))}
      </dl>
      <details className={s.terms}>
        <summary>
          Condiciones completas <Icon name="chevronDown" size={14} />
        </summary>
        <div className={s.termsBody}>{license.terms}</div>
      </details>
      {children && <div className={s.actions}>{children}</div>}
    </li>
  );
}

export const licenseGridClass = s.grid;
