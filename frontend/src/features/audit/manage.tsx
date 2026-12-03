import { useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import type { Audit } from '../../lib/types';
import { useList } from '../../hooks/useList';
import { usePermissions } from '../../hooks/usePermissions';
import { date } from '../../lib/format';
import { PageHeader } from '../../components/page-header';
import { DataTable, FilterBar } from '../../components/data-table';
import { Modal } from '../../components/confirm-dialog';
import { Button } from '../../components/ui/button';
import '../roles/rbac-admin.css';

const column=createColumnHelper<Audit>();
export default function AuditManagement(){
  const {can}=usePermissions();const [table,setTable]=useState('');const [selected,setSelected]=useState<Audit|null>(null);
  const list=useList<Audit>('/audit-logs',{table},{enabled:can('audit')});
  const columns=useMemo(()=>[
    column.accessor('created_at',{header:'Time',cell:cell=>date(cell.getValue(),true)}),
    column.accessor('action',{header:'Action',cell:cell=><strong>{cell.getValue().replaceAll('_',' ')}</strong>}),
    column.accessor('table_name',{header:'Record type'}),
    column.accessor('record_id',{header:'Target',cell:cell=><span title={cell.getValue()}>{cell.getValue().slice(0,8)}…</span>}),
    column.accessor('actor_id',{header:'Actor',cell:cell=><span title={cell.getValue()??'System'}>{cell.getValue()?.slice(0,8)??'System'}</span>}),
    column.display({id:'details',header:'Details',cell:cell=><Button variant="outline" size="sm" aria-label={`View audit change ${cell.row.original.id}`} onClick={()=>setSelected(cell.row.original)}>View change</Button>}),
  ],[]);
  if(!can('audit'))return <div className="empty-state"><h1>403 · Access restricted</h1><p>Audit view permission is required.</p></div>;
  return <><PageHeader title="Audit log" subtitle="Who changed what, with the original and updated values"/><FilterBar placeholder="Search audit records" total={list.data?.total} recordLabel="audit records" search={list.search} onSearch={list.setSearch}><select aria-label="Filter audit record type" value={table} onChange={event=>{setTable(event.target.value);list.setPage(1);}}><option value="">All record types</option>{['roles','role_permissions','profiles','jobs','invoices','attachments'].map(name=><option key={name} value={name}>{name.replaceAll('_',' ')}</option>)}</select></FilterBar><DataTable columns={columns} data={list.data} search={list.search} onClearSearch={()=>list.setSearch('')} pageSize={list.pageSize} setPageSize={list.setPageSize} refreshing={list.isFetching} loading={list.loading} error={list.error} retry={list.retry} page={list.page} setPage={list.setPage} sort={list.sort} setSort={list.setSort}/>
    {selected&&<Modal title="Audit change" description={`${selected.action.replaceAll('_',' ')} · ${date(selected.created_at,true)}`} open onClose={()=>setSelected(null)}><dl className="form-grid mt-6"><div><dt className="muted text-xs">Actor</dt><dd className="break-all mt-1">{selected.actor_id??'System'}</dd></div><div><dt className="muted text-xs">Target</dt><dd className="break-all mt-1">{selected.table_name} / {selected.record_id}</dd></div></dl><div className="form-grid mt-5"><section><h3 className="mb-2">Before</h3><pre className="rbac-audit-diff">{selected.before_data?JSON.stringify(selected.before_data,null,2):'No previous values'}</pre></section><section><h3 className="mb-2">After</h3><pre className="rbac-audit-diff">{selected.after_data?JSON.stringify(selected.after_data,null,2):'No remaining values'}</pre></section></div><div className="rbac-actions justify-end mt-6"><Button variant="outline" onClick={()=>setSelected(null)}>Close change</Button></div></Modal>}
  </>;
}
