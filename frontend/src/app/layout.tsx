import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowLeftToLine, ArrowRightFromLine, Bell, Boxes, Building2, ChevronRight, ClipboardCheck, Download, Factory, FileText, Gauge, HardHat, LogOut, Menu, Moon, PackageCheck, Search, Settings2, ShieldCheck, Sun, Users, X } from 'lucide-react';
import { BrandLogo } from '../components/brand-logo';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import { supabase } from '../lib/supabase';
import { Button } from '../components/ui/button';
import { label } from '../lib/format';
import { canAccessNavigation } from '../lib/export-access';

export const navigation = [
  { path: '/', title: 'Overview', module: 'dashboard', icon: Gauge },
  { path: '/jobs', title: 'Jobs', module: 'jobs', icon: HardHat },
  { path: '/customers', title: 'Customers', module: 'customers', icon: Building2 },
  { path: '/invoices', title: 'Invoices', module: 'invoices', icon: FileText },
  { path: '/procurement', title: 'Procurement', module: 'procurement', icon: PackageCheck },
  { path: '/stores', title: 'Stores', module: 'stores', icon: Boxes },
  { path: '/production', title: 'Production', module: 'production', icon: Factory },
  { path: '/quality', title: 'Quality', module: 'quality', icon: ClipboardCheck },
  { path: '/accounts', title: 'Accounts', module: 'accounts', icon: Activity },
  { path: '/notifications', title: 'Notifications', module: 'dashboard', icon: Bell },
  { path: '/exports', title: 'Exports', module: 'jobs', icon: Download },
  { path: '/users', title: 'Users', module: 'users', icon: Users },
  { path: '/roles', title: 'Roles & permissions', module: 'roles', icon: ShieldCheck },
  { path: '/audit', title: 'Audit log', module: 'audit', icon: Settings2 },
];
const administration = new Set(['users', 'roles', 'audit']);

