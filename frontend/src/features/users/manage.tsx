import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Eye, EyeOff, KeyRound, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { allRows, ApiError, send } from '../../lib/api';
import type { Role, User } from '../../lib/types';
import { useList } from '../../hooks/useList';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { PageHeader } from '../../components/page-header';
import { DataTable, FilterBar } from '../../components/data-table';
import { Modal } from '../../components/confirm-dialog';
import { StatusBadge } from '../../components/status-badge';
import { UnsavedChanges } from '../../components/unsaved-changes';
import { useDiscardChanges } from '../../hooks/useUnsaved';
import { Button } from '../../components/ui/button';
import '../roles/rbac-admin.css';

const column=createColumnHelper<User>();
type Editor={mode:'create'|'edit'|'reset';user?:User};
type RoleOption=Pick<Role,'id'|'name'|'is_system'>;
export default function StaffManagement(){
  const {can}=usePermissions();const {me}=useAuth();const client=useQueryClient();
  const [roleFilter,setRoleFilter]=useState('');const [active,setActive]=useState('');const [editor,setEditor]=useState<Editor|null>(null);
  const list=useList<User>('/users',{role_id:roleFilter,is_active:active},{enabled:can('users')});
  const options=useQuery({queryKey:['staff-role-options'],queryFn:()=>allRows<RoleOption>('/users/role-options'),enabled:can('users')});
  const assignable=useQuery({queryKey:['assignable-roles'],queryFn:()=>allRows<Role>('/users/assignable-roles'),enabled:can('users')});
  const manageable=useCallback((row:User)=>!!me?.role.is_system||(!row.is_super_admin&&(assignable.data??[]).some(role=>role.id===row.role_id)),[me?.role.is_system,assignable.data]);
  const columns=useMemo(()=>[
    column.accessor('name',{header:'Staff member',cell:cell=><strong>{cell.getValue()}</strong>}),
    column.accessor('email',{header:'Email'}),
    column.accessor('role_name',{header:'Role',cell:cell=>cell.getValue()??options.data?.find(role=>role.id===cell.row.original.role_id)?.name??'Role not available'}),
    column.accessor('is_active',{header:'Status',cell:cell=><StatusBadge status={cell.getValue()?'active':'cancelled'}/>}),
    column.display({id:'actions',header:'Actions',cell:cell=>{const row=cell.row.original;const own=row.id===me?.id;const allowed=manageable(row);return <div className="rbac-actions">{row.is_last_active_super_admin&&<span className="rbac-lock">Last active Super Admin</span>}{can('users','edit')&&<><Button variant="outline" size="sm" disabled={!allowed} title={!allowed?'You cannot manage a more privileged account':own?'Your own role and activation cannot be changed':'Edit staff details'} onClick={()=>setEditor({mode:'edit',user:row})} aria-label={`Edit staff ${row.name}`}>Edit</Button><Button variant="ghost" size="sm" disabled={!allowed||own} title={own?'Use My profile to change your own password':!allowed?'Only a Super Admin can manage this account':'Reset staff password'} onClick={()=>setEditor({mode:'reset',user:row})} aria-label={`Reset password for ${row.name}`}><KeyRound size={16}/></Button></>}</div>;}}),
  ],[can,me,manageable,options.data]);
  if(!can('users'))return <div className="empty-state"><h1>403 · Access restricted</h1><p>Users view permission is required.</p></div>;
  return <><PageHeader title="Users" subtitle="Manage staff accounts, assigned roles and sign-in access">{can('users','create')&&<Button onClick={()=>setEditor({mode:'create'})}><Plus size={16}/>Create staff user</Button>}</PageHeader>
    <FilterBar placeholder="Search staff name or email" total={list.data?.total} recordLabel="staff accounts" search={list.search} onSearch={list.setSearch}><select aria-label="Filter staff by role" value={roleFilter} onChange={event=>{setRoleFilter(event.target.value);list.setPage(1);}}><option value="">All roles</option>{options.data?.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select><select aria-label="Filter staff by status" value={active} onChange={event=>{setActive(event.target.value);list.setPage(1);}}><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></FilterBar>
    {options.error&&<p role="alert" className="rbac-message mb-4">Unable to load role filters. {options.error.message}</p>}
    <DataTable columns={columns} data={list.data} search={list.search} onClearSearch={()=>list.setSearch('')} pageSize={list.pageSize} setPageSize={list.setPageSize} refreshing={list.isFetching} loading={list.loading} error={list.error} retry={list.retry} page={list.page} setPage={list.setPage} sort={list.sort} setSort={list.setSort}/>
    {editor&&can('users',editor.mode==='create'?'create':'edit')&&<StaffEditor key={`${editor.mode}-${editor.user?.id??'new'}`} editor={editor} roles={assignable.data??[]} loading={assignable.isPending} rolesError={assignable.error?.message} onClose={()=>setEditor(null)} onSaved={async()=>{setEditor(null);await client.invalidateQueries({queryKey:['list','/users']});await client.invalidateQueries({queryKey:['list','/roles']});await client.invalidateQueries({queryKey:['me']});}}/>}
  </>;
}

function PasswordField({label,value,onChange,disabled}:{label:string;value:string;onChange:(value:string)=>void;disabled:boolean}){
  const [visible,setVisible]=useState(false);
  return <label className="field"><span>{label}</span><div className="rbac-password"><input aria-label={label} type={visible?'text':'password'} autoComplete="new-password" minLength={12} maxLength={128} value={value} disabled={disabled} onChange={event=>onChange(event.target.value)}/><Button type="button" variant="ghost" aria-label={`${visible?'Hide':'Show'} ${label.toLowerCase()}`} aria-pressed={visible} disabled={disabled} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</Button></div></label>;
}

function StaffEditor({editor,roles,loading,rolesError,onClose,onSaved}:{editor:Editor;roles:Role[];loading:boolean;rolesError?:string;onClose:()=>void;onSaved:()=>Promise<void>}){
  const {me}=useAuth();const row=editor.user;const own=row?.id===me?.id;const last=!!row?.is_last_active_super_admin;
  const [form,setForm]=useState({name:row?.name??'',email:row?.email??'',role_id:row?.role_id??'',is_active:row?.is_active??true,password:'',confirm:''});
  const [error,setError]=useState('');const [fieldErrors,setFieldErrors]=useState<Record<string,string>>({});const [busy,setBusy]=useState(false);
  const initial={name:row?.name??'',email:row?.email??'',role_id:row?.role_id??'',is_active:row?.is_active??true,password:'',confirm:''};
  const dirty=JSON.stringify(form)!==JSON.stringify(initial);
  const set=(key:keyof typeof form,value:string|boolean)=>setForm(old=>({...old,[key]:value}));
  const { requestDiscard, dialog: discardDialog } = useDiscardChanges(dirty);
  function close(){if(!busy)requestDiscard(onClose);}
  async function save(event:React.FormEvent){event.preventDefault();if(busy||(editor.mode!=='reset'&&(loading||rolesError)))return;setError('');const invalid:Record<string,string>={};if(editor.mode!=='reset'){if(!form.name.trim()||form.name.trim().length>200)invalid.name='Enter a name from 1 to 200 characters.';if(!form.role_id)invalid.role_id='Choose an assigned role.';if(editor.mode==='create'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))invalid.email='Enter a valid email address.';}if(editor.mode!=='edit'){if(form.password.length<12||form.password.length>128)invalid.password='Use 12 to 128 characters.';if(form.confirm!==form.password)invalid.confirm='Passwords do not match.';}setFieldErrors(invalid);if(Object.keys(invalid).length)return;setBusy(true);try{if(editor.mode==='create')await send('/users','POST',{name:form.name.trim(),email:form.email.trim().toLowerCase(),password:form.password,role_id:form.role_id});else if(editor.mode==='reset')await send(`/users/${row!.id}/reset-password`,'POST',{password:form.password});else await send(`/users/${row!.id}`,'PUT',{name:form.name.trim(),role_id:form.role_id,is_active:form.is_active});setForm(old=>({...old,password:'',confirm:''}));toast.success(editor.mode==='create'?'Staff user created':editor.mode==='reset'?'Staff password reset':'Staff account updated');await onSaved();}catch(e){const problem=e as ApiError;setError(problem.message||'Unable to save staff account');setFieldErrors(Object.fromEntries((problem.details??[]).map(item=>[item.field,item.message])));toast.error(problem.message||'Unable to save staff account');}finally{setBusy(false);}}
  const title=editor.mode==='create'?'Create staff user':editor.mode==='reset'?`Reset password · ${row?.name}`:`Edit staff · ${row?.name}`;
  return <><UnsavedChanges dirty={dirty&&!busy}/><Modal title={title} description={editor.mode==='reset'?'The new password replaces this staff member’s current password.':'Staff can sign in immediately with their assigned role.'} open onClose={close}><form className="rbac-form" onSubmit={event=>void save(event)}>
    {editor.mode!=='reset'&&<><div className="form-grid"><label className="field"><span>Staff name</span><input aria-label="Staff name" autoFocus maxLength={200} value={form.name} disabled={busy} aria-invalid={!!fieldErrors.name} onChange={event=>set('name',event.target.value)}/>{fieldErrors.name&&<span className="field-error" role="alert">{fieldErrors.name}</span>}</label><label className="field"><span>Email address</span><input aria-label="Staff email address" type="email" autoComplete="off" value={form.email} disabled={busy||editor.mode==='edit'} aria-invalid={!!fieldErrors.email} onChange={event=>set('email',event.target.value)}/>{fieldErrors.email&&<span className="field-error" role="alert">{fieldErrors.email}</span>}</label></div>
    <label className="field"><span>Assigned role</span><select aria-label="Assigned role" value={form.role_id} disabled={busy||loading||own||last} title={own?'You cannot change your own role':last?'The last active Super Admin cannot be demoted':undefined} onChange={event=>set('role_id',event.target.value)}><option value="">Select a role</option>{roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select>{fieldErrors.role_id&&<span className="field-error" role="alert">{fieldErrors.role_id}</span>}{loading&&<span role="status">Loading assignable roles...</span>}{rolesError&&<span className="field-error" role="alert">{rolesError}</span>}</label>
    {editor.mode==='edit'&&<label className="flex items-center gap-2"><input type="checkbox" aria-label="Active staff account" checked={form.is_active} disabled={busy||own||last} title={own?'You cannot deactivate your own account':last?'The last active Super Admin cannot be deactivated':undefined} onChange={event=>set('is_active',event.target.checked)}/>Active staff account</label>}
    {(own||last)&&<p className="rbac-help">{own?'Your own role and activation status are protected. ':''}{last?'This is the last active Super Admin. Add another active administrator before changing its role or status.':''}</p>}</>}
    {editor.mode!=='edit'&&<><PasswordField label="New password" value={form.password} onChange={value=>set('password',value)} disabled={busy}/><p className="rbac-help">Use at least 12 characters. A long, unique password is recommended.</p>{fieldErrors.password&&<p className="field-error" role="alert">{fieldErrors.password}</p>}<PasswordField label="Confirm password" value={form.confirm} onChange={value=>set('confirm',value)} disabled={busy}/>{fieldErrors.confirm&&<p className="field-error" role="alert">{fieldErrors.confirm}</p>}</>}
    {error&&<p className="rbac-message" role="alert">{error}</p>}<div className="rbac-actions justify-end"><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" disabled={busy||(editor.mode!=='reset'&&(loading||!!rolesError))}>{busy?'Saving...':editor.mode==='create'?'Create staff account':editor.mode==='reset'?'Reset staff password':'Save staff changes'}</Button></div>
  </form></Modal>{discardDialog}</>;
}
