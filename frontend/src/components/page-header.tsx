import type { ReactNode } from 'react';
export function PageHeader({ title, subtitle, eyebrow, children }: { title: string; subtitle?: string; eyebrow?: string; children?: ReactNode }) {
  return <div className="page-header"><div className="page-heading">{eyebrow && <p className="section-kicker">{eyebrow}</p>}<h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>{children && <div className="page-actions">{children}</div>}</div>;
}
