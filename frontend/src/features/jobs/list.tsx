import { Link, useSearchParams } from 'react-router-dom';
import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useList } from '../../hooks/useList';
import type { Job, Page } from '../../lib/types';
import { date, money } from '../../lib/format';
import { PageHeader } from '../../components/page-header';
import { DataTable, FilterBar } from '../../components/data-table';
import { StatusBadge } from '../../components/status-badge';
import { Button } from '../../components/ui/button';
import { Can } from '../../components/can';
const h = createColumnHelper<Job>();
export default function Jobs() {
  const [searchParams, setSearchParams] = useSearchParams();
  const stages = [{ name: 'Active orders', status: 'active', className: 'stage-blue' }, { name: 'On hold', status: 'hold', className: 'stage-amber' }, { name: 'Completed', status: 'completed', className: 'stage-green' }, { name: 'Cancelled', status: 'cancelled', className: 'stage-rose' }];
  const counts = useQueries({ queries: stages.map(stage => ({ queryKey: ['job-status-count', stage.status], queryFn: () => api<Page<Job>>(`/jobs?status=${stage.status}&page_size=1`), staleTime: 30000 })) });
  const filters = { status: searchParams.get('status') ?? '', delayed: searchParams.get('delayed') ?? '', due_this_month: searchParams.get('due_this_month') ?? '', due_next_month: searchParams.get('due_next_month') ?? '' };
  const list = useList<Job>('/jobs', filters);
  function changeStatus(status: string) { setSearchParams(current => { const next = new URLSearchParams(current); if (status) next.set('status', status); else next.delete('status'); return next; }); list.setPage(1); }
  const columns = useMemo(() => [h.accessor('job_number', { header:'Job number', cell: (x) => <Link className="text-link font-semibold" to={`/jobs/${x.row.original.id}`}>{x.getValue()} <ArrowUpRight size={13}/></Link> }), h.accessor('customer_name', { header:'Customer' }), h.accessor('po_number', { header:'PO number', cell:(x) => x.getValue() || '—' }), h.accessor('delivery_date', { header:'Delivery date', cell:(x) => date(x.getValue()) }), h.accessor('po_value', { header:'Order value', cell:(x) => money(x.getValue()) }), h.display({ id:'status', header:'Status', cell:(x) => <StatusBadge status={x.row.original.delayed ? 'delayed' : x.row.original.status}/> })], []);
  return <><PageHeader title="Order workspace" subtitle="Every order, tag and commitment in one connected record"><Can module="jobs" action="create"><Button asChild><Link to="/jobs/new"><Plus size={17}/>Create job</Link></Button></Can></PageHeader><div className="order-stage-grid">{stages.map((stage, i) => <button key={stage.status} className={`order-stage ${stage.className} ${filters.status === stage.status ? 'stage-selected' : ''}`} aria-pressed={filters.status === stage.status} onClick={() => { changeStatus(filters.status === stage.status ? '' : stage.status); }}><span>{stage.name}<span className="stage-indicator"/></span><div><strong>{counts[i].data?.total ?? '-'}</strong><small>orders in your workspace</small></div></button>)}</div><FilterBar placeholder="Search Job Number, tag or PO" total={list.data?.total} recordLabel="jobs" search={list.search} onSearch={list.setSearch}><select aria-label="Filter by status" value={filters.status} onChange={(e) => { changeStatus(e.target.value); }}><option value="">All statuses</option><option value="active">Active</option><option value="hold">On hold</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>{Object.values(filters).some(Boolean) && <Button variant="ghost" size="sm" onClick={()=>{setSearchParams({});list.setSearch('');list.setPage(1);}}>Clear filters</Button>}{filters.delayed && <span className="badge badge-delayed">Delayed only</span>}</FilterBar><DataTable columns={columns} data={list.data} search={list.search} onClearSearch={()=>list.setSearch('')} pageSize={list.pageSize} setPageSize={list.setPageSize} refreshing={list.isFetching} loading={list.loading} error={list.error as Error | null} retry={list.retry} page={list.page} setPage={list.setPage} sort={list.sort} setSort={list.setSort} emptyAction={<Can module="jobs" action="create"><Button asChild><Link to="/jobs/new">Create your first job</Link></Button></Can>}/></>;
}
