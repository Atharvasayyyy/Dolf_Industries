import type { ReactNode } from 'react';
import { usePermissions } from '../hooks/usePermissions';
export function Can({ module, action = 'view', children }: { module: string; action?: string; children: ReactNode }) {
  const { can } = usePermissions();
  return can(module, action) ? <>{children}</> : null;
}
