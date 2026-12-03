import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api } from '../../lib/api';
import type { JobDetail } from '../../lib/types';
import { date, money } from '../../lib/format';
import { usePermissions } from '../../hooks/usePermissions';
import { BrandLogo } from '../../components/brand-logo';
import { Button } from '../../components/ui/button';

export default function PrintJob() {
  const {id=''}=useParams();const {can}=usePermissions();
  const query=useQuery({queryKey:['job',id],queryFn:()=>api<JobDetail>(`/jobs/${id}`),enabled:can('jobs')});
  if(!can('jobs'))return <p role="alert">You do not have access to this job.</p>;
  if(query.isPending)return <p role="status">Loading job summary…</p>;
  if(query.error||!query.data)return <div role="alert"><p>Unable to load job summary.</p><Button onClick={()=>void query.refetch()}>Retry job summary</Button></div>;
  const job=query.data;
  return <article className="job-print">
    <div className="print-toolbar"><Button variant="outline" asChild><Link to={`/jobs/${id}`}>Back to job</Link></Button><Button onClick={()=>window.print()}><Printer size={16}/>Print summary</Button></div>
    <header className="print-heading"><BrandLogo/><div><p>Job summary</p><h1>{job.job_number}</h1><p>{job.customer_name}</p></div></header>
    <dl className="print-facts">{[['Status',job.status],['PO number',job.po_number],['PO date',date(job.po_date)],['PO value',money(job.po_value)],['Delivery date',date(job.delivery_date)],['Dispatched',date(job.dispatched_at)]].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||'—'}</dd></div>)}</dl>
    <section><h2>Equipment tags</h2><table><thead><tr><th>Tag number</th><th>Description</th><th>Quantity</th><th>Item rate</th></tr></thead><tbody>{job.tags.map(tag=><tr key={tag.id}><td>{tag.tag_number}</td><td>{tag.item_description||'—'}</td><td>{tag.quantity}</td><td>{money(tag.item_rate)}</td></tr>)}</tbody></table>{!job.tags.length&&<p>No tags recorded.</p>}</section>
    <section><h2>Commercial terms</h2><dl className="print-facts">{[['Delivery terms',job.delivery_terms],['Payment terms',job.payment_terms],['Insurance scope',job.insurance_scope],['Penalty clause',job.penalty_clause],['LD',job.ld],['LD terms',job.ld_terms],['Notes',job.notes]].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||'—'}</dd></div>)}</dl></section>
    {can('invoices')&&<section><h2>Invoices</h2><table><thead><tr><th>Invoice number</th><th>Date</th><th>Amount</th><th>Notes</th></tr></thead><tbody>{job.invoices.map(invoice=><tr key={invoice.id}><td>{invoice.invoice_number}</td><td>{date(invoice.invoice_date)}</td><td>{money(invoice.amount)}</td><td>{invoice.notes||'—'}</td></tr>)}</tbody></table>{!job.invoices.length&&<p>No invoices recorded.</p>}</section>}
    <footer>Dolf Industries · Job {job.job_number}</footer>
  </article>;
}
