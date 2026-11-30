import type { ReactNode } from 'react';
export function PageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) { return <div className="page-header"><div><p className="eyebrow">WORKSPACE / ADMINISTRATION</p><h1>{title}</h1><p className="muted mt-2">{subtitle}</p></div><div className="flex flex-wrap gap-2">{children}</div></div>; }
