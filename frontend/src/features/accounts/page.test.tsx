import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AccountInvoice, AccountJob } from '../../lib/types';
import AccountsPage from './page';

const mocks = vi.hoisted(() => ({ api: vi.fn(), can: vi.fn(), download:vi.fn() }));
vi.mock('../../lib/api', () => ({ api: mocks.api }));
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }));
vi.mock('../exports/download',()=>({downloadApiFile:mocks.download}));
const jobs: AccountJob[] = Array.from({length:25}, (_,index) => ({id:`job-${index}`,job_number:`JOB-${index+1}`,customer_name:index%2 ? 'Client B':'Client A',po_number:`PO-${index}`,po_value:'1000.00',payment_terms:null,invoiced_total:index===0?'250.00':'0.00',invoice_count:index===0?1:0,balance_not_invoiced:index===0?'750.00':'1000.00',status:index%2?'completed':'active',delivery_date:'2026-12-15'}));
const invoices: AccountInvoice[] = [{id:'invoice-1',job_id:'job-0',invoice_number:'INV-1',invoice_date:'2026-12-01',amount:'250.00',job_number:'JOB-1',customer_name:'Client A',notes:'Payment against stage one'}];
function respond(path:string) {
  const url=new URL(path,'http://local.test'); const params=url.searchParams;
  if(url.pathname==='/accounts/clients')return Promise.resolve({items:[{id:'client-a',name:'Client A'},{id:'client-b',name:'Client B'}],total:2,page:1,page_size:20});
  const selectedJobs=jobs.filter(job=>(!params.get('customer_id')||job.customer_name===(params.get('customer_id')==='client-b'?'Client B':'Client A'))&&(!params.get('status')||job.status===params.get('status')));
  const ids=new Set(selectedJobs.map(job=>job.id));
  const selectedInvoices=invoices.filter(invoice=>ids.has(invoice.job_id));
  if(url.pathname==='/accounts/summary')return Promise.resolve({total_po_value:'25000.00',total_invoiced:'250.00',total_not_invoiced:'24750.00',total_jobs:selectedJobs.length,invoice_count:selectedInvoices.length,active_jobs:13,completed_jobs:12,next_delivery:'2026-12-15',matching_invoice_value:'250.00'});
  const rows=url.pathname==='/accounts/jobs'?selectedJobs:selectedInvoices;
  const page=Number(params.get('page')||1),size=Number(params.get('page_size')||20);
  return Promise.resolve({items:rows.slice((page-1)*size,page*size),total:rows.length,page,page_size:size});
}
const clients: QueryClient[] = [];
function renderPage() {
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}}); clients.push(client);
  return render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><QueryClientProvider client={client}><AccountsPage/></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => { mocks.api.mockReset().mockImplementation(respond); mocks.can.mockReset().mockImplementation((module:string,action='view') => module==='accounts'&&action==='view'); });
afterEach(() => {cleanup(); clients.splice(0).forEach(client=>client.clear());});

test('Accounts exports the server-filtered report instead of building a local CSV',async()=>{
  mocks.can.mockImplementation((module:string)=>module==='accounts');
  mocks.download.mockResolvedValue('accounts.csv');renderPage();
  await screen.findByRole('heading',{name:'Workspace financial summary'});
  fireEvent.change(screen.getByLabelText('Job status'),{target:{value:'active'}});
  const button=screen.getByRole('button',{name:'Export filtered CSV'});
  await waitFor(()=>expect(button).not.toBeDisabled());fireEvent.click(button);
  expect(await screen.findByRole('status')).toHaveTextContent('Financial report download started');
  expect(mocks.download).toHaveBeenCalledWith(expect.stringContaining('/exports/accounts?status=active'),'csv','accounts');
  expect(mocks.download.mock.calls[0][0]).toContain('report=jobs');
});

test('Accounts viewer gets real summary values and read-only invoice details with notes', async () => {
  renderPage(); await screen.findByRole('heading',{name:'Workspace financial summary'});
  const summary=screen.getByRole('region',{name:'Workspace financial totals'});
  expect(within(summary).getByText('25')).toBeInTheDocument();
  expect(within(summary).getByText('\u20b925,000.00')).toBeInTheDocument();
  expect(screen.queryByText('Export filtered CSV')).toBeNull();
  expect(screen.queryByRole('button',{name:/create invoice|edit invoice/i})).toBeNull();
  fireEvent.click(screen.getByRole('tab',{name:'Invoices'}));
  fireEvent.click(screen.getByRole('button',{name:'View invoice INV-1'}));
  const dialog=screen.getByRole('dialog',{name:'Invoice INV-1'});
  expect(within(dialog).getByText('Payment against stage one')).toBeInTheDocument();
  expect(within(dialog).queryByRole('link')).toBeNull(); // No jobs.view permission was granted.
  fireEvent.click(within(dialog).getByRole('button',{name:'Close invoice'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mocks.api.mock.calls.every(([path])=>['/accounts/jobs','/accounts/invoices','/accounts/summary'].includes(path.split('?')[0]))).toBe(true);
});

test('job pagination resets when client filters change and invoice filters follow job status', async () => {
  renderPage(); await screen.findByRole('heading',{name:'Workspace financial summary'});
  fireEvent.click(screen.getByRole('tab',{name:'Job finances'}));
  expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(21);
  fireEvent.click(screen.getByRole('button',{name:'Next jobs page'}));
  await waitFor(()=>expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(6));
  fireEvent.focus(screen.getByRole('combobox',{name:'Client'}));
  fireEvent.click(await screen.findByRole('option',{name:'Client B'}));
  await waitFor(()=>expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(13));
  expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Clear filters'}));
  fireEvent.change(screen.getByLabelText('Job status'),{target:{value:'completed'}});
  fireEvent.click(screen.getByRole('tab',{name:'Invoices'}));
  expect(await screen.findByText('No matching invoices')).toBeInTheDocument();
});

test('loading and query failures are never presented as zero financial totals', async () => {
  mocks.api.mockImplementation(()=>new Promise(()=>{})); const view=renderPage();
  expect(screen.getByRole('status',{name:'Loading Accounts data'})).toBeInTheDocument();
  expect(screen.queryByRole('region',{name:'Workspace financial totals'})).toBeNull();
  view.unmount();
  mocks.api.mockRejectedValue(new Error('Financial service unavailable')); renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('Financial service unavailable');
  expect(screen.queryByRole('region',{name:'Workspace financial totals'})).toBeNull();
  mocks.api.mockImplementation(respond);
  fireEvent.click(screen.getByRole('button',{name:'Retry Accounts data'}));
  expect(await screen.findByRole('heading',{name:'Workspace financial summary'})).toBeInTheDocument();
});
