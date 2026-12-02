import { Children, isValidElement, type ReactNode } from 'react';
import { EmptyState } from './empty-state';
import { Button } from './ui/button';

export function TableScroll({ children, label = 'Records table', loading = false, error, retry, emptyMessage }: { children: ReactNode; label?: string; loading?: boolean; error?: Error | null; retry?: () => void; emptyMessage?: string }) {
  const table = Children.toArray(children).find(child => isValidElement<{ children?: ReactNode }>(child) && child.type === 'table');
  const body = isValidElement<{ children?: ReactNode }>(table) ? Children.toArray(table.props.children).find(child => isValidElement(child) && child.type === 'tbody') : undefined;
  const hasRows = isValidElement<{ children?: ReactNode }>(body) && Children.toArray(body.props.children).length > 0;
  if (loading) return <div className="table-loading" role="status" aria-label={`Loading ${label.toLowerCase()}`}><div className="skeleton h-10 rounded-lg"/><div className="skeleton h-10 rounded-lg"/><div className="skeleton h-10 rounded-lg"/><span className="sr-only">Loading records...</span></div>;
  if (error) return <div className="empty-state" role="alert"><h3>Unable to load records</h3><p>{error.message}</p>{retry && <Button variant="outline" onClick={retry}>Try again</Button>}</div>;
  return <><div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>{emptyMessage && !hasRows && <EmptyState title={emptyMessage} description="Records will appear here as your team adds them."/>}</>;
}
