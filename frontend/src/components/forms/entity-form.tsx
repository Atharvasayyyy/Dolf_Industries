import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';
import { Button } from '../ui/button';
import { ModalCloseGuard } from '../confirm-dialog';
import { UnsavedChanges } from '../unsaved-changes';
import { useDiscardChanges } from '../../hooks/useUnsaved';
import { AsyncSearchSelect } from '../async-search-select';
export interface Field { name: string; label: string; type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'textarea' | 'select'; required?: boolean; options?: { value: string; label: string }[]; min?: number; step?: string; lookup?: {path:string; initialLabel?:string} }
export function EntityForm({ fields, initial = {}, schema, onSubmit, onSaved, onCancel, submitLabel = 'Save changes' }: { fields: Field[]; initial?: Record<string, string>; schema: z.ZodType<Record<string, string>>; onSubmit: (values: Record<string, string>) => Promise<void>; onSaved?: () => void; onCancel: () => void; submitLabel?: string }) {
  const { control, register, handleSubmit, reset, setError, formState: { errors, isSubmitting, isDirty } } = useForm<Record<string, string>>({ resolver: zodResolver(schema), defaultValues: Object.fromEntries(fields.map(field => [field.name, initial[field.name] ?? ''])) });
  const formId = useId();
  const [failure, setFailure] = useState('');
  const saved = useRef(false);
  const closeGuard = useContext(ModalCloseGuard);
  const { requestDiscard, dialog } = useDiscardChanges(isDirty);
  useEffect(() => {
    if (!closeGuard) return;
    const close = () => { if (!isSubmitting) requestDiscard(() => { saved.current = true; onCancel(); }); };
    closeGuard.current = close;
    return () => { if (closeGuard.current === close) closeGuard.current = null; };
  }, [closeGuard, isSubmitting, requestDiscard, onCancel]);
  const cancel = () => { if (!isSubmitting) requestDiscard(() => { saved.current = true; onCancel(); }); };
  return <><UnsavedChanges dirty={isDirty} savedRef={saved}/><form onSubmit={handleSubmit(async (values) => { try { setFailure(''); await onSubmit(values); saved.current = true; reset(values); onSaved?.(); } catch (error) { if (error instanceof ApiError) { error.details.forEach((e, index) => setError(e.field, { message: e.message }, { shouldFocus: index === 0 })); setFailure(error.message); } else setFailure(error instanceof Error ? error.message : 'Unable to save'); } })} className="mt-6">{fields.some(field=>field.required) && <p className="form-help">Fields marked * are required.</p>}<div className="form-grid">{fields.map((f) => <label className={f.type === 'textarea' ? 'field col-span-full' : 'field'} key={f.name}><span>{f.label}{f.required && <span className="text-[var(--danger)]"> *</span>}</span>{f.lookup ? <Controller control={control} name={f.name} render={({field})=><AsyncSearchSelect<{id:string;name:string}> path={f.lookup!.path} label={f.label} value={field.value} onChange={field.onChange} optionLabel={record=>record.name} initialLabel={f.lookup!.initialLabel} required={f.required}/>}/> : f.type === 'select' ? <select {...register(f.name)} aria-invalid={!!errors[f.name]} aria-describedby={errors[f.name] ? `${formId}-${f.name}-error` : undefined}><option value="">Select {f.label.toLowerCase()}</option>{f.options?.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}</select> : f.type === 'textarea' ? <textarea rows={3} {...register(f.name)} aria-invalid={!!errors[f.name]} aria-describedby={errors[f.name] ? `${formId}-${f.name}-error` : undefined}/> : <input {...register(f.name)} aria-invalid={!!errors[f.name]} aria-describedby={errors[f.name] ? `${formId}-${f.name}-error` : undefined} type={f.type ?? 'text'} min={f.min} step={f.step} autoComplete={f.type === 'password' ? 'new-password' : undefined}/>} {errors[f.name]?.message && <span id={`${formId}-${f.name}-error`} role="alert" className="field-error">{String(errors[f.name]?.message)}</span>}</label>)}</div>{failure && <p role="alert" className="field-error mt-3">{failure}</p>}<div className="form-actions"><Button type="button" variant="outline" disabled={isSubmitting} onClick={cancel}>Cancel</Button><Button disabled={isSubmitting}>{isSubmitting ? 'Saving…' : submitLabel}</Button></div></form>{dialog}</>;
}
