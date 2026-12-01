import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import type { Notification } from '../../lib/types';
import { date } from '../../lib/format';
import { PageHeader } from '../../components/page-header';
import { Button } from '../../components/ui/button';

export default function Notifications(){
  const query=useQuery({queryKey:['notifications'],queryFn:()=>api<Notification[]>('/notifications')});
  if(query.error)return <div className="empty-state"><h2>Unable to load notifications</h2><p>{query.error.message}</p><Button onClick={()=>void query.refetch()}>Retry</Button></div>;
  const rows=query.data??[];
  return <><PageHeader title="Notifications" subtitle="Delayed and upcoming job alerts"><Button variant="outline" onClick={()=>void query.refetch()}><RefreshCw size={15}/>Refresh</Button></PageHeader><div className="panel p-5"><div className="space-y-3">{query.isPending?<div className="skeleton h-24 rounded"/>:rows.length===0?<p className="muted">No active notifications.</p>:rows.map(n=><Link to={n.href} className="block border border-[var(--line)] rounded-xl p-4 hover:bg-[var(--surface-2)]" key={n.id}><div className="flex gap-3"><span className={`p-2 rounded-lg ${n.kind==='delayed'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{n.kind==='delayed'?<AlertTriangle size={18}/>:<CalendarClock size={18}/>}</span><div className="min-w-0 flex-1"><div className="flex justify-between gap-3"><strong>{n.title}</strong><time className="muted text-xs">{date(n.created_at)}</time></div><p className="mt-1">{n.message}</p><p className="muted text-sm mt-1">{n.job_number??'System'}{n.customer_name?` · ${n.customer_name}`:''}{n.delivery_date?` · Delivery ${date(n.delivery_date)}`:''}</p></div></div></Link>)}</div></div></>;
}
