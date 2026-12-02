import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, RefreshCw, Wallet, FileText, CircleDollarSign, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import type { AccountInvoice, AccountJob, AccountsSummary } from '../../lib/types';
import { date } from '../../lib/format';
import { usePermissions } from '../../hooks/usePermissions';
import { PageHeader } from '../../components/page-header';
import { Button } from '../../components/ui/button';
import { Modal } from '../../components/confirm-dialog';
import { Tabs } from '../../components/tabs';
import { EmptyState } from '../../components/empty-state';
import { TableScroll } from '../../components/table-scroll';
import { Pagination } from '../../components/pagination';
import { StatusBadge } from '../../components/status-badge';
import { csvCell, decimal, emptyFilters, filterAccounts, financialMoney as money, pageOf, paise, totals, type AccountFilters } from './finance';

type Tab = 'overview' | 'jobs' | 'invoices';
export default function AccountsPage() {
  const { can } = usePermissions();
  const [tab, setTab] = useState<Tab>('overview');
  const [filters, setFilters] = useState<AccountFilters>(emptyFilters);
  const [jobPage, setJobPage] = useState(1); const [invoicePage, setInvoicePage] = useState(1); const [deliveryPage, setDeliveryPage] = useState(1);
  const [size, setSize] = useState(20); const [selectedId, setSelectedId] = useState<string | null>(null);
  const jobs = useQuery({ queryKey: ['accounts-jobs'], queryFn: () => api<AccountJob[]>('/accounts/jobs') });
  const invoices = useQuery({ queryKey: ['accounts-invoices'], queryFn: () => api<AccountInvoice[]>('/accounts/invoices') });
  const summary = useQuery({ queryKey: ['accounts-summary'], queryFn: () => api<AccountsSummary>('/accounts/summary') });
  const selected = invoices.data?.find(invoice => invoice.id === selectedId);
  const allJobs = jobs.data ?? []; const allInvoices = invoices.data ?? [];
  const clients = useMemo(() => [...new Set((jobs.data ?? []).map(job => job.customer_name))].sort(), [jobs.data]);
  const filtered = useMemo(() => filterAccounts(jobs.data ?? [], invoices.data ?? [], filters), [jobs.data, invoices.data, filters]);
  const filteredTotals = useMemo(() => totals(filtered.jobs), [filtered.jobs]);
  const invoiceValue = useMemo(() => decimal(filtered.invoices.reduce((sum, invoice) => sum + paise(invoice.amount), 0n)), [filtered.invoices]);
  const deliveries = useMemo(() => filtered.jobs.filter(job => job.delivery_date).sort((a,b) => a.delivery_date!.localeCompare(b.delivery_date!)), [filtered.jobs]);
  const pagedJobs = pageOf(filtered.jobs, jobPage, size); const pagedInvoices = pageOf(filtered.invoices, invoicePage, size); const pagedDeliveries = pageOf(deliveries, deliveryPage, size);
  const pending = jobs.isPending || invoices.isPending || summary.isPending;
  const failures = [jobs.error, invoices.error, summary.error].filter((error): error is Error => Boolean(error));
  const refreshing = jobs.isFetching || invoices.isFetching || summary.isFetching;
  const filteredActive = Object.values(filters).some(Boolean);
  const invalidDates = filters.deliveryFrom && filters.deliveryTo && filters.deliveryFrom > filters.deliveryTo || filters.invoiceFrom && filters.invoiceTo && filters.invoiceFrom > filters.invoiceTo;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const nextDelivery = allJobs.filter(job => job.delivery_date && job.delivery_date >= today && !['completed','cancelled'].includes(job.status)).map(job => job.delivery_date!).sort()[0];
  function refresh() { void jobs.refetch(); void invoices.refetch(); void summary.refetch(); }
  function resetPages() { setJobPage(1); setInvoicePage(1); setDeliveryPage(1); }
  function change<K extends keyof AccountFilters>(key: K, value: AccountFilters[K]) { setFilters(old => ({ ...old, [key]: value })); resetPages(); }
  function changeSize(value: number) { setSize(value); resetPages(); }
  function jobNumber(job: { id: string; job_number: string }) { return can('jobs') ? <Link className="text-link" to={`/jobs/${job.id}`}>{job.job_number}</Link> : <strong>{job.job_number}</strong>; }
  function downloadReport() {
    const rows: (string | number | null)[][] = tab === 'invoices'
      ? [['Invoice number','Invoice date','Job number','Client','Amount (INR)','Notes'], ...filtered.invoices.map(invoice => [invoice.invoice_number,invoice.invoice_date,invoice.job_number,invoice.customer_name,invoice.amount,invoice.notes])]
      : [['Job number','Client','PO number','PO value (INR)','Invoiced (INR)','Uninvoiced (INR)','Status','Delivery date'], ...filtered.jobs.map(job => [job.job_number,job.customer_name,job.po_number,job.po_value,job.invoiced_total,job.balance_not_invoiced,job.status,job.delivery_date])];
    const blob = new Blob(['\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `accounts-${tab === 'invoices' ? 'invoices' : 'jobs'}-${today}.csv`; link.click(); URL.revokeObjectURL(url);
  }
  const canExport = tab === 'invoices' ? can('invoices','export') : can('jobs','export');
  const activeSelectedJob = selected ? allJobs.find(job => job.id === selected.job_id) : undefined;
  return <div className="accounts-workspace">
    <PageHeader title="Accounts" subtitle="Your orders, invoices and financial position at a glance.">
      <span className="soft-label">Read-only workspace</span>
      {canExport && <Button variant="outline" disabled={pending || failures.length > 0 || !!invalidDates} onClick={downloadReport}><Download size={16}/>Export filtered CSV</Button>}
      <Button variant="outline" disabled={refreshing} onClick={refresh}><RefreshCw size={16}/>{refreshing ? 'Refreshing...' : 'Refresh'}</Button>
    </PageHeader>
    <Tabs value={tab} onChange={setTab} items={[{ value: 'overview', label: 'Overview' }, { value: 'jobs', label: 'Job finances' }, { value: 'invoices', label: 'Invoices' }]} label="Accounts sections"/>
    {failures.length > 0 ? <div className="empty-state" role="alert"><h2>Unable to load complete financial data</h2><p>{[...new Set(failures.map(error => error.message))].join(' ')}</p><Button onClick={refresh}>Retry Accounts data</Button></div> : pending ? <div role="status" aria-label="Loading Accounts data" className="space-y-4"><div className="skeleton h-24 rounded-xl"/><div className="skeleton h-64 rounded-xl"/><span className="sr-only">Loading financial records...</span></div> : <>
      {tab === 'overview' && <section aria-label="Workspace financial totals" className="accounts-overview mb-5"><div className="card-title-row mb-4"><h2>Workspace financial summary</h2><span className="muted text-sm">All jobs and recorded invoices</span></div><div className="accounts-financial-grid">
        {[
          { name:'Total PO value', value:money(summary.data!.total_po_value), icon:Wallet, note:'Purchase order commitments' },
          { name:'Total invoice value', value:money(summary.data!.total_invoiced), icon:FileText, note:'Recorded in the invoice ledger' },
          { name:'Remaining uninvoiced', value:money(summary.data!.total_not_invoiced), icon:CircleDollarSign, note:'Order value yet to be invoiced' },
          { name:'Invoice count', value:allInvoices.length, icon:ReceiptText, note:'Existing invoice records' },
        ].map(({name,value,icon:Icon,note},index) => <div className={`kpi-card accounts-financial-card ${index===0?'accounts-financial-featured':''}`} key={name}><span className="accounts-card-label">{name}<span className="accounts-card-icon"><Icon size={18} aria-hidden="true"/></span></span><strong>{value}</strong><span className="accounts-card-note">{note}</span></div>)}
      </div><dl className="accounts-job-strip">
        {[['Total jobs',allJobs.length],['Active jobs',allJobs.filter(job => job.status === 'active').length],['Completed jobs',allJobs.filter(job => job.status === 'completed').length],['Next delivery',nextDelivery ? date(nextDelivery) : 'Not scheduled']].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl></section>}
      <section className="panel section-card mb-5 accounts-filters" aria-label="Accounts filters"><div className="card-title-row mb-4"><h2>Filter financial records</h2><div className="accounts-filter-actions"><span className="soft-label">{filtered.jobs.length} jobs / {filtered.invoices.length} invoices</span><Button variant="ghost" size="sm" disabled={!filteredActive} onClick={() => { setFilters(emptyFilters); resetPages(); }}>Clear filters</Button></div></div><div className="accounts-filter-grid">
        <label className="field"><span>Job / PO / invoice search</span><input type="search" value={filters.search} placeholder="Job, client, invoice or notes" onChange={event => change('search',event.target.value)}/></label>
        <label className="field"><span>Client</span><select value={filters.client} onChange={event => change('client',event.target.value)}><option value="">All clients</option>{clients.map(client => <option key={client} value={client}>{client}</option>)}</select></label>
        <label className="field"><span>Job status</span><select value={filters.status} onChange={event => change('status',event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="hold">On hold</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
        <label className="field"><span>Delivery from</span><input type="date" value={filters.deliveryFrom} max={filters.deliveryTo || undefined} onChange={event => change('deliveryFrom',event.target.value)}/></label>
        <label className="field"><span>Delivery to</span><input type="date" value={filters.deliveryTo} min={filters.deliveryFrom || undefined} onChange={event => change('deliveryTo',event.target.value)}/></label>
        <label className="field"><span>Invoice date from</span><input type="date" value={filters.invoiceFrom} max={filters.invoiceTo || undefined} onChange={event => change('invoiceFrom',event.target.value)}/></label>
        <label className="field"><span>Invoice date to</span><input type="date" value={filters.invoiceTo} min={filters.invoiceFrom || undefined} onChange={event => change('invoiceTo',event.target.value)}/></label>
      </div>{invalidDates && <p className="field-error mt-3" role="alert">A date range must end on or after its start date.</p>}<p className="muted text-xs mt-4">Invoice dates select jobs with matching invoices. Job balances always include all recorded invoices for each selected job.</p></section>
      <section className="panel section-card mb-5" aria-label="Filtered financial summary"><div className="card-title-row mb-4"><h2>{filteredActive ? 'Filtered financial summary' : 'Current financial summary'}</h2><span className="muted text-sm">{filtered.jobs.length} matching jobs</span></div><dl className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">{[['PO value',filteredTotals.po],['Lifetime invoiced',filteredTotals.invoiced],['Remaining uninvoiced',filteredTotals.remaining],['Matching invoice value',invoiceValue]].map(([name,value]) => <div key={name}><dt className="muted text-sm">{name}</dt><dd className="font-semibold text-lg mt-2">{money(value)}</dd></div>)}</dl></section>
      {tab === 'overview' && <section className="panel section-card"><div className="card-title-row mb-4"><div><h2>Delivery schedule</h2><p className="muted">Scheduled delivery dates for matching jobs</p></div><Button variant="outline" size="sm" onClick={() => setTab('jobs')}>View job finances</Button></div><TableScroll label="Delivery schedule"><table><thead><tr><th scope="col">Job number</th><th scope="col">Client</th><th scope="col">Delivery date</th><th scope="col">PO value</th><th scope="col">Uninvoiced</th><th scope="col">Status</th></tr></thead><tbody>{pagedDeliveries.rows.map(job => <tr key={job.id}><td>{jobNumber(job)}</td><td>{job.customer_name}</td><td>{date(job.delivery_date)}</td><td>{money(job.po_value)}</td><td>{money(job.balance_not_invoiced)}</td><td><StatusBadge status={job.status}/></td></tr>)}</tbody></table></TableScroll>{!deliveries.length && <EmptyState title="No scheduled deliveries" description="No jobs with delivery dates match these filters."/>}<Pagination total={deliveries.length} page={deliveryPage} size={size} onPage={setDeliveryPage} onSize={changeSize} label="Deliveries"/></section>}
      {tab === 'jobs' && <section className="panel section-card" aria-label="Job financial records"><TableScroll label="Job finances"><table><thead><tr><th scope="col">Job number</th><th scope="col">Client</th><th scope="col">PO number</th><th scope="col">PO value</th><th scope="col">Total invoiced</th><th scope="col">Remaining uninvoiced</th><th scope="col">Status</th><th scope="col">Delivery date</th></tr></thead><tbody>{pagedJobs.rows.map(job => <tr key={job.id}><td>{jobNumber(job)}</td><td>{job.customer_name}</td><td>{job.po_number || '-'}</td><td>{money(job.po_value)}</td><td>{money(job.invoiced_total)}</td><td>{money(job.balance_not_invoiced)}</td><td><StatusBadge status={job.status}/></td><td>{date(job.delivery_date)}</td></tr>)}</tbody></table></TableScroll>{!filtered.jobs.length && <EmptyState title="No matching jobs" description="Try clearing the filters to see all financial records."/>}<Pagination total={filtered.jobs.length} page={jobPage} size={size} onPage={setJobPage} onSize={changeSize} label="Jobs"/></section>}
      {tab === 'invoices' && <section className="panel section-card" aria-label="Invoice records"><p className="muted text-sm mb-4">Invoices are maintained through the existing Admin job workflow. Accounts provides visibility without editing the ledger.</p><TableScroll label="Invoices"><table><thead><tr><th scope="col">Invoice number</th><th scope="col">Invoice date</th><th scope="col">Job number</th><th scope="col">Client</th><th scope="col">Invoice amount</th><th scope="col">Notes</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{pagedInvoices.rows.map(invoice => <tr key={invoice.id}><td><button className="text-link" onClick={() => setSelectedId(invoice.id)}>{invoice.invoice_number}</button></td><td>{date(invoice.invoice_date)}</td><td>{jobNumber({ id: invoice.job_id, job_number: invoice.job_number })}</td><td>{invoice.customer_name}</td><td>{money(invoice.amount)}</td><td className="whitespace-pre-wrap">{invoice.notes || '-'}</td><td><Button variant="ghost" size="sm" aria-label={`View invoice ${invoice.invoice_number}`} onClick={() => setSelectedId(invoice.id)}><Eye size={16}/></Button></td></tr>)}</tbody></table></TableScroll>{!filtered.invoices.length && <EmptyState title="No matching invoices" description="Try adjusting invoice dates, job status or client filters."/>}<Pagination total={filtered.invoices.length} page={invoicePage} size={size} onPage={setInvoicePage} onSize={changeSize} label="Invoices"/></section>}
    </>}
    {selected && <Modal title={`Invoice ${selected.invoice_number}`} description={`${selected.job_number} / ${selected.customer_name}`} open onClose={() => setSelectedId(null)}><dl className="form-grid mt-6"><div><dt className="muted text-sm">Invoice date</dt><dd className="font-semibold mt-1">{date(selected.invoice_date)}</dd></div><div><dt className="muted text-sm">Amount</dt><dd className="font-semibold mt-1">{money(selected.amount)}</dd></div><div><dt className="muted text-sm">Job number</dt><dd className="mt-1">{jobNumber({ id: selected.job_id, job_number: selected.job_number })}</dd></div><div><dt className="muted text-sm">Client</dt><dd className="font-semibold mt-1">{selected.customer_name}</dd></div>{activeSelectedJob && <><div><dt className="muted text-sm">Job status</dt><dd className="mt-1"><StatusBadge status={activeSelectedJob.status}/></dd></div><div><dt className="muted text-sm">Delivery date</dt><dd className="mt-1">{date(activeSelectedJob.delivery_date)}</dd></div></>}<div className="col-span-full"><dt className="muted text-sm">Notes</dt><dd className="whitespace-pre-wrap mt-2">{selected.notes || 'No notes recorded.'}</dd></div></dl><div className="flex justify-end mt-6"><Button variant="outline" onClick={() => setSelectedId(null)}>Close invoice</Button></div></Modal>}
  </div>;
}
