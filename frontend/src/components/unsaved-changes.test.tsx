import { useState, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from 'vitest';
import { z } from 'zod';
import { transferableAbortController } from 'node:util';
import { useUnsaved } from '../hooks/useUnsaved';
import { EntityForm } from './forms/entity-form';
import { Modal } from './confirm-dialog';
import Wizard from '../features/jobs/wizard';

const mocks = vi.hoisted(() => ({ allRows: vi.fn(), send: vi.fn() }));
vi.mock('../lib/api', () => ({ ApiError: class extends Error {}, allRows: mocks.allRows, api: async()=>({items:[{id:'customer-1',name:'Test customer'}],total:1,page:1,page_size:20}), send: mocks.send }));
const routers: ReturnType<typeof createMemoryRouter>[] = [];
const clients: QueryClient[] = [];
let nativeConfirm: MockInstance<typeof window.confirm>;

function open(element: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const router = createMemoryRouter([
    { path: '/edit', element },
    { path: '/destination', element: <h1>Destination</h1> },
    { path: '/jobs/saved-job', element: <h1>Saved job</h1> },
    { path: '/jobs', element: <h1>Order workspace</h1> },
  ], { initialEntries: ['/edit'] });
  routers.push(router);
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  return router;
}

function Editor({ fail = false }: { fail?: boolean }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const { dialog, markSaved } = useUnsaved(value !== '');
  const navigate = useNavigate();
  async function save() {
    await Promise.resolve();
    if (fail) { setError('Save failed'); return; }
    markSaved();
    navigate('/destination');
  }
  return <><label>Draft<input value={value} onChange={event => setValue(event.target.value)}/></label><Link to="/destination">Leave page</Link><Link to="/edit?tab=details">Open section</Link><button onClick={() => void save()}>Save</button>{error && <p role="alert">{error}</p>}{dialog}</>;
}

const fields = [{ name: 'name', label: 'Name', required: true }];
const schema = z.object({ name: z.string().min(1) });
function FormPage() {
  const navigate = useNavigate();
  return <><Link to="/destination">Leave page</Link><EntityForm fields={fields} schema={schema} onSubmit={async values => { await mocks.send(values); }} onSaved={() => navigate('/destination')} onCancel={() => navigate('/destination')}/></>;
}
function FormModal() {
  const [visible, setVisible] = useState(true);
  return visible ? <Modal title="Customer details" open onClose={() => setVisible(false)}><EntityForm fields={fields} schema={schema} onSubmit={mocks.send} onCancel={() => setVisible(false)}/></Modal> : <p>Form closed</p>;
}

beforeEach(() => {
  // React Router's native Request needs a Node signal in the jsdom test realm.
  vi.stubGlobal('AbortController', function () { return transferableAbortController(); });
  nativeConfirm = vi.spyOn(window, 'confirm').mockImplementation(() => { throw new Error('Native confirm must not be used'); });
  mocks.send.mockResolvedValue({ id: 'saved-job' });
  mocks.allRows.mockResolvedValue([{ id: 'customer-1', name: 'Test customer' }]);
});
afterEach(() => {
  expect(nativeConfirm).not.toHaveBeenCalled();
  cleanup();
  routers.splice(0).forEach(router => router.dispose());
  clients.splice(0).forEach(client => client.clear());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('untouched forms navigate immediately without a discard dialog', async () => {
  open(<Editor/>);
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('edited forms offer Keep editing and Discard changes in the app', async () => {
  const router = open(<Editor/>);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Unfinished order' } });
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
  expect(router.state.location.pathname).toBe('/edit');
  expect(screen.getByLabelText('Draft')).toHaveValue('Unfinished order');
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
});

test('reverting all edits removes the navigation warning', async () => {
  open(<Editor/>);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Temporary' } });
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
});

test('a successful save navigates without a discard warning in the same tick', async () => {
  open(<Editor/>);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Saved order' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('same-page navigation preserves a draft without prompting', async () => {
  const router = open(<Editor/>);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Keep this draft' } });
  fireEvent.click(screen.getByRole('link', { name: 'Open section' }));
  await waitFor(() => expect(router.state.location.search).toBe('?tab=details'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Draft')).toHaveValue('Keep this draft');
});

test('tab-close protection applies only while there are unsaved edits', () => {
  open(<Editor/>);
  const clean = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(clean);
  expect(clean.defaultPrevented).toBe(false);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Unsaved' } });
  const dirty = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: '' } });
  const reverted = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(reverted);
  expect(reverted.defaultPrevented).toBe(false);
});

test('a failed save preserves the draft and its navigation protection', async () => {
  open(<Editor fail/>);
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'Still unsaved' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
});

test('an untouched modal cancels without prompting even after focusing an empty field', async () => {
  open(<FormModal/>);
  fireEvent.focus(screen.getByRole('textbox', { name: /Name/ }));
  fireEvent.blur(screen.getByRole('textbox', { name: /Name/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Form closed')).toBeInTheDocument();
});

test('modal close and Escape use the same discard popup and retain edits when dismissed', async () => {
  open(<FormModal/>);
  fireEvent.change(screen.getByRole('textbox', { name: /Name/ }), { target: { value: 'Customer draft' } });
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Customer details' })).getByRole('button', { name: 'Close' }));
  const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument());
  expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('Customer draft');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  expect(await screen.findByText('Form closed')).toBeInTheDocument();
});

test('shared edit form clears its guard before successful navigation', async () => {
  open(<FormPage/>);
  fireEvent.change(screen.getByRole('textbox', { name: /Name/ }), { target: { value: 'Updated name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
  expect(mocks.send).toHaveBeenCalledWith({ name: 'Updated name' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('confirming Cancel on an edited page does not open a second route warning', async () => {
  open(<FormPage/>);
  fireEvent.change(screen.getByRole('textbox', { name: /Name/ }), { target: { value: 'Cancelled edit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('shared edit form keeps protection after the API rejects a save', async () => {
  mocks.send.mockRejectedValueOnce(new Error('API unavailable'));
  open(<FormPage/>);
  fireEvent.change(screen.getByRole('textbox', { name: /Name/ }), { target: { value: 'Unsent name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('API unavailable');
  fireEvent.click(screen.getByRole('link', { name: 'Leave page' }));
  expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
});

test('the actual job wizard navigates after creation without a discard popup', async () => {
  open(<Wizard/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Job Number *'}),{target:{value:'101/26-27'}});
  fireEvent.focus(screen.getByRole('combobox',{name:'Customer'}));
  fireEvent.click(await screen.findByRole('option',{name:'Test customer'}));
  for (let step = 0; step < 4; step++) fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create job' }));
  expect(await screen.findByRole('heading', { name: 'Saved job' })).toBeInTheDocument();
  expect(mocks.send).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('job wizard requires a manual number before progressing', async () => {
  open(<Wizard/>);
  fireEvent.focus(screen.getByRole('combobox',{name:'Customer'}));
  fireEvent.click(await screen.findByRole('option',{name:'Test customer'}));
  fireEvent.click(screen.getByRole('button',{name:'Continue'}));
  expect(screen.getByRole('alert')).toHaveTextContent('Job Number is required');
  expect(mocks.send).not.toHaveBeenCalled();
});
