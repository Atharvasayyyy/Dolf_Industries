import { useContext, type MutableRefObject } from 'react';
import { UNSAFE_DataRouterContext } from 'react-router-dom';
import { useExitWarning, useUnsaved } from '../hooks/useUnsaved';

type Props = { dirty: boolean; savedRef?: MutableRefObject<boolean> };

function RouteChanges({ dirty, savedRef }: Props) {
  const { dialog } = useUnsaved(dirty, savedRef);
  return dialog;
}

function ExitWarning({ dirty, savedRef }: Props) {
  useExitWarning(dirty, savedRef);
  return null;
}

export function UnsavedChanges(props: Props) {
  const router=useContext(UNSAFE_DataRouterContext);
  return router ? <RouteChanges {...props}/> : <ExitWarning {...props}/>;
}
