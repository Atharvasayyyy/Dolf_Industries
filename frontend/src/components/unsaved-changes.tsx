import { useContext, useEffect } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';

function RouteChanges({dirty}:{dirty:boolean}) {
  const blocker=useBlocker(dirty);
  useEffect(()=>{
    if(blocker.state==='blocked') {
      if(window.confirm('Discard unsaved changes?'))blocker.proceed();
      else blocker.reset();
    }
  },[blocker]);
  return null;
}

export function UnsavedChanges({dirty}:{dirty:boolean}) {
  const router=useContext(UNSAFE_DataRouterContext);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  return router?<RouteChanges dirty={dirty}/>:null;
}
