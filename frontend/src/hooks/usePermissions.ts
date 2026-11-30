import { useAuth } from './useAuth';
export function usePermissions() {
  const { me } = useAuth();
  return { can: (module: string, action = 'view') => Boolean(me?.permissions.includes(`${module}.${action}`)) };
}
