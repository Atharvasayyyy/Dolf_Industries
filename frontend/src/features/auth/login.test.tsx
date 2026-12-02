import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Login from './login';
const mocks=vi.hoisted(()=>({signIn:vi.fn(),session:null as object|null}));
vi.mock('../../hooks/useAuth',()=>({useAuth:()=>({session:mocks.session})}));
vi.mock('../../lib/supabase',()=>({configured:true,supabase:{auth:{signInWithPassword:mocks.signIn}}}));
function open(){return render(<MemoryRouter initialEntries={['/login']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Routes><Route path="/login" element={<Login/>}/><Route path="/" element={<h1>Workspace</h1>}/></Routes></MemoryRouter>);}
function enter(){fireEvent.change(screen.getByLabelText('Email address'),{target:{value:'operator@example.com'}});fireEvent.change(screen.getByLabelText('Password'),{target:{value:'existing-password'}});}
beforeEach(()=>{mocks.session=null;mocks.signIn.mockReset();});
afterEach(cleanup);

test('validates empty fields and invalid email before calling the existing sign-in API',async()=>{
 open();fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
 expect(await screen.findByText('Enter your email address')).toBeInTheDocument();expect(screen.getByText('Enter your password')).toBeInTheDocument();
 expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-describedby','login-email-error');
 fireEvent.change(screen.getByLabelText('Email address'),{target:{value:'invalid-email'}});fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
 expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();expect(mocks.signIn).not.toHaveBeenCalled();
});

test('keeps one request in flight, announces success, and redirects an authenticated session',async()=>{
 let finish!:(result:unknown)=>void;mocks.signIn.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const view=open();enter();
 fireEvent.submit(screen.getByRole('form',{name:'Workspace sign in'}));fireEvent.submit(screen.getByRole('form',{name:'Workspace sign in'}));
 await waitFor(()=>expect(mocks.signIn).toHaveBeenCalledTimes(1));expect(screen.getByRole('button',{name:'Signing in...'})).toBeDisabled();expect(screen.getByLabelText('Email address')).toBeDisabled();
 await act(async()=>finish({data:{session:{user:{id:'operator'}}},error:null}));
 expect(await screen.findByRole('status')).toHaveTextContent('Signed in. Opening your workspace');
 expect(screen.getByRole('button',{name:'Opening workspace...'})).toBeDisabled();
 view.unmount();mocks.session={user:{id:'operator'}};open();expect(screen.getByRole('heading',{name:'Workspace'})).toBeInTheDocument();
});

test('reports incorrect credentials and network errors, restores controls, and permits retry',async()=>{
 mocks.signIn.mockResolvedValueOnce({data:{session:null},error:{code:'invalid_credentials',message:'Invalid login credentials'}}).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({data:{session:{user:{id:'operator'}}},error:null});
 open();enter();fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is incorrect');expect(screen.getByRole('alert')).toHaveFocus();
 await waitFor(()=>expect(screen.getByRole('button',{name:'Sign in'})).not.toBeDisabled());fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
 await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Check your connection'));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Sign in'})).not.toBeDisabled());fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
 expect(await screen.findByRole('status')).toHaveTextContent('Signed in');expect(mocks.signIn).toHaveBeenLastCalledWith({email:'operator@example.com',password:'existing-password'});
});

test('password visibility and access help are keyboard-accessible controls without submitting',()=>{
 open();const password=screen.getByLabelText('Password');expect(password).toHaveAttribute('type','password');
 fireEvent.click(screen.getByRole('button',{name:'Show password'}));expect(password).toHaveAttribute('type','text');expect(screen.getByRole('button',{name:'Hide password'})).toHaveAttribute('aria-pressed','true');
 fireEvent.click(screen.getByRole('button',{name:'Hide password'}));expect(password).toHaveAttribute('type','password');
 const help=screen.getByRole('button',{name:'Trouble signing in?'});fireEvent.click(help);expect(help).toHaveAttribute('aria-expanded','true');expect(document.getElementById('login-access-help')).toBeVisible();
 expect(mocks.signIn).not.toHaveBeenCalled();expect(screen.getAllByRole('img',{name:'Dolf Industries'})).toHaveLength(1);
});
