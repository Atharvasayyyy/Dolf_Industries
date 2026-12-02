import { createElement, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { useBlocker } from 'react-router-dom';
import { DiscardChangesDialog } from '../components/confirm-dialog';

export function useDiscardChanges(dirty: boolean) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const requestDiscard = (action: () => void) => {
    if (dirty) setPending(() => action);
    else action();
  };
  const dialog = pending ? createElement(DiscardChangesDialog, {
    onKeepEditing: () => setPending(null),
    onDiscard: () => { setPending(null); pending(); },
  }) : null;
  return { requestDiscard, dialog };
}

export function useExitWarning(dirty: boolean, saved?: MutableRefObject<boolean>) {
  useLayoutEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!saved?.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saved]);
}

export function useUnsaved(dirty: boolean, savedRef?: MutableRefObject<boolean>) {
  const ownSaved = useRef(false);
  const saved = savedRef ?? ownSaved;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname);
  useExitWarning(dirty, saved);
  useEffect(() => { if (!dirty) saved.current = false; }, [dirty, saved]);
  const dialog = blocker.state === 'blocked' ? createElement(DiscardChangesDialog, {
    onKeepEditing: () => blocker.reset(),
    onDiscard: () => { saved.current = true; blocker.proceed(); },
  }) : null;
  return { dialog, markSaved: () => { saved.current = true; } };
}
