import { FolderOpen } from 'lucide-react';
import type { ReactNode } from 'react';
export function EmptyState({ title = 'No records found', description = 'Try adjusting your filters or add a record to get started.', children }: { title?: string; description?: string; children?: ReactNode }) { return <div className="empty-state"><div className="empty-icon"><FolderOpen size={24} aria-hidden="true"/></div><h3>{title}</h3><p className="muted">{description}</p>{children && <div className="empty-actions">{children}</div>}</div>; }
