import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Page } from '../lib/types';

// Server search keeps selections reachable beyond the first page of master data.
export function AsyncSearchSelect<T extends {id:string}>({path,value,onChange,label,optionLabel,initialLabel='',required=false,disabled=false}: {
  path:string; value:string; onChange:(value:string)=>void; label:string;
  optionLabel:(record:T)=>string; initialLabel?:string; required?:boolean; disabled?:boolean;
}) {
  const id=useId();
  const client=useQueryClient();
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState('');
  const [querySearch,setQuerySearch]=useState('');
  useEffect(()=>{const timer=setTimeout(()=>setQuerySearch(search),250);return()=>clearTimeout(timer);},[search]);
  const [chosen,setChosen]=useState({id:value,label:initialLabel});
  const [active,setActive]=useState(0);
  const query=useQuery({queryKey:['picker',path,querySearch],enabled:open,
    queryFn:()=>api<Page<T>>(`${path}${path.includes('?')?'&':'?'}q=${encodeURIComponent(querySearch)}&page_size=20`),staleTime:30_000});
  const options=search===querySearch?query.data?.items ?? []:[];
  const selectedLabel=(chosen.id===value?chosen.label:'')||initialLabel||client.getQueryData<string>(['picker-label',path,value])||'';
  function select(record:T) {client.setQueryData(['picker-label',path,record.id],optionLabel(record));setChosen({id:record.id,label:optionLabel(record)});onChange(record.id);setOpen(false);setSearch('');}
  return <div className="async-select" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <div className="flex items-center gap-1">
      <input role="combobox" aria-label={label} aria-required={required} disabled={disabled}
        aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list"
        aria-activedescendant={open&&options[active]?`${id}-${active}`:undefined}
        value={open?search:value?selectedLabel:''} placeholder={`Search ${label.toLowerCase()}…`}
        onFocus={()=>{setOpen(true);setSearch('');setActive(0);}}
        onChange={event=>{setSearch(event.target.value);setOpen(true);setActive(0);}}
        onKeyDown={event=>{
          if(event.key==='Escape'){event.stopPropagation();setOpen(false);}
          if(event.key==='ArrowDown'){event.preventDefault();setOpen(true);setActive(index=>Math.min(index+1,options.length-1));}
          if(event.key==='ArrowUp'){event.preventDefault();setActive(index=>Math.max(0,index-1));}
          if(event.key==='Enter'&&open){event.preventDefault();if(options[active])select(options[active]);}
        }}/>
      {value&&<button type="button" className="text-link px-2" disabled={disabled} aria-label={`Clear ${label.toLowerCase()}`} onClick={()=>{onChange('');setChosen({id:'',label:''});setSearch('');}}>×</button>}
    </div>
    {open&&<div className="async-select-popover">
      {(query.isPending||search!==querySearch)&&<p role="status">Searching…</p>}
      {query.isError&&<div role="alert"><p>Unable to load options.</p><button type="button" className="text-link" onClick={()=>void query.refetch()}>Retry search</button></div>}
      <div role="listbox" id={`${id}-options`} aria-label={`${label} results`}>
        {options.map((record,index)=><button type="button" role="option" id={`${id}-${index}`} aria-selected={record.id===value}
          className={index===active?'is-active':''} key={record.id} onMouseDown={event=>event.preventDefault()} onClick={()=>select(record)}>{optionLabel(record)}</button>)}
      </div>
      {!query.isPending&&!query.isError&&!options.length&&<p>No matching records.</p>}
      {!!query.data&&query.data.total>options.length&&<p className="muted text-xs">Type more to narrow {query.data.total} matches.</p>}
    </div>}
  </div>;
}
