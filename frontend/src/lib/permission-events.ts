export const PERMISSION_DENIED_EVENT='dolf:permission-denied';
export function permissionDenied(path:string){
  if(typeof window!=='undefined'&&path!=='/auth/me')window.dispatchEvent(new Event(PERMISSION_DENIED_EVENT));
}
