import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';
import { api } from '../lib/api';
import type { Page } from '../lib/types';
import { Modal } from './confirm-dialog';

type JobResult={id:string;job_number:string;po_number:string|null;customer_name:string};
export function CommandPalette({navigation,onNavigate}: {navigation:{path:string;title:string}[];onNavigate:()=>void}) {
  const [open,setOpen]=useState(false);
  const {can}=usePermissions();
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setOpen(value=>!value);}};
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[]);
  return <><button type="button" className="top-search" aria-label="Search workspace (Ctrl+K)" onClick={()=>setOpen(true)}><Search aria-hidden="true"/><span>Search workspace…</span><kbd>⌘/Ctrl K</kbd></button>
    {open&&<PaletteResults canSearchJobs={can('jobs')} navigation={navigation} onClose={()=>setOpen(false)} onNavigate={onNavigate}/>}</>;
}

function PaletteResults({canSearchJobs,navigation,onClose,onNavigate}:{canSearchJobs:boolean;navigation:{path:string;title:string}[];onClose:()=>void;onNavigate:()=>void}) {
  const navigate=useNavigate();const id=useId();
  const [search,setSearch]=useState('');const [term,setTerm]=useState('');const [active,setActive]=useState(0);
  useEffect(()=>{const timer=setTimeout(()=>setTerm(search.trim()),200);return()=>clearTimeout(timer);},[search]);
  const query=useQuery({queryKey:['command-search',term],enabled:canSearchJobs&&!!term,
    queryFn:()=>api<Page<JobResult>>(`/search?q=${encodeURIComponent(term)}&page_size=12`)});
  const jobResults=canSearchJobs&&search.trim()===term?(query.data?.items ?? []):[];
  const modules=navigation.filter(item=>item.title.toLowerCase().includes(search.trim().toLowerCase()));
  const choices=[...jobResults.map(job=>({path:`/jobs/${job.id}`,title:job.job_number,detail:`${job.customer_name}${job.po_number?' · '+job.po_number:''}`})),
    ...modules.map(item=>({...item,detail:'Workspace module'}))];
  function go(path:string){onClose();onNavigate();navigate(path);}
  return <Modal title="Search workspace" description={canSearchJobs?'Find jobs by Job Number, tag or PO, or jump to a module.':'Jump to a module you can access.'} open onClose={onClose}>
    <input className="mt-4" autoFocus role="combobox" aria-label="Search jobs, tags, POs or modules" placeholder="e.g. 101/26-27" value={search}
      aria-expanded="true" aria-autocomplete="list" aria-controls={`${id}-results`} aria-activedescendant={choices[active]?`${id}-${active}`:undefined}
      onChange={event=>{setSearch(event.target.value);setActive(0);}}
      onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();setActive(index=>Math.min(index+1,choices.length-1));}
        if(event.key==='ArrowUp'){event.preventDefault();setActive(index=>Math.max(index-1,0));}
        if(event.key==='Enter'&&choices[active]){event.preventDefault();go(choices[active].path);}}}/>
    {canSearchJobs&&!!term&&query.isFetching&&<p role="status" className="muted mt-3">Searching jobs…</p>}
    {canSearchJobs&&query.isError&&<div role="alert" className="notice mt-3">Unable to search jobs. <button type="button" className="text-link" onClick={()=>void query.refetch()}>Retry search</button></div>}
    <div role="listbox" aria-label="Search results" id={`${id}-results`} className="command-results">
      {choices.map((choice,index)=><button type="button" id={`${id}-${index}`} role="option" aria-selected={index===active} key={choice.path}
        onMouseEnter={()=>setActive(index)} onClick={()=>go(choice.path)}><strong>{choice.title}</strong><span>{choice.detail}</span></button>)}
    </div>
    {!choices.length&&!query.isFetching&&<p className="muted mt-4">No matching results.</p>}
  </Modal>;
}
