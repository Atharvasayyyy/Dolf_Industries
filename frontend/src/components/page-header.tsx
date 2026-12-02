import type { ReactNode } from 'react';
export function PageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) { return <div className="page-header"><div className="page-heading"><h1>{title}</h1><p className="muted">{subtitle}</p></div>{children && <div className="page-actions">{children}</div>}</div>; }
