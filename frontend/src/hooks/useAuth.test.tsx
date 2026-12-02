import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { AuthProvider, useAuth } from './useAuth';
import { PERMISSION_DENIED_EVENT } from '../lib/permission-events';
const mocks=vi.hoisted(()=>({api:vi.fn(),signOut:vi.fn(async()=>({})),session:{user:{id:'staff-id'}}}));
vi.mock('../lib/api',async original=>({...await original<object>(),api:mocks.api}));
vi.mock('../lib/supabase',()=>({supabase:{auth:{getSession:async()=>({data:{session:mocks.session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe:vi.fn()}}}),signOut:mocks.signOut}}}));
import { ApiError } from '../lib/api';
function Probe(){const value=useAuth();return <div>{value.session?'signed in':'signed out'} <output>{value.me?.permissions.join(',')}</output></div>;}
const clients:QueryClient[]=[];
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);return render(<QueryClientProvider client={client}><AuthProvider><Probe/></AuthProvider></QueryClientProvider>);}
afterEach(()=>{cleanup();clients.splice(0).forEach(c=>c.clear());vi.clearAllMocks();sessionStorage.clear();});
test('same session gains and loses permissions on focus and on a forbidden request',async()=>{mocks.api.mockResolvedValue({permissions:['jobs.view']});open();await screen.findByText('jobs.view');mocks.api.mockResolvedValue({permissions:['jobs.view','jobs.create']});fireEvent(window,new Event('focus'));await screen.findByText('jobs.view,jobs.create');mocks.api.mockResolvedValue({permissions:[]});fireEvent(window,new Event(PERMISSION_DENIED_EVENT));await waitFor(()=>expect(screen.getByRole('status').textContent).toBe(''));});
test('inactive response clears identity and redirects with a safe login notice',async()=>{mocks.api.mockRejectedValue(new ApiError(403,'INACTIVE_USER','Inactive'));open();await screen.findByText('signed out');await waitFor(()=>expect(mocks.signOut).toHaveBeenCalledWith({scope:'local'}));expect(sessionStorage.getItem('dolf-session-notice')).toMatch(/inactive/);});
test('focus supersedes an in-flight old permission snapshot',async()=>{let finish:(value:unknown)=>void=()=>{};mocks.api.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue({permissions:['jobs.view','jobs.create']});open();await waitFor(()=>expect(mocks.api).toHaveBeenCalled());fireEvent(window,new Event('focus'));await screen.findByText('jobs.view,jobs.create');finish({permissions:['jobs.view']});await waitFor(()=>expect(screen.getByRole('status')).toHaveTextContent('jobs.view,jobs.create'));});
