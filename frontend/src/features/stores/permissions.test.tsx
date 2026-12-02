import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import Stores from './page';

const mocks=vi.hoisted(()=>({api:vi.fn(),permissions:new Set(['stores.view','jobs.view'])}));
vi.mock('../../lib/api',()=>({api:mocks.api,send:vi.fn()}));
vi.mock('../../hooks/usePermissions',()=>({usePermissions:()=>({can:(module:string,action='view')=>mocks.permissions.has(`${module}.${action}`)})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
test('revoking Jobs read clears cached job labels while the Stores workspace remains open',async()=>{
  mocks.api.mockImplementation(async(path:string)=>path.startsWith('/jobs?')?{items:[{id:'j',job_number:'Private job label'}]}:path==='/stores/stock'?[{material_id:'m',job_id:'j',balance:'1'}]:[]);
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const page=()=> <MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><QueryClientProvider client={client}><Stores/></QueryClientProvider></MemoryRouter>;
  const view=render(page());await screen.findByText('Private job label');
  expect(screen.queryByRole('button',{name:'Material inward'})).toBeNull();
  expect(screen.queryByRole('tab',{name:'Inward'})).toBeNull();
  mocks.permissions=new Set(['stores.view']);view.rerender(page());
  await waitFor(()=>expect(screen.queryByText('Private job label')).toBeNull());
  expect(screen.getByRole('heading',{name:'Stores'})).toBeInTheDocument();
  client.clear();
});
