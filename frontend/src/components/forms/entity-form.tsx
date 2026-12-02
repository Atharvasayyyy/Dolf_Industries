import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { ApiError } from '../../lib/api';
import { Button } from '../ui/button';
export interface Field { name: string; label: string; type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'textarea' | 'select'; required?: boolean; options?: { value: string; label: string }[]; min?: number; step?: string }
export function EntityForm({ fields, initial = {}, schema, onSubmit, onCancel, submitLabel = 'Save changes' }: { fields: Field[]; initial?: Record<string, string>; schema: z.ZodType<Record<string, string>>; onSubmit: (values: Record<string, string>) => Promise<void>; onCancel: () => void; submitLabel?: string }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting, isDirty } } = useForm<Record<string, string>>({ resolver: zodResolver(schema), defaultValues: initial });
  const [failure, setFailure] = useState('');
  const cancel = () => { if (!isDirty || window.confirm('Discard unsaved changes?')) onCancel(); };
  return <form onSubmit={handleSubmit(async (values) => { try { setFailure(''); await onSubmit(values); } catch (error) { if (error instanceof ApiError) { error.details.forEach((e) => setError(e.field, { message: e.message })); setFailure(error.message); } else setFailure(error instanceof Error ? error.message : 'Unable to save'); } })} className="mt-6"><div className="form-grid">{fields.map((f) => <label className={f.type === 'textarea' ? 'field col-span-full' : 'field'} key={f.name}><span>{f.label}{f.required && <span className="text-[var(--danger)]"> *</span>}</span>{f.type === 'select' ? <select {...register(f.name)}><option value="">Select {f.label.toLowerCase()}</option>{f.options?.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}</select> : f.type === 'textarea' ? <textarea rows={3} {...register(f.name)}/> : <input {...register(f.name)} type={f.type ?? 'text'} min={f.min} step={f.step} autoComplete={f.type === 'password' ? 'new-password' : undefined}/>} {errors[f.name]?.message && <span role="alert" className="field-error">{String(errors[f.name]?.message)}</span>}</label>)}</div>{failure && <p role="alert" className="field-error mt-3">{failure}</p>}<div className="mt-6 flex justify-end gap-2"><Button type="button" variant="outline" onClick={cancel}>Cancel</Button><Button disabled={isSubmitting}>{isSubmitting ? 'Saving…' : submitLabel}</Button></div></form>;
}
