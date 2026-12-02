import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Roles from './features/roles/page';
import Users from './features/users/page';

const mocks=vi.hoisted(()=>({api:vi.fn(),send:vi.fn(),can:vi.fn(()=>true)}));
vi.mock('./lib/api',()=>({api:mocks.api,allRows:async()=>[],send:mocks.send}));
vi.mock('./hooks/usePermissions',()=>({usePermissions:()=>({can:mocks.can})}));
vi.mock('./hooks/useAuth',()=>({useAuth:()=>({me:{id:'11111111-1111-4111-8111-111111111111',role:{id:'22222222-2222-4222-8222-222222222222',is_system:true},permissions:['roles.view','roles.create','roles.edit','roles.delete','users.view','users.create','users.edit']}})}));
const clients:QueryClient[]=[];
function open(page:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);return render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><QueryClientProvider client={client}>{page}</QueryClientProvider></MemoryRouter>);}
beforeEach(()=>{mocks.can.mockReturnValue(true);mocks.api.mockImplementation(async(path:string)=>path.startsWith('/permissions')?{}:path==='/users/role-options'||path==='/users/assignable-roles'?[]:{items:[],total:0,page:1,page_size:20});});
afterEach(()=>{cleanup();clients.splice(0).forEach(c=>c.clear());vi.clearAllMocks();});
test('Super Admin can start creating a role from the Roles screen',async()=>{open(<Roles/>);expect(await screen.findByRole('button',{name:'Create role'})).toBeInTheDocument();});
test('Super Admin can start creating staff with a password from the Users screen',async()=>{open(<Users/>);expect(await screen.findByRole('button',{name:'Create staff user'})).toBeInTheDocument();});
