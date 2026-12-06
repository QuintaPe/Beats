import type { ReactNode } from 'react';
import { pageStyles } from '../../components/Page';

export function AuthCard({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className={pageStyles.narrow}>
      <div className={pageStyles.card} style={{ display: 'grid', gap: 'var(--s-6)' }}>
        <div style={{ display: 'grid', gap: 'var(--s-2)' }}>
          <h1 style={{ fontSize: 'var(--fs-2xl)' }}>{title}</h1>
          {lead && <p style={{ color: 'var(--c-text-muted)', fontSize: 'var(--fs-sm)' }}>{lead}</p>}
        </div>
        {children}
      </div>
      {footer && <p style={{ marginTop: 'var(--s-6)', textAlign: 'center', fontSize: 'var(--fs-sm)', color: 'var(--c-text-muted)' }}>{footer}</p>}
    </div>
  );
}

export const linkStyle = { color: 'var(--c-accent)', textDecoration: 'underline', textUnderlineOffset: 3 } as const;
