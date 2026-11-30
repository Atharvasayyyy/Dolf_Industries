import { lazy, Suspense, Component, type ReactNode, type ErrorInfo } from 'react';
import { createBrowserRouter, Navigate, Outlet, useRouteError } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import { Button } from '../components/ui/button';
import { supabase } from '../lib/supabase';
import Layout, { navigation } from './layout';
const Login = lazy(() => import('../features/auth/login'));
const Dashboard = lazy(() => import('../features/dashboard/overview'));
const Jobs = lazy(() => import('../features/jobs/list'));
const Wizard = lazy(() => import('../features/jobs/wizard'));
const JobDetail = lazy(() => import('../features/jobs/detail'));
const Customers = lazy(() => import('../features/customers/page'));
const Invoices = lazy(() => import('../features/invoices/page'));
const Users = lazy(() => import('../features/users/page'));
const Roles = lazy(() => import('../features/roles/page'));
const Audit = lazy(() => import('../features/audit/page'));
const Profile = lazy(() => import('../features/settings/profile'));
const Future = lazy(() => import('../components/future-page'));
export function Loading() { return <div className="p-8 space-y-4" role="status"><div className="skeleton h-8 w-48 rounded-lg"/><div className="skeleton h-64 rounded-xl"/><span className="sr-only">Loading…</span></div>; }
function SessionGate() {
  const { session, loading, error, retry } = useAuth();
  if (loading) return <Loading/>;
  if (!session) return <Navigate to="/login" replace/>;
  if (error) return <div className="empty-state"><h1>Unable to open workspace</h1><p>{error.message}</p><Button onClick={retry}>Retry</Button><Button variant="outline" onClick={() => void supabase?.auth.signOut()}>Sign out</Button></div>;
  return <Outlet/>;
}
function Guard({ module, action = 'view', children }: { module: string; action?: string; children: ReactNode }) { const { can } = usePermissions(); return can(module, action) ? <>{children}</> : <div className="empty-state"><p className="eyebrow">403 · ACCESS RESTRICTED</p><h1>You don’t have access</h1><p>Ask your administrator to update your role permissions.</p></div>; }
function Home() { const { can } = usePermissions(); if (can('dashboard') && can('jobs')) return <Dashboard/>; const first = navigation.find((n) => n.path !== '/' && can(n.module)); return first ? <Navigate to={first.path} replace/> : <div className="empty-state"><h1>Welcome to Dolphine</h1><p>Your administrator can assign permissions to your role.</p></div>; }
function RouteFailure() { const error = useRouteError(); return <div className="empty-state"><h1>This page could not load</h1><p>{error instanceof Error ? error.message : 'Please try again.'}</p><Button onClick={() => window.location.reload()}>Reload</Button></div>; }
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> { state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; } componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info); } render() { return this.state.failed ? <div className="empty-state"><h1>Something went wrong</h1><Button onClick={() => window.location.reload()}>Reload workspace</Button></div> : this.props.children; } }
const guarded = (module: string, node: ReactNode, action = 'view') => <Guard module={module} action={action}><Suspense fallback={<Loading/>}>{node}</Suspense></Guard>;
export const router = createBrowserRouter([{ element: <Suspense fallback={<Loading/>}><Outlet/></Suspense>, errorElement: <RouteFailure/>, children: [{ path: '/login', element: <Login/> }, { element: <SessionGate/>, children: [{ element: <Layout/>, children: [{ index: true, element: <Home/> }, { path: 'jobs', element: guarded('jobs', <Jobs/>) }, { path: 'jobs/new', element: guarded('jobs', <Wizard/>, 'create') }, { path: 'jobs/:id', element: guarded('jobs', <JobDetail/>) }, { path: 'customers', element: guarded('customers', <Customers/>) }, { path: 'invoices', element: guarded('invoices', <Invoices/>) }, { path: 'users', element: guarded('users', <Users/>) }, { path: 'roles', element: guarded('roles', <Roles/>) }, { path: 'audit', element: guarded('audit', <Audit/>) }, { path: 'profile', element: <Profile/> }, ...['procurement','stores','production','quality','accounts'].map((path) => ({ path, element: guarded(path, <Future/>) })), { path: '*', element: <div className="empty-state"><p className="eyebrow">404</p><h1>Page not found</h1><a href="/">Return to workspace</a></div> }]}]}]}]);
