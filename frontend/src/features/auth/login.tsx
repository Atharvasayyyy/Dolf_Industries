import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, ShieldCheck, Waves } from 'lucide-react';
import { configured, supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/ui/button';
const schema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });
export default function Login() {
  const { session } = useAuth(); const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  if (session) return <Navigate to="/" replace/>;
  return <div className="login-page"><section className="login-brand"><div className="brand"><span className="brand-icon"><Waves/></span><span>dolphine</span></div><div><p className="eyebrow">FROM ORDER TO COMPLETION</p><h1>Every job.<br/>One clear picture.</h1><p>A connected workspace for the people who make things happen.</p><div className="login-graphic"><div className="graphic-node">01 <span>Register</span></div><div className="graphic-line"/><div className="graphic-node">02 <span>Coordinate</span></div><div className="graphic-line"/><div className="graphic-node">03 <span>Deliver</span></div></div></div><p className="text-sm opacity-70">Manufacturing job management</p></section><section className="login-form"><div><p className="eyebrow">YOUR WORKSPACE AWAITS</p><h2>Welcome back</h2><p className="muted mt-2">Sign in to keep your jobs moving forward.</p>{!configured && <p role="alert" className="notice mt-6">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to connect your workspace.</p>}<form className="mt-8 space-y-5" onSubmit={handleSubmit(async (values) => { setError(''); const result = await supabase?.auth.signInWithPassword(values); if (result?.error) setError(result.error.message); })}><label className="field"><span>Email address</span><input autoComplete="email" type="email" placeholder="you@company.com" {...register('email')}/>{errors.email && <span className="field-error">{errors.email.message}</span>}</label><label className="field"><span>Password</span><input type="password" autoComplete="current-password" placeholder="Enter your password" {...register('password')}/>{errors.password && <span className="field-error">{errors.password.message}</span>}</label>{error && <p role="alert" className="field-error">{error}</p>}<Button className="w-full" disabled={!configured || isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}<ArrowRight size={17}/></Button></form><div className="login-help"><ShieldCheck size={17}/><p>Access is managed by your administrator.<br/>Contact them if you need an account or password reset.</p></div></div></section></div>;
}
