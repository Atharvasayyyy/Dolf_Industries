import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { LockKeyhole, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, send } from '../../lib/api';
import type { Permission, Role } from '../../lib/types';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { useList } from '../../hooks/useList';
import { PageHeader } from '../../components/page-header';
import { DataTable, FilterBar } from '../../components/data-table';
import { Modal } from '../../components/confirm-dialog';
import { Button } from '../../components/ui/button';
import { PermissionMatrix } from '../../components/permission-matrix';
import { UnsavedChanges } from '../../components/unsaved-changes';
import { useDiscardChanges } from '../../hooks/useUnsaved';
import './rbac-admin.css';

const column=createColumnHelper<Role>();
export default function RoleManagement(){
  const {can}=usePermissions();const {me}=useAuth();const client=useQueryClient();
  const list=useList<Role>('/roles',{}, {enabled:can('roles')});
  const catalogue=useQuery({queryKey:['permission-catalogue'],queryFn:()=>api<Record<string,Permission[]>>('/permissions'),enabled:can('roles')});
  const [editing,setEditing]=useState<Role|null|false>(false);const [removing,setRemoving]=useState<Role|null>(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  async function open(role:Role){try{setEditing(await api<Role>(`/roles/${role.id}`));}catch(e){toast.error(e instanceof Error?e.message:'Unable to open role');}}
  const columns=useMemo(()=>[
    column.accessor('name',{header:'Role',cell:cell=><strong>{cell.getValue()}</strong>}),
    column.accessor('description',{header:'Description',cell:cell=>cell.getValue()||'No description'}),
    column.accessor('permission_ids',{header:'Permissions',cell:cell=>`${cell.getValue().length} permissions`}),
    column.accessor('assigned_user_count',{header:'Staff',cell:cell=>cell.getValue()??0}),
    column.display({id:'actions',header:'Actions',cell:cell=>{const role=cell.row.original;const locked=role.is_system;const own=role.id===me?.role.id;return <div className="rbac-actions">{locked&&<span className="rbac-lock"><LockKeyhole size={14}/>Locked</span>}<Button variant="outline" size="sm" onClick={()=>void open(role)} aria-label={`${!can('roles','edit')||locked||own?'View':'Edit'} role ${role.name}`}>{!can('roles','edit')||locked||own?'View permissions':'Edit permissions'}</Button>{can('roles','delete')&&<Button variant="ghost" size="sm" aria-label={`Delete role ${role.name}`} disabled={locked||own} title={locked?'Super Admin is locked':own?'You cannot delete your own role':'Delete unused role'} onClick={()=>{setRemoving(role);setError('');}}><Trash2 size={16}/></Button>}</div>;}}),
  ],[can,me]);
  async function remove(){if(!removing||busy)return;setBusy(true);setError('');try{await send(`/roles/${removing.id}`,'DELETE');setRemoving(null);toast.success('Role deleted');await client.invalidateQueries({queryKey:['list','/roles']});}catch(e){setError(e instanceof Error?e.message:'Unable to delete role');}finally{setBusy(false);}}
  if(!can('roles'))return <div className="empty-state"><h1>403 · Access restricted</h1><p>Roles view permission is required.</p></div>;
  return <><PageHeader title="Roles & permissions" subtitle="Give each team exactly the access it needs">{can('roles','create')&&<Button onClick={()=>setEditing(null)}><Plus size={16}/>Create role</Button>}</PageHeader>
    <FilterBar placeholder="Search roles" total={list.data?.total} recordLabel="roles" search={list.search} onSearch={list.setSearch}/>
    <DataTable columns={columns} data={list.data} search={list.search} onClearSearch={()=>list.setSearch('')} pageSize={list.pageSize} setPageSize={list.setPageSize} refreshing={list.isFetching} loading={list.loading} error={list.error} retry={list.retry} page={list.page} setPage={list.setPage} sort={list.sort} setSort={list.setSort}/>
    {editing!==false&&<RoleEditor key={editing?.id??'new'} role={editing} groups={catalogue.data??{}} loading={catalogue.isPending} catalogueError={catalogue.error?.message} onClose={()=>setEditing(false)} onSaved={async()=>{setEditing(false);await client.invalidateQueries({queryKey:['list','/roles']});await client.invalidateQueries({queryKey:['me']});}}/>}
    {removing&&<Modal title={`Delete role ${removing.name}`} description="This removes the role and its permission assignments. Assigned staff must be moved to another role first." open onClose={()=>{if(!busy)setRemoving(null);}}>{!!removing.assigned_user_count&&<p className="rbac-message mt-4">This role has {removing.assigned_user_count} assigned user(s). Reassign them before deleting.</p>}{error&&<p className="rbac-message mt-4" role="alert">{error}</p>}<div className="rbac-actions justify-end mt-6"><Button variant="outline" disabled={busy} onClick={()=>setRemoving(null)}>Cancel</Button><Button variant="destructive" disabled={busy||!!removing.assigned_user_count} onClick={()=>void remove()}>{busy?'Deleting...':'Confirm delete role'}</Button></div></Modal>}
  </>;
}

function RoleEditor({role,groups,loading,catalogueError,onClose,onSaved}:{role:Role|null;groups:Record<string,Permission[]>;loading:boolean;catalogueError?:string;onClose:()=>void;onSaved:()=>Promise<void>}){
  const {can}=usePermissions();const {me}=useAuth();
  const [name,setName]=useState(role?.name??'');const [description,setDescription]=useState(role?.description??'');const [ids,setIds]=useState([...(role?.permission_ids??[])].sort());const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [nameError,setNameError]=useState('');
  const locked=!!role?.is_system;const own=role?.id===me?.role.id;const editable=role?can('roles','edit')&&!locked&&!own:can('roles','create');
  const dirty=name!==(role?.name??'')||description!==(role?.description??'')||JSON.stringify(ids)!==JSON.stringify([...(role?.permission_ids??[])].sort());
  const { requestDiscard, dialog: discardDialog } = useDiscardChanges(dirty);
  function close(){if(!busy)requestDiscard(onClose);}
  async function save(event:React.FormEvent){event.preventDefault();if(!editable||busy||loading||catalogueError)return;if(!name.trim()||name.trim().length>200){setNameError('Enter a role name from 1 to 200 characters.');return;}setBusy(true);setError('');setNameError('');try{await send(role?`/roles/${role.id}`:'/roles',role?'PUT':'POST',{name:name.trim(),description:description.trim()||null,permission_ids:ids});toast.success(role?'Role updated':'Role created');await onSaved();}catch(e){const problem=e as ApiError;const field=problem.details?.find(item=>item.field==='name');if(field)setNameError(field.message);setError(problem.message||'Unable to save role');toast.error(problem.message||'Unable to save role');}finally{setBusy(false);}}
  return <><UnsavedChanges dirty={dirty&&!busy}/><Modal title={role?`Permissions · ${role.name}`:'Create role'} description="Changes apply to every member of this role on their next request." open onClose={close}><form className="rbac-form" onSubmit={event=>void save(event)}>
    {(locked||own||!editable)&&<p className="rbac-help">{locked?'Super Admin is a locked system role. Its name and permissions cannot be changed.':own?'You cannot edit the role assigned to your own account.':'Your role allows viewing permissions only.'}</p>}
    <div className="form-grid"><label className="field"><span>Role name</span><input autoFocus aria-label="Role name" maxLength={200} value={name} disabled={!editable||busy} aria-invalid={!!nameError} aria-describedby={nameError?'role-name-error':undefined} onChange={event=>setName(event.target.value)}/>{nameError&&<span id="role-name-error" className="field-error" role="alert">{nameError}</span>}</label><label className="field"><span>Description</span><input value={description} disabled={!editable||busy} onChange={event=>setDescription(event.target.value)}/></label></div>
    {loading?<p role="status">Loading permission catalogue...</p>:catalogueError?<p className="rbac-message" role="alert">{catalogueError}</p>:<PermissionMatrix groups={groups} value={ids} onChange={setIds} readOnly={!editable||busy} canGrant={permission=>!!me?.role.is_system||!!me?.permissions.includes(`${permission.module}.${permission.action}`)}/>}
    {error&&<p className="rbac-message" role="alert">{error}</p>}<div className="rbac-actions justify-end"><Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" disabled={!editable||busy||loading||!!catalogueError}>{busy?'Saving...':'Save role'}</Button></div>
  </form></Modal>{discardDialog}</>;
}
