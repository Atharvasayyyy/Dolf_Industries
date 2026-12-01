import { Link, useSearchParams } from 'react-router-dom';
import { useMemo } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useList } from '../../hooks/useList';
import type { Job } from '../../lib/types';
import { date, money } from '../../lib/format';
import { PageHeader } from '../../components/page-header';
import { DataTable, FilterBar } from '../../components/data-table';
import { StatusBadge } from '../../components/status-badge';
import { Button } from '../../components/ui/button';
import { Can } from '../../components/can';
const h = createColumnHelper<Job>();
export default function Jobs() {
  const [searchParams] = useSearchParams();
  const filters = { status: searchParams.get('status') ?? '', delayed: searchParams.get('delayed') ?? '', due_this_month: searchParams.get('due_this_month') ?? '', due_next_month: searchParams.get('due_next_month') ?? '' };
  const list = useList<Job>('/jobs', filters);
  const columns = useMemo(() => [h.accessor('job_number', { header:'Job number', cell: (x) => <Link className="text-link font-semibold" to={`/jobs/${x.row.original.id}`}>{x.getValue()} <ArrowUpRight size={13}/></Link> }), h.accessor('customer_name', { header:'Customer' }), h.accessor('po_number', { header:'PO number', cell:(x) => x.getValue() || '—' }), h.accessor('delivery_date', { header:'Delivery date', cell:(x) => date(x.getValue()) }), h.accessor('po_value', { header:'Order value', cell:(x) => money(x.getValue()) }), h.display({ id:'status', header:'Status', cell:(x) => <StatusBadge status={x.row.original.delayed ? 'delayed' : x.row.original.status}/> })], []);
  return <><PageHeader title="Jobs" subtitle="Every order, tag and commitment in one connected record"><Can module="jobs" action="create"><Button asChild><Link to="/jobs/new"><Plus size={17}/>Create job</Link></Button></Can></PageHeader><FilterBar search={list.search} onSearch={list.setSearch}><select aria-label="Filter by status" value={filters.status} onChange={(e) => window.location.assign(`/jobs?status=${e.target.value}`)}><option value="">All statuses</option><option value="active">Active</option><option value="hold">On hold</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>{filters.delayed && <span className="badge badge-delayed">Delayed only</span>}</FilterBar><DataTable columns={columns} data={list.data} loading={list.loading} error={list.error as Error | null} retry={list.retry} page={list.page} setPage={list.setPage} sort={list.sort} setSort={list.setSort} emptyAction={<Can module="jobs" action="create"><Button asChild><Link to="/jobs/new">Create your first job</Link></Button></Can>}/></>;
}
