import { useState } from 'react';
import { z } from 'zod';
import { useAuth } from '../../hooks/useAuth';
import { supabase } from '../../lib/supabase';
import { PageHeader } from '../../components/page-header';
import { Button } from '../../components/ui/button';
const schema=z.object({password:z.string().min(12,'Use at least 12 characters'),confirm:z.string()}).refine(value=>value.password===value.confirm,{path:['confirm'],message:'Passwords do not match'});
export default function Profile(){
 const {me}=useAuth();const [password,setPassword]=useState('');const [confirm,setConfirm]=useState('');const [message,setMessage]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 async function save(){
  setMessage('');setError('');const result=schema.safeParse({password,confirm});
  if(!result.success){setError(result.error.issues[0]?.message||'Invalid password');return;}
  if(!supabase){setError('Sign-in service is unavailable. Please try again.');return;}
  setBusy(true);
  try {const response=await supabase.auth.updateUser({password});if(response.error)throw response.error;setPassword('');setConfirm('');setMessage('Password updated successfully.');}
  catch(failure){setError(failure instanceof Error?failure.message:'Unable to update your password. Please try again.');}
  finally {setBusy(false);}
 }
 return <><PageHeader title="My profile" subtitle="Your account details and sign-in security"/><div className="grid md:grid-cols-2 gap-5">
 <section className="panel section-card"><p className="eyebrow">ACCOUNT</p><h2>{me?.name}</h2><p className="muted mt-2">{me?.email}</p><div className="mt-6"><span className="muted text-xs">ROLE</span><strong className="block mt-1">{me?.role.name}</strong></div></section>
 <section className="panel section-card"><p className="eyebrow">SECURITY</p><h2>Change password</h2><p className="form-help mt-2">Use at least 12 characters. A unique password helps protect your account.</p>
 <form onSubmit={event=>{event.preventDefault();if(!busy)void save();}} className="mt-5 space-y-4"><label className="field"><span>New password</span><input type="password" autoComplete="new-password" value={password} disabled={busy} onChange={event=>setPassword(event.target.value)} aria-describedby="password-guidance"/></label><label className="field"><span>Confirm password</span><input type="password" autoComplete="new-password" value={confirm} disabled={busy} onChange={event=>setConfirm(event.target.value)} aria-describedby="password-guidance"/></label><p className="sr-only" id="password-guidance">Use at least 12 characters and enter the same password twice.</p>{error&&<p role="alert" className="field-error">{error}</p>}{message&&<p role="status" className="text-sm text-[var(--success)]">{message}</p>}<div className="form-actions"><Button type="submit" disabled={busy||!password||!confirm}>{busy?'Updating password...':'Update password'}</Button></div></form></section></div></>;
}
