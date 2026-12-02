import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { AsyncSearchSelect } from './async-search-select';

const mocks=vi.hoisted(()=>({api:vi.fn()}));
vi.mock('../lib/api',()=>({api:mocks.api}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());vi.resetAllMocks();});

function mount(onChange:(value:string)=>void) {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);
  return render(<QueryClientProvider client={client}><AsyncSearchSelect<{id:string;name:string}>
    path="/materials" value="" label="Material" onChange={onChange} optionLabel={row=>row.name}/></QueryClientProvider>);
}

test('server search reaches record 200, accepts slash identifiers and supports keyboard selection',async()=>{
  mocks.api.mockImplementation(async(path:string)=>({items:path.includes('M%2F200')?[{id:'material-200',name:'M/200'}]:[{id:'material-1',name:'M/001'}],total:200,page:1,page_size:20}));
  const changed=vi.fn();mount(changed);
  const input=screen.getByRole('combobox',{name:'Material'});
  fireEvent.focus(input);await screen.findByRole('option',{name:'M/001'});
  fireEvent.change(input,{target:{value:'M/200'}});
  await screen.findByRole('option',{name:'M/200'});
  expect(mocks.api).toHaveBeenCalledWith('/materials?q=M%2F200&page_size=20');
  fireEvent.keyDown(input,{key:'Enter'});
  expect(changed).toHaveBeenCalledWith('material-200');
  expect(input).toHaveAttribute('aria-expanded','false');
});

test('failed searches show a retry and do not change the selected record',async()=>{
  mocks.api.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({items:[],total:0,page:1,page_size:20});
  const changed=vi.fn();mount(changed);
  fireEvent.focus(screen.getByRole('combobox'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load options');
  fireEvent.click(screen.getByRole('button',{name:'Retry search'}));
  await waitFor(()=>expect(screen.getByText('No matching records.')).toBeInTheDocument());
  expect(changed).not.toHaveBeenCalled();
});
