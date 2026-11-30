import { useLocation } from 'react-router-dom';
import { ArrowUpRight, Layers3 } from 'lucide-react';
import { PageHeader } from './page-header';
import { label } from '../lib/format';
export default function FuturePage() { const module = label(useLocation().pathname.slice(1)); return <><PageHeader title={module} subtitle="One connected workspace. Every department, one job record."/><div className="future-panel"><span className="empty-icon"><Layers3 size={32}/></span><p className="eyebrow mt-6">BUILT ON A SHARED FOUNDATION</p><h2>Coming in the next phase</h2><p className="muted">{module} will connect directly to your existing jobs, users and permissions. Your workspace is ready for what’s next.</p><div className="future-tag">{module === 'Accounts' ? 'Phase 3' : 'Phase 2'} <ArrowUpRight size={15}/></div></div></>; }
