import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { CommandPalette } from './command-palette';

const mocks=vi.hoisted(()=>({api:vi.fn(),allowed:true}));
vi.mock('../lib/api',()=>({api:mocks.api}));
vi.mock('../hooks/usePermissions',()=>({usePermissions:()=>({can:()=>mocks.allowed})}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());vi.clearAllMocks();mocks.allowed=true;});
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);render(<QueryClientProvider client={client}><MemoryRouter><Routes><Route path="/" element={<CommandPalette navigation={[{path:'/jobs',title:'Jobs'}]} onNavigate={()=>{}}/>}/><Route path="/jobs/record-id" element={<h1>Selected job</h1>}/></Routes></MemoryRouter></QueryClientProvider>);}

test('Ctrl+K searches slash tags and navigates by job UUID with Enter',async()=>{
  mocks.api.mockResolvedValue({items:[{id:'record-id',job_number:'101/26-27',customer_name:'Client',po_number:'PO/9'}],total:1,page:1,page_size:12});
  open();fireEvent.keyDown(window,{key:'k',ctrlKey:true});
  const input=screen.getByRole('combobox');fireEvent.change(input,{target:{value:'TAG/9'}});
  await screen.findByRole('option',{name:/101\/26-27/});
  expect(mocks.api).toHaveBeenCalledWith('/search?q=TAG%2F9&page_size=12');
  fireEvent.keyDown(input,{key:'Enter'});
  expect(await screen.findByRole('heading',{name:'Selected job'})).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('Cmd+K works and does not request job data without jobs.view',()=>{
  mocks.allowed=false;open();fireEvent.keyDown(window,{key:'k',metaKey:true});
  expect(screen.getByRole('dialog',{name:'Search workspace'})).toBeInTheDocument();
  expect(mocks.api).not.toHaveBeenCalled();
});
