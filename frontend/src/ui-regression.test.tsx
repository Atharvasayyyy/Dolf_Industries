import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './app/layout';
import { Tabs } from './components/tabs';
import { FilterBar } from './components/data-table';
import { TableScroll } from './components/table-scroll';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const permissions = vi.hoisted(() => ({ allowed: true, grants: null as string[] | null }));
vi.mock('./hooks/useAuth', () => ({ useAuth: () => ({ me: { name: 'Test Operator', role: { name: 'Production' } } }) }));
vi.mock('./hooks/usePermissions', () => ({ usePermissions: () => ({ can: (module:string,action='view') => permissions.allowed && (permissions.grants === null || permissions.grants.includes(`${module}.${action}`)) }) }));
vi.mock('./lib/supabase', () => ({ supabase: null }));
vi.mock('./lib/api',()=>({api:async()=>({items:[],total:0,page:1,page_size:12})}));
const queryClients:QueryClient[]=[];

function workspace() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});queryClients.push(client);
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/jobs']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Routes><Route element={<Layout/>}><Route path="jobs" element={<h1>Order workspace</h1>}/><Route path="customers" element={<h1>Customer workspace</h1>}/></Route></Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { localStorage.clear(); document.documentElement.classList.remove('dark'); permissions.allowed = true; permissions.grants = null; });
afterEach(() => { cleanup(); queryClients.splice(0).forEach(client=>client.clear());vi.useRealTimers(); });

describe('shared workspace interactions', () => {
  test('has one company logo, semantic navigation groups and no header branding', () => {
    workspace();
    expect(screen.getAllByRole('img', { name: 'Dolf Industries' })).toHaveLength(1);
    expect(within(screen.getByRole('banner')).queryByRole('img', { name: 'Dolf Industries' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Administration' })).toContainElement(screen.getByRole('link', { name: 'Roles & permissions' }));
    expect(screen.getByRole('group', { name: 'Workspace' })).toContainElement(screen.getByRole('link', { name: 'Production' }));
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
  });
  test('persists the expanded sidebar preference and keeps a single logo', () => {
    workspace(); fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(localStorage.getItem('sidebar')).toBe('collapsed');
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(localStorage.getItem('sidebar')).toBe('expanded');
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('img', { name: 'Dolf Industries' })).toHaveLength(1);
  });
  test('restores and toggles the saved theme', () => {
    localStorage.setItem('theme', 'dark'); workspace();
    expect(document.documentElement).toHaveClass('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('theme')).toBe('light');
  });
  test('workspace search filters permitted modules and navigates to the selected result', () => {
    workspace();fireEvent.click(screen.getByRole('button',{name:'Search workspace (Ctrl+K)'})); const search = screen.getByRole('combobox');
    fireEvent.change(search, { target: { value: 'customer' } });
    const results = screen.getByRole('listbox',{name:'Search results'});
    expect(within(results).getAllByRole('option')).toHaveLength(1);
    fireEvent.click(within(results).getByRole('option', { name: /Customers/ }));
    expect(screen.getByRole('heading', { name: 'Customer workspace' })).toBeInTheDocument();
  });
  test('does not suggest modules that the current user cannot access', () => {
    permissions.allowed = false; workspace();
    fireEvent.click(screen.getByRole('button',{name:'Search workspace (Ctrl+K)'}));
    expect(screen.getByText('No matching results.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Administration' })).toBeNull();
  });
  test('mobile navigation closes on Escape', () => {
    workspace(); fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
  });
});

test('shared tabs support arrow key navigation and roving focus', () => {
  const change = vi.fn(); render(<Tabs value="overview" onChange={change} items={[{ value: 'overview', label: 'Overview' }, { value: 'ledger', label: 'Ledger' }]}/>);
  const first = screen.getByRole('tab', { name: 'Overview' }); const second = screen.getByRole('tab', { name: 'Ledger' });
  expect(first).toHaveAttribute('aria-selected', 'true'); expect(second).toHaveAttribute('tabindex', '-1');
  fireEvent.keyDown(first, { key: 'ArrowRight' }); expect(change).toHaveBeenCalledWith('ledger'); expect(second).toHaveFocus();
});

test('record search debounces the latest text and follows external search changes', () => {
  vi.useFakeTimers(); const search = vi.fn(); const view = render(<FilterBar search="" onSearch={search}/>);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search records' }), { target: { value: 'pump' } });
  act(() => { vi.advanceTimersByTime(300); }); expect(search).toHaveBeenLastCalledWith('pump');
  view.rerender(<FilterBar search="valve" onSearch={search}/>);
  expect(screen.getByRole('searchbox', { name: 'Search records' })).toHaveValue('valve');
});

test('table surfaces distinguish loading, empty, populated and failed data', () => {
  const rows = <table><tbody>{[]}</tbody></table>;
  const view = render(<TableScroll loading emptyMessage="No stock records">{rows}</TableScroll>);
  expect(screen.getByRole('status')).toBeInTheDocument();
  expect(screen.queryByText('No stock records')).toBeNull();
  view.rerender(<TableScroll emptyMessage="No stock records">{rows}</TableScroll>);
  expect(screen.getByText('No stock records')).toBeInTheDocument();
  view.rerender(<TableScroll emptyMessage="No stock records"><table><tbody><tr><td>Pump</td></tr></tbody></table></TableScroll>);
  expect(screen.queryByText('No stock records')).toBeNull();
  expect(screen.getByRole('region', { name: 'Records table' })).toHaveAttribute('tabindex', '0');
  const retry = vi.fn();
  view.rerender(<TableScroll error={new Error('Connection unavailable')} retry={retry}>{rows}</TableScroll>);
  expect(screen.getByRole('alert')).toHaveTextContent('Connection unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});


test('navigation exposes export-only and dashboard-only access without granting Jobs view', () => {
  permissions.grants=['invoices.export','dashboard.view'];workspace();
  expect(screen.getByRole('link',{name:'Exports'})).toBeInTheDocument();
  expect(screen.getAllByRole('link',{name:'Notifications'})).toHaveLength(2);
  expect(screen.queryByRole('link',{name:'Jobs'})).toBeNull();
});

test('Jobs view alone does not expose the export centre', () => {
  permissions.grants=['jobs.view'];workspace();
  expect(screen.queryByRole('link',{name:'Exports'})).toBeNull();
  expect(screen.queryByRole('link',{name:'Notifications'})).toBeNull();
});
