import { useAuth } from './useAuth';
import { useCallback } from 'react';
export function usePermissions() {
  const { me } = useAuth();
  const permissions=me?.permissions;
  const can=useCallback((module:string,action='view')=>Boolean(permissions?.includes(`${module}.${action}`)),[permissions]);
  return { can };
}
