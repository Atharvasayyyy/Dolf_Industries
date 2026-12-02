import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AccountInvoice, AccountJob } from '../../lib/types';
import AccountsPage from './page';

const mocks = vi.hoisted(() => ({ api: vi.fn(), can: vi.fn() }));
vi.mock('../../lib/api', () => ({ api: mocks.api }));
vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }));
const jobs: AccountJob[] = Array.from({length:25}, (_,index) => ({id:`job-${index}`,job_number:`JOB-${index+1}`,customer_name:index%2 ? 'Client B':'Client A',po_number:`PO-${index}`,po_value:'1000.00',payment_terms:null,invoiced_total:index===0?'250.00':'0.00',invoice_count:index===0?1:0,balance_not_invoiced:index===0?'750.00':'1000.00',status:index%2?'completed':'active',delivery_date:'2026-12-15'}));
const invoices: AccountInvoice[] = [{id:'invoice-1',job_id:'job-0',invoice_number:'INV-1',invoice_date:'2026-12-01',amount:'250.00',job_number:'JOB-1',customer_name:'Client A',notes:'Payment against stage one'}];
function respond(path:string) {
  return Promise.resolve(path==='/accounts/jobs'?jobs:path==='/accounts/invoices'?invoices:{total_po_value:'25000.00',total_invoiced:'250.00',total_not_invoiced:'24750.00'});
}
const clients: QueryClient[] = [];
function renderPage() {
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}}); clients.push(client);
  return render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><QueryClientProvider client={client}><AccountsPage/></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => { mocks.api.mockReset().mockImplementation(respond); mocks.can.mockReset().mockImplementation((module:string,action='view') => module==='accounts'&&action==='view'); });
afterEach(() => {cleanup(); clients.splice(0).forEach(client=>client.clear());});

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
  expect(mocks.api.mock.calls.every(([path])=>['/accounts/jobs','/accounts/invoices','/accounts/summary'].includes(path))).toBe(true);
});

test('job pagination resets when client filters change and invoice filters follow job status', async () => {
  renderPage(); await screen.findByRole('heading',{name:'Workspace financial summary'});
  fireEvent.click(screen.getByRole('tab',{name:'Job finances'}));
  expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(21);
  fireEvent.click(screen.getByRole('button',{name:'Next jobs page'}));
  expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(6);
  fireEvent.change(screen.getByLabelText('Client'),{target:{value:'Client B'}});
  expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  expect(within(screen.getByRole('region',{name:'Job finances'})).getAllByRole('row')).toHaveLength(13);
  fireEvent.click(screen.getByRole('button',{name:'Clear filters'}));
  fireEvent.change(screen.getByLabelText('Job status'),{target:{value:'completed'}});
  fireEvent.click(screen.getByRole('tab',{name:'Invoices'}));
  expect(screen.getByText('No matching invoices')).toBeInTheDocument();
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
