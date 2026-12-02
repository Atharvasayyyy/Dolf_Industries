import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import Stores from './page';

const mocks=vi.hoisted(()=>({api:vi.fn(),permissions:new Set(['stores.view','jobs.view'])}));
vi.mock('../../lib/api',()=>({api:mocks.api,send:vi.fn()}));
vi.mock('../../hooks/usePermissions',()=>({usePermissions:()=>({can:(module:string,action='view')=>mocks.permissions.has(`${module}.${action}`)})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
test('revoking Jobs read clears cached job labels while the Stores workspace remains open',async()=>{
  mocks.api.mockImplementation(async(path:string)=>({items:path.startsWith('/stores/transactions')?[{id:'tx',material_id:'m',job_id:'j',job_number:'Private job label',txn_type:'inward',txn_date:'2026-12-02',balance:'1'}]:[],total:1,page:1,page_size:20,summary:{}}));
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const page=()=> <MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><QueryClientProvider client={client}><Stores/></QueryClientProvider></MemoryRouter>;
  const view=render(page());fireEvent.click(screen.getByRole('tab',{name:'Ledger'}));await screen.findByText('Private job label');
  expect(screen.queryByRole('button',{name:'Material inward'})).toBeNull();
  expect(screen.queryByRole('tab',{name:'Inward'})).toBeNull();
  mocks.permissions=new Set(['stores.view']);view.rerender(page());
  await waitFor(()=>expect(screen.queryByText('Private job label')).toBeNull());
  expect(screen.getByRole('heading',{name:'Stores'})).toBeInTheDocument();
  client.clear();
});
