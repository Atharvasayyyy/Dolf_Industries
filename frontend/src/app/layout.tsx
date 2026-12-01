import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowLeftToLine, Bell, Boxes, Building2, ChevronRight, ClipboardCheck, Download, Factory, FileText, Gauge, HardHat, LogOut, Menu, Moon, PackageCheck, Search, Settings2, ShieldCheck, Sun, Users, Waves } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/button';
import { label } from '../lib/format';
export const navigation = [
  { path: '/', title: 'Overview', module: 'dashboard', icon: Gauge },
  { path: '/jobs', title: 'Jobs', module: 'jobs', icon: HardHat },
  { path: '/customers', title: 'Customers', module: 'customers', icon: Building2 },
  { path: '/invoices', title: 'Invoices', module: 'invoices', icon: FileText },
  { path: '/procurement', title: 'Procurement', module: 'procurement', icon: PackageCheck, future: true },
  { path: '/stores', title: 'Stores', module: 'stores', icon: Boxes, future: true },
  { path: '/production', title: 'Production', module: 'production', icon: Factory, future: true },
  { path: '/quality', title: 'Quality', module: 'quality', icon: ClipboardCheck, future: true },
  { path: '/accounts', title: 'Accounts', module: 'accounts', icon: Activity },
  { path: '/notifications', title: 'Notifications', module: 'dashboard', icon: Bell },
  { path: '/exports', title: 'Exports', module: 'jobs', icon: Download },
  { path: '/users', title: 'Users', module: 'users', icon: Users },
  { path: '/roles', title: 'Roles & permissions', module: 'roles', icon: ShieldCheck },
  { path: '/audit', title: 'Audit log', module: 'audit', icon: Settings2 },
];
export default function Layout() {
  const { me } = useAuth(); const { can } = usePermissions(); const location = useLocation(); const navigate = useNavigate();
  const [open, setOpen] = useState(false); const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');
  const [search, setSearch] = useState('');
  function toggleTheme() { const value = !dark; setDark(value); document.documentElement.classList.toggle('dark', value); localStorage.setItem('theme', value ? 'dark' : 'light'); }
  const active = navigation.find((n) => n.path === '/' ? location.pathname === '/' : location.pathname.startsWith(n.path));
  return <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
    {open && <button aria-label="Close navigation" className="sidebar-scrim" onClick={() => setOpen(false)}/>}
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Main navigation"><NavLink className="brand" to="/"><span className="brand-icon"><Waves size={24}/></span><span className="sidebar-text">dolphine<span className="brand-sub">MANUFACTURING OS</span></span></NavLink><div className="workspace-label sidebar-text"><span className="workspace-avatar">D</span><div><strong>Company workspace</strong><small>Job management</small></div><ChevronRight size={14}/></div><nav><p className="nav-caption sidebar-text">WORKSPACE</p>{navigation.filter((n) => can(n.module) && (n.module !== 'dashboard' || can('jobs'))).map((n, index) => <div key={n.path}>{index === 9 && <p className="nav-caption sidebar-text mt-6">ADMINISTRATION</p>}<NavLink end={n.path === '/'} to={n.path} title={n.title} onClick={() => setOpen(false)} className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><n.icon size={19}/><span className="sidebar-text">{n.title}</span>{n.future && <span className="soon-dot sidebar-text"/>}</NavLink></div>)}</nav><div className="sidebar-bottom"><div className="workspace-note sidebar-text"><span className="live-dot"/> All changes are audited</div><button className="profile-link" onClick={() => { navigate('/profile'); setOpen(false); }}><span className="avatar">{me?.name.slice(0, 2).toUpperCase()}</span><span className="sidebar-text"><strong>{me?.name}</strong><small>{me?.role.name}</small></span><ChevronRight size={14} className="sidebar-text"/></button><button className="collapse-button" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar size"><ArrowLeftToLine size={16}/><span className="sidebar-text">Collapse sidebar</span></button></div></aside>
    <div className="workspace-main"><header className="topbar"><div className="flex items-center gap-3"><Button variant="ghost" className="mobile-menu" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu size={21}/></Button><span className="muted text-sm">Workspace</span><ChevronRight size={13}/><span className="text-sm font-medium">{active?.title ?? label(location.pathname.split('/').at(-1) ?? '')}</span></div><div className="flex items-center gap-3">{can('jobs') && <form className="top-search" onSubmit={(e) => { e.preventDefault(); navigate(`/jobs?q=${encodeURIComponent(search)}`); }}><Search size={16}/><input aria-label="Search jobs" placeholder="Search jobs…" value={search} onChange={(e) => setSearch(e.target.value)}/><kbd>↵</kbd></form>}<Button variant="ghost" aria-label="Toggle color theme" onClick={toggleTheme}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</Button><details className="user-menu"><summary aria-label="User menu"><span className="avatar avatar-small">{me?.name.slice(0, 2).toUpperCase()}</span></summary><div><NavLink to="/profile">My profile</NavLink><button onClick={() => void supabase?.auth.signOut()}><LogOut size={15}/>Sign out</button></div></details></div></header><main className="page-content" id="main"><Outlet/></main><footer className="workspace-footer"><span>Dolphine · Manufacturing job management</span><span className="flex items-center gap-2"><span className="live-dot"/> Phase 1 · Administration</span></footer></div></div>;
}
