import { FolderOpen } from 'lucide-react';
import type { ReactNode } from 'react';
export function EmptyState({ title = 'Nothing here yet', children }: { title?: string; children?: ReactNode }) { return <div className="empty-state"><div className="empty-icon"><FolderOpen size={28}/></div><h3>{title}</h3><p className="muted">Try another search or add your first record.</p><div className="mt-4">{children}</div></div>; }
