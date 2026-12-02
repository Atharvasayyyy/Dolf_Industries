import { JobDocuments } from '../../components/job-documents';
import { Tabs } from '../../components/tabs';
import { EmptyState } from '../../components/empty-state';
import { TableScroll } from '../../components/table-scroll';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit3, Send, RotateCcw, Plus } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '../../lib/api';
import type { Audit, JobDetail as Detail } from '../../lib/types';
import { date, money } from '../../lib/format';
import { PageHeader } from '../../components/page-header';
import { StatusBadge } from '../../components/status-badge';
import { Button } from '../../components/ui/button';

export default function JobDetail() {
  const { id = '' } = useParams(); const navigate = useNavigate(); const client = useQueryClient();
  const [tab, setTab] = useState('overview'); const [busy, setBusy] = useState(false); const [status, setStatus] = useState('');
  const [invoice, setInvoice] = useState({ invoice_number: '', invoice_date: new Date().toISOString().slice(0, 10), amount: '', notes: '' });
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api<Detail>(`/jobs/${id}`) });
  const hist = useQuery({ queryKey: ['history', id], queryFn: () => api<{ items: Audit[] }>(`/jobs/${id}/history`) });
  if (q.isPending) return <div className="skeleton h-80 rounded-xl" />;
  if (q.error || !q.data) return <div className="empty-state"><h2>Job not found</h2><Link to="/jobs">Back to jobs</Link></div>;
  const job = q.data;
  async function action(path: string, body?: unknown) { setBusy(true); try { await send(path, 'POST', body); await client.invalidateQueries({ queryKey: ['job', id] }); } finally { setBusy(false); } }
  async function addInvoice() { if (!invoice.invoice_number || !invoice.invoice_date || Number(invoice.amount) < 0) return; await send(`/jobs/${id}/invoices`, 'POST', { ...invoice, amount: Number(invoice.amount) }); setInvoice({ invoice_number: '', invoice_date: new Date().toISOString().slice(0, 10), amount: '', notes: '' }); await client.invalidateQueries({ queryKey: ['job', id] }); }
  async function updateStatus() { if (!status) return; await action(`/jobs/${id}/status`, { status }); setStatus(''); }
  return <><PageHeader title={job.job_number} subtitle={`${job.customer_name} · created ${date(job.created_at)}`}><Button variant="outline" onClick={() => navigate('/jobs')}><ArrowLeft size={15} />Jobs</Button>{job.status !== 'completed' && job.status !== 'cancelled' && <Button variant="outline" onClick={() => navigate(`/jobs/${id}/edit`)}><Edit3 size={15} />Edit</Button>}{!job.dispatched_at && <Button onClick={() => void action(`/jobs/${id}/dispatch`)} disabled={busy}><Send size={15} />Dispatch</Button>}{(job.status === 'completed' || job.status === 'cancelled') && <Button variant="outline" onClick={() => void action(`/jobs/${id}/status`, { status: 'active', reopen: true })}><RotateCcw size={15} />Reopen</Button>}</PageHeader>
    <div className="panel"><Tabs value={tab} onChange={setTab} items={['overview', 'tags', 'commercial', 'invoices', 'documents', 'history'].map(value => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} label="Job sections"/>
      {tab === 'overview' && <div className="p-6 grid sm:grid-cols-2 gap-6"><div><p className="eyebrow">STATUS</p><div className="flex items-center gap-3"><StatusBadge status={job.delayed ? 'delayed' : job.status} /><select aria-label="Change job status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Change status</option><option value="active">Active</option><option value="hold">On hold</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>{status && <Button size="sm" onClick={() => void updateStatus()} disabled={busy}>Save</Button>}</div></div><div><p className="eyebrow">CUSTOMER</p><strong>{job.customer_name}</strong></div><div><p className="eyebrow">PO NUMBER</p><strong>{job.po_number || '—'}</strong></div><div><p className="eyebrow">ORDER VALUE</p><strong>{money(job.po_value)}</strong></div><div><p className="eyebrow">DELIVERY DATE</p><strong>{date(job.delivery_date)}</strong></div><div><p className="eyebrow">DISPATCHED</p><strong>{date(job.dispatched_at, true)}</strong></div></div>}
      {tab === 'tags' && <div className="p-5"><TableScroll><table><thead><tr><th>Tag number</th><th>Description</th><th>Quantity</th><th>Rate</th></tr></thead><tbody>{job.tags.map((t) => <tr key={t.id}><td className="font-semibold">{t.tag_number}</td><td>{t.item_description || '—'}</td><td>{t.quantity}</td><td>{money(t.item_rate)}</td></tr>)}</tbody></table></TableScroll>{!job.tags.length && <EmptyState title="No tags added." description="Adjust your selection or add a record to get started."/>}</div>}
      {tab === 'commercial' && <div className="p-6 grid sm:grid-cols-2 gap-5 text-sm">{[['Delivery terms', job.delivery_terms], ['Payment terms', job.payment_terms], ['Insurance scope', job.insurance_scope], ['Penalty clause', job.penalty_clause], ['LD', job.ld], ['LD terms', job.ld_terms]].map(([k, v]) => <div key={k as string}><p className="eyebrow">{k as string}</p><p>{v || '—'}</p></div>)}</div>}
      {tab === 'invoices' && <div className="p-5"><div className="panel section-card mb-5"><h3 className="font-semibold">Add invoice</h3><div className="form-grid mt-3"><label className="field"><span>Invoice number *</span><input value={invoice.invoice_number} onChange={(e) => setInvoice({ ...invoice, invoice_number: e.target.value })} /></label><label className="field"><span>Invoice date *</span><input type="date" value={invoice.invoice_date} onChange={(e) => setInvoice({ ...invoice, invoice_date: e.target.value })} /></label><label className="field"><span>Amount *</span><input type="number" min="0" step="0.01" value={invoice.amount} onChange={(e) => setInvoice({ ...invoice, amount: e.target.value })} /></label><label className="field"><span>Notes</span><input value={invoice.notes} onChange={(e) => setInvoice({ ...invoice, notes: e.target.value })} /></label></div><Button className="mt-4" onClick={() => void addInvoice()} disabled={busy || !invoice.invoice_number || !invoice.amount}><Plus size={15} />Add invoice</Button></div><TableScroll><table><thead><tr><th>Invoice number</th><th>Date</th><th>Amount</th><th>Notes</th></tr></thead><tbody>{job.invoices.map((i) => <tr key={i.id}><td>{i.invoice_number}</td><td>{date(i.invoice_date)}</td><td>{money(i.amount)}</td><td>{i.notes || '—'}</td></tr>)}</tbody></table></TableScroll>{!job.invoices.length && <EmptyState title="No invoices added." description="Adjust your selection or add a record to get started."/>}</div>}
      {tab === 'documents' && <div className="p-5"><JobDocuments jobId={id} jobNumber={job.job_number}/></div>}
      {tab === 'history' && <div className="p-6 space-y-4">{hist.data?.items?.map((a) => <div className="border-l-2 border-red-500 pl-4" key={a.id}><strong>{a.action.replaceAll('_', ' ')}</strong><p className="muted text-xs mt-1">{date(a.created_at, true)}</p>{a.before_data && <pre className="text-xs mt-2 whitespace-pre-wrap">{JSON.stringify({ before: a.before_data, after: a.after_data }, null, 2)}</pre>}</div>)}</div>}
    </div></>;
}
