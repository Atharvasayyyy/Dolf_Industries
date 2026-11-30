import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload, Trash2 } from 'lucide-react';
import { api, send } from '../lib/api';
import type { Attachment } from '../lib/types';
import { Button } from './ui/button';
import { usePermissions } from '../hooks/usePermissions';

export function AttachmentPanel({ entityType, entityId, jobId }: { entityType: string; entityId: string; jobId?: string }) {
  const { can } = usePermissions(); const client = useQueryClient();
  const query = useQuery({ queryKey: ['attachments', entityType, entityId], queryFn: () => api<Attachment[]>(`/attachments?entity_type=${encodeURIComponent(entityType)}&entity_id=${entityId}`), enabled: can('attachments') });
  if (!can('attachments')) return null;
  async function upload(file: File) { const response = await send<{ attachment: Attachment; signed_url: string }>('/attachments/request', 'POST', { entity_type: entityType, entity_id: entityId, job_id: jobId, file_name: file.name, content_type: file.type, size_bytes: file.size }); await fetch(response.signed_url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }); await client.invalidateQueries({ queryKey: ['attachments', entityType, entityId] }); }
  return <section className="panel p-5"><div className="flex items-center justify-between"><div><h3>Files</h3><p className="muted text-xs mt-1">Private drawings, certificates and reports</p></div>{can('attachments','create')&&<label className="btn btn-outline"><Upload size={15}/>Upload<input className="sr-only" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" onChange={(e)=>{const file=e.target.files?.[0];if(file)void upload(file)}}/></label>}</div><div className="mt-4 space-y-2">{query.data?.map(file=><div className="flex items-center justify-between border border-[var(--line)] rounded-lg p-3" key={file.id}><span className="flex items-center gap-2 text-sm"><FileText size={16}/>{file.file_name}</span>{can('attachments','delete')&&<Button variant="ghost" aria-label={`Delete ${file.file_name}`} onClick={()=>void send(`/attachments/${file.id}`,'DELETE').then(()=>client.invalidateQueries({queryKey:['attachments',entityType,entityId]}))}><Trash2 size={15}/></Button>}</div>)}</div></section>;
}
