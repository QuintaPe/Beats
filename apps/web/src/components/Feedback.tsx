import type { ReactNode } from 'react';
import { ApiError, errorMessage } from '../lib/api';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import s from './Feedback.module.css';

type Tone = 'neutral' | 'accent' | 'success' | 'danger' | 'info';
const toneClass = (tone: Tone) => (tone === 'neutral' ? '' : s[tone]);

export function Badge({ tone = 'neutral', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return <span className={[s.badge, toneClass(tone), dot && s.dot].filter(Boolean).join(' ')}>{children}</span>;
}

export function Spinner({ size = 24, label = 'Cargando' }: { size?: number; label?: string }) {
  return <span className={s.spinner} style={{ ['--size' as string]: `${size}px` }} role="status" aria-label={label} />;
}

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className={s.center}>
      <Spinner />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ width = '100%', height = 16, radius }: { width?: string | number; height?: string | number; radius?: string }) {
  return <span className={s.skeleton} style={{ display: 'block', width, height, borderRadius: radius }} aria-hidden="true" />;
}

export function EmptyState({
  icon = 'music',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={s.state}>
      <span className={s.stateIcon}>
        <Icon name={icon} />
      </span>
      <h2 className={s.stateTitle}>{title}</h2>
      {children && <p className={s.stateText}>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'No se ha podido cargar' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className={s.state} role="alert">
      <span className={s.stateIcon}>
        <Icon name="alert" />
      </span>
      <h2 className={s.stateTitle}>{title}</h2>
      <p className={s.stateText}>{errorMessage(error)}</p>
      {onRetry && (
        <Button icon="refresh" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

export function Alert({ tone = 'info', children, icon }: { tone?: Exclude<Tone, 'neutral'>; children: ReactNode; icon?: IconName }) {
  return (
    <div className={[s.alert, s[tone]].join(' ')} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon ?? (tone === 'success' ? 'check' : 'alert')} size={18} />
      <div>{children}</div>
    </div>
  );
}

/** Error de una acción: el mensaje de la API y, si los hay, sus detalles como lista. */
export function ErrorAlert({ error }: { error: unknown }) {
  if (!error) return null;
  const details = error instanceof ApiError ? error.detailMessages : [];
  return (
    <Alert tone="danger">
      {errorMessage(error)}
      {details.length > 0 && (
        <ul style={{ marginTop: 'var(--s-2)', paddingLeft: 'var(--s-5)' }}>
          {details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
}
