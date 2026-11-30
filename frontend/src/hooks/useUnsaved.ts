import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
export function useUnsaved(dirty: boolean) {
  const blocker = useBlocker(dirty);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => { if (blocker.state === 'blocked') { if (window.confirm('Discard unsaved changes?')) blocker.proceed(); else blocker.reset(); } }, [blocker]);
}
