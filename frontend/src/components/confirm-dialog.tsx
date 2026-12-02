import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { createContext, useRef, type MutableRefObject, type ReactNode } from 'react';
import { Button } from './ui/button';
export function Modal({ title, description = 'Enter details below.', open, onClose, children }: { title: string; description?: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const closeGuard = useRef<(() => void) | null>(null);
  return <ModalCloseGuard.Provider value={closeGuard}><Dialog.Root open={open} onOpenChange={(value) => { if (!value) { if (closeGuard.current) closeGuard.current(); else onClose(); } }}><Dialog.Portal><Dialog.Overlay className="modal-overlay" /><Dialog.Content className="modal"><div className="flex items-start justify-between gap-4"><div><Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title><Dialog.Description className="mt-1 text-sm muted">{description}</Dialog.Description></div><Dialog.Close asChild><Button variant="ghost" aria-label="Close"><X size={18}/></Button></Dialog.Close></div>{children}</Dialog.Content></Dialog.Portal></Dialog.Root></ModalCloseGuard.Provider>;
}
export const ModalCloseGuard = createContext<MutableRefObject<(() => void) | null> | null>(null);

export function DiscardChangesDialog({ onKeepEditing, onDiscard }: { onKeepEditing: () => void; onDiscard: () => void }) {
  return <Modal title="Unsaved changes" description="You have unsaved changes. Would you like to keep editing or discard them?" open onClose={onKeepEditing}><div className="mt-6 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onKeepEditing}>Keep editing</Button><Button type="button" variant="destructive" onClick={onDiscard}>Discard changes</Button></div></Modal>;
}
export function ConfirmDialog({ title, message, onConfirm, onClose, pending }: { title: string; message: string; onConfirm: () => void; onClose: () => void; pending: boolean }) {
  return <Modal title={title} description={message} open onClose={onClose}><div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="destructive" disabled={pending} onClick={onConfirm}>{pending ? 'Working…' : 'Confirm'}</Button></div></Modal>;
}