export default function Layout() {
  const { me } = useAuth(); const { can } = usePermissions();
  const location = useLocation(); const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') !== 'expanded');
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');
  const [search, setSearch] = useState(''); const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const visible = navigation.filter(n => canAccessNavigation(n,can));
  const results = visible.filter(n => n.title.toLowerCase().includes(search.trim().toLowerCase()));
  const active = navigation.find(n => n.path === '/' ? location.pathname === '/' : location.pathname.startsWith(n.path));
  const detail = location.pathname.split('/').filter(Boolean).slice(1).map(part => part === 'new' ? 'New' : part === 'edit' ? 'Edit' : 'Details');
  const compact = collapsed && !open;
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); localStorage.setItem('theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { localStorage.setItem('sidebar', collapsed ? 'collapsed' : 'expanded'); }, [collapsed]);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => { if (!searchRef.current?.contains(event.target as Node)) setSearchOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, []);
  useEffect(() => {
    if (!open) return;
    sidebarRef.current?.querySelector<HTMLAnchorElement>('a')?.focus();
    const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); menuButton.current?.focus(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a, button') ?? []).filter(control => control.getClientRects().length > 0);
      if (!controls?.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); };
  }, [open]);
  function go(path: string) { setSearch(''); setSearchOpen(false); setOpen(false); navigate(path); }
  return <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <a className="skip-link" href="#main">Skip to main content</a>
    {open && <button aria-label="Close navigation" className="sidebar-scrim" onClick={() => { setOpen(false); menuButton.current?.focus(); }}/>}
    <aside ref={sidebarRef} className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Main navigation">
      <div className="sidebar-brand"><NavLink className="brand" to="/" aria-label="Dolf Industries home" onClick={() => setOpen(false)}><BrandLogo compact={compact}/></NavLink><Button className="mobile-close icon-button" variant="ghost" aria-label="Close navigation" onClick={() => setOpen(false)}><X/></Button></div>
      <nav className="sidebar-navigation">{['Workspace', 'Administration'].map(group => {
        const items = visible.filter(n => administration.has(n.module) === (group === 'Administration'));
        return items.length > 0 && <div className="navigation-group" key={group} role="group" aria-label={group}>
          <p className="nav-caption"><span>{group}</span></p>
          {items.map(n => <NavLink end={n.path === '/'} key={n.path} to={n.path} aria-label={n.title} title={compact ? n.title : undefined} onClick={() => setOpen(false)} className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}><span className="nav-icon"><n.icon aria-hidden="true"/></span><span className="nav-label">{n.title}</span></NavLink>)}
        </div>;
      })}</nav>
      <div className="sidebar-bottom">
        <button className="profile-link" title={compact ? `${me?.name ?? 'My profile'} - My profile` : undefined} aria-label="My profile" onClick={() => go('/profile')}><span className="avatar">{me?.name.slice(0, 2).toUpperCase()}</span><span className="profile-copy"><strong>{me?.name}</strong><small>{me?.role.name}</small></span></button>
        <button className="nav-item" title={compact ? 'Sign out' : undefined} aria-label="Sign out" onClick={() => void supabase?.auth.signOut()}><span className="nav-icon"><LogOut aria-hidden="true"/></span><span className="nav-label">Sign out</span></button>
        <button className="nav-item collapse-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}><span className="nav-icon">{collapsed ? <ArrowRightFromLine/> : <ArrowLeftToLine/>}</span><span className="nav-label">Collapse sidebar</span></button>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <div className="header-location"><Button ref={menuButton} variant="ghost" className="mobile-menu icon-button" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}><Menu/></Button><nav className="breadcrumbs" aria-label="Breadcrumb"><NavLink to="/">Workspace</NavLink><ChevronRight aria-hidden="true"/><span aria-current={detail.length ? undefined : 'page'}>{active?.title ?? label(location.pathname.split('/').at(-1) ?? '')}</span>{detail.map((part, i) => <span className="breadcrumb-detail" key={i}><ChevronRight aria-hidden="true"/><span aria-current={i === detail.length - 1 ? 'page' : undefined}>{part}</span></span>)}</nav></div>
        <div className="header-controls">
          <div className="workspace-search" ref={searchRef}>
            <form className="top-search" role="search" onSubmit={event => { event.preventDefault(); if (results[0]) go(results[0].path); }}><Search aria-hidden="true"/><input aria-label="Find a workspace module" placeholder="Find a module..." value={search} onFocus={() => setSearchOpen(true)} onChange={event => { setSearch(event.target.value); setSearchOpen(true); }} onKeyDown={event => { if (event.key === 'Escape') setSearchOpen(false); }} aria-expanded={searchOpen} aria-controls="workspace-search-results"/></form>
            {searchOpen && <div className="search-results" id="workspace-search-results"><p className="section-kicker">Go to workspace</p>{results.map(n => <NavLink to={n.path} key={n.path} onClick={() => { setSearch(''); setSearchOpen(false); }}><n.icon aria-hidden="true"/>{n.title}</NavLink>)}{!results.length && <p className="muted">No matching modules.</p>}</div>}
          </div>
          {can('dashboard') && <NavLink className="icon-button header-icon" to="/notifications" aria-label="Notifications" title="Notifications"><Bell/></NavLink>}
          <Button variant="ghost" className="icon-button header-icon" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun/> : <Moon/>}</Button>
          <details className="user-menu"><summary aria-label="User menu"><span className="avatar">{me?.name.slice(0, 2).toUpperCase()}</span></summary><div><NavLink to="/profile">My profile</NavLink><button onClick={() => void supabase?.auth.signOut()}><LogOut/>Sign out</button></div></details>
        </div>
      </header>
      <main className="page-content workspace-page" id="main" tabIndex={-1}><Outlet/></main>
      <footer className="workspace-footer"><span>Dolf Industries</span><span>Manufacturing job management</span></footer>
    </div>
  </div>;
}
