import { Link } from 'react-router-dom';
import type { DashboardJob } from '../../lib/types';
import { financialMoney, paise } from '../accounts/finance';
import { EmptyState } from '../../components/empty-state';

type OrderValueJob = Pick<DashboardJob, 'id' | 'job_number' | 'customer_name' | 'po_value'>;
const axisMoney = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:1});
export function OrderValues({ jobs, canOpenJobs, listHref }: {jobs: OrderValueJob[];canOpenJobs:boolean;listHref:string}) {
  const orders=[...jobs].sort((a,b)=>{const left=paise(a.po_value),right=paise(b.po_value);return left===right?0:left>right?-1:1;}).slice(0,10);
  const maximum=orders.length?paise(orders[0].po_value):0n;
  return <section className="chart-card min-w-0 order-values-card" aria-label="Job-wise order values">
    <div className="card-title-row order-values-heading"><div><h2>Job-wise order values</h2><p className="muted">{orders.length ? `${orders.length} largest matching ${orders.length===1?'order':'orders'}` : 'Purchase order comparison'} / INR</p></div><Link className="text-link" to={listHref}>View all jobs</Link></div>
    {!orders.length?<EmptyState title="No order values to display" description="Matching jobs will appear here with their purchase order values."/>:<>
      <ol className="order-value-list" aria-label="Orders ranked by PO value">
        {orders.map((job,index)=>{
          const width=maximum>0n?Number(paise(job.po_value)*10000n/maximum)/100:0;
          return <li key={job.id} className="order-value-row">
            <div className="order-value-label"><span className="order-value-identity"><span className="order-value-rank" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>{canOpenJobs?<Link to={`/jobs/${job.id}`} title={`${job.job_number} - ${job.customer_name}`}>{job.job_number}</Link>:<span title={job.customer_name}>{job.job_number}</span>}</span><strong>{financialMoney(job.po_value)}</strong></div>
            <div className="order-value-track" aria-hidden="true"><span className={index===0?'order-value-fill order-value-leading':'order-value-fill'} style={{width:`${width}%`}}/></div>
          </li>;
        })}
      </ol>
      {maximum>0n&&<div className="order-value-axis" aria-hidden="true">{[0,.25,.5,.75,1].map(part=><span key={part}>{axisMoney.format(Number(maximum)/100*part)}</span>)}</div>}
      <div className="order-value-caption"><span><i aria-hidden="true"/>PO value (INR)</span><span>{maximum>0n?'Compared with the largest order':'All displayed PO values are zero'}</span></div>
    </>}
  </section>;
}
