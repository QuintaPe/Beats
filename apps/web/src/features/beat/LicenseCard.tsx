import type { ReactNode } from 'react';
import { FILE_TYPE_LABELS, type FileType } from '@beats/shared';
import { Badge } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { formatLimit, formatMoney } from '../../lib/format';
import s from './LicenseCard.module.css';

export interface LicenseLike {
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

/** Resumen legible de las condiciones de una licencia (las condiciones completas van en el desplegable). */
export function licenseFeatures(l: LicenseLike): string[] {
  return [
    formatLimit(l.maxStreams, 'reproducciones'),
    formatLimit(l.maxSales, 'ventas o descargas'),
    l.maxMusicVideos === null ? 'Videoclips ilimitados' : `${l.maxMusicVideos} ${l.maxMusicVideos === 1 ? 'videoclip' : 'videoclips'}`,
    l.allowsBroadcasting ? 'Radio y televisión permitidas' : 'Sin emisión en radio o TV',
    ...(l.isExclusive ? ['El beat deja de venderse a otros artistas'] : []),
  ].map((f) => f.charAt(0).toUpperCase() + f.slice(1));
}

export function LicenseCard({ license, priceCents, children }: { license: LicenseLike; priceCents: number; children?: ReactNode }) {
  return (
    <li className={[s.card, license.isExclusive && s.exclusive].filter(Boolean).join(' ')}>
      <div className={s.head}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--s-2)', alignItems: 'center' }}>
          <h3 className={s.name}>{license.name}</h3>
          {license.isExclusive && <Badge tone="accent">Exclusiva</Badge>}
        </div>
        <span className={`${s.price} mono`}>{formatMoney(priceCents)}</span>
        {license.description && <p className={s.desc}>{license.description}</p>}
      </div>
      <div className={s.files} aria-label="Archivos incluidos">
        {license.fileTypes.map((f) => (
          <Badge key={f}>{FILE_TYPE_LABELS[f].split(' ')[0]}</Badge>
        ))}
      </div>
      <ul className={s.features}>
        {licenseFeatures(license).map((f) => (
          <li key={f}>
            <Icon name="check" size={14} />
            {f}
          </li>
        ))}
      </ul>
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
