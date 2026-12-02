import { useEffect, useRef } from 'react';
import type { Permission } from '../lib/types';
import { Button } from './ui/button';

export const moduleLabel=(value:string)=>value.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
export function changePermission(catalogue:Permission[],selected:Iterable<string>,permission:Permission,enabled:boolean) {
  const next=new Set(selected);
  if(enabled){next.add(permission.id);if(permission.action!=='view'){const view=catalogue.find(p=>p.module===permission.module&&p.action==='view');if(view)next.add(view.id);}}
  else if(permission.action==='view')catalogue.filter(p=>p.module===permission.module).forEach(p=>next.delete(p.id));
  else next.delete(permission.id);
  return [...next].sort();
}
function Check({label,checked,mixed,disabled,onChange}:{label:string;checked:boolean;mixed?:boolean;disabled?:boolean;onChange:(value:boolean)=>void}){
  const ref=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(ref.current)ref.current.indeterminate=!!mixed;},[mixed]);
  return <label className="matrix-check"><input ref={ref} type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={event=>onChange(event.target.checked)}/></label>;
}
export function PermissionMatrix({groups,value,onChange,readOnly,canGrant}:{groups:Record<string,Permission[]>;value:string[];onChange:(value:string[])=>void;readOnly:boolean;canGrant:(permission:Permission)=>boolean}){
  const permissions=Object.values(groups).flat();
  const selected=new Set(value);
  const order=['view','create','edit','delete','approve','export'];
  const actions=[...new Set(permissions.map(p=>p.action))].sort((a,b)=>order.indexOf(a)-order.indexOf(b)||a.localeCompare(b));
  function bulk(items:Permission[],enabled:boolean){let next=[...selected];for(const permission of items){if(!enabled||canGrant(permission))next=changePermission(permissions,next,permission,enabled);}onChange(next);}
  const checked=(items:Permission[])=>items.length>0&&items.every(p=>selected.has(p.id));
  const mixed=(items:Permission[])=>items.some(p=>selected.has(p.id))&&!checked(items);
  return <section className="permission-matrix"><div className="card-title-row"><div><h3>Permissions by module</h3><p className="muted text-xs">Higher actions include View. Clearing View clears the module.</p></div><div className="rbac-actions"><Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={()=>bulk(permissions,true)}>Select all</Button><Button type="button" variant="ghost" size="sm" disabled={readOnly} onClick={()=>onChange([])}>Clear all</Button></div></div><div className="matrix-scroll" role="region" aria-label="Permission matrix" tabIndex={0}><table><thead><tr><th scope="col">Module</th>{actions.map(action=><th key={action} scope="col"><span>{moduleLabel(action)}</span><Check label={`Select all ${action} permissions`} checked={checked(permissions.filter(p=>p.action===action))} mixed={mixed(permissions.filter(p=>p.action===action))} disabled={readOnly} onChange={enabled=>bulk(permissions.filter(p=>p.action===action),enabled)}/></th>)}<th scope="col">All</th></tr></thead><tbody>{Object.entries(groups).sort(([a],[b])=>a.localeCompare(b)).map(([module,items])=><tr key={module}><th scope="row">{moduleLabel(module)}</th>{actions.map(action=>{const permission=items.find(p=>p.action===action);return <td key={action}>{permission?<Check label={`${moduleLabel(module)} ${action}`} checked={selected.has(permission.id)} disabled={readOnly||(!canGrant(permission)&&!selected.has(permission.id))} onChange={enabled=>onChange(changePermission(permissions,selected,permission,enabled))}/>:<span aria-label="Action not available">—</span>}</td>;})}<td><Check label={`Select all ${moduleLabel(module)} permissions`} checked={checked(items)} mixed={mixed(items)} disabled={readOnly} onChange={enabled=>bulk(items,enabled)}/></td></tr>)}</tbody></table></div></section>;
}
