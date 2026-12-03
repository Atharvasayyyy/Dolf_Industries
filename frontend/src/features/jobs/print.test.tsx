import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import PrintJob from './print';

const mocks=vi.hoisted(()=>({api:vi.fn(),invoiceAccess:false,jobAccess:true}));
vi.mock('../../lib/api',()=>({api:mocks.api}));
vi.mock('../../hooks/usePermissions',()=>({usePermissions:()=>({can:(module:string)=>module==='jobs'?mocks.jobAccess:mocks.invoiceAccess})}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());vi.restoreAllMocks();mocks.invoiceAccess=false;mocks.jobAccess=true;});
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/jobs/record-id/print']}><Routes><Route path="jobs/:id/print" element={<PrintJob/>}/></Routes></MemoryRouter></QueryClientProvider>);}

test('print summary uses the existing job API, hides unauthorized invoice sections and has no navigation chrome',async()=>{
  mocks.api.mockResolvedValue({job_number:'101/26-27',customer_name:'Client',status:'active',po_number:'PO/9',po_value:'100.00',po_date:null,delivery_date:null,dispatched_at:null,tags:[{id:'tag',tag_number:'T/1',quantity:'1',item_rate:'10.00'}],invoices:[{id:'invoice',invoice_number:'INV/1',amount:'20.00',invoice_date:'2026-12-01'}]});
  const print=vi.spyOn(window,'print').mockImplementation(()=>{});open();
  expect(await screen.findByRole('heading',{name:'101/26-27'})).toBeInTheDocument();
  expect(screen.getByText('T/1')).toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Invoices'})).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Print summary'}));expect(print).toHaveBeenCalledOnce();
  expect(mocks.api).toHaveBeenCalledWith('/jobs/record-id');
});

test('print page refuses job data without jobs.view',()=>{
  mocks.api.mockClear();mocks.jobAccess=false;open();expect(screen.getByRole('alert')).toHaveTextContent('You do not have access');expect(mocks.api).not.toHaveBeenCalled();
});
