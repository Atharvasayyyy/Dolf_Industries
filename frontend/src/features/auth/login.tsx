import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../../components/brand-logo';
import { configured, supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/ui/button';

const schema = z.object({ email: z.string().trim().min(1, 'Enter your email address').email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') });
export default function Login() {
  const { session } = useAuth();
  const [error, setError] = useState(()=>sessionStorage.getItem('dolf-session-notice')??'');
  const [pending, setPending] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const submitting = useRef(false);
  const failure = useRef<HTMLParagraphElement>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const busy = pending || isSubmitting || authenticated;
  useEffect(()=>{sessionStorage.removeItem('dolf-session-notice');},[]);
  useEffect(() => { if(error) failure.current?.focus(); }, [error]);
  if (session) return <Navigate to="/" replace/>;
  return <main className="login-page">
    <section className="login-card" aria-labelledby="login-title">
      <header className="login-card-header"><BrandLogo/><span className="login-workspace-label"><span aria-hidden="true"/>Your connected workspace</span></header>
      <div className="login-card-body">
        <aside className="login-story" aria-label="Dolf Industries workspace">
          <svg className="login-art" viewBox="0 0 400 228" fill="none" aria-hidden="true">
            <defs><pattern id="login-engineering-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" stroke="#dfc3ca" strokeWidth=".8"/></pattern></defs>
            <rect x="32" y="28" width="336" height="172" rx="4" fill="url(#login-engineering-grid)"/>
            <path d="M77 114H323M200 35V193" stroke="#bc8d99" strokeDasharray="5 5"/>
            <path d="M164 58H236L248 80L272 94V134L248 148L236 170H164L152 148L128 134V94L152 80Z" fill="#fff7f7" stroke="#a92d45" strokeWidth="1.8" strokeLinejoin="round"/>
            <circle cx="200" cy="114" r="42" fill="#fff" stroke="#b6374c" strokeWidth="1.5"/>
            <circle cx="200" cy="114" r="26" fill="#f9e9ec" stroke="#d49aa6"/>
            <path d="M190 114H210M200 104V124" stroke="#b6374c"/>
            <g stroke="#c2697a" fill="#fff"><circle cx="166" cy="80" r="4"/><circle cx="234" cy="80" r="4"/><circle cx="166" cy="148" r="4"/><circle cx="234" cy="148" r="4"/></g>
            <path d="M128 47V33M272 47V33M128 40H272M304 58H318M304 170H318M311 58V170" stroke="#bc7a88"/>
            <path d="M134 37L128 40L134 43M266 37L272 40L266 43M308 64L311 58L314 64M308 164L311 170L314 164" stroke="#bc7a88" strokeLinejoin="round"/>
            <path d="M219 114L249 185H285M234 80L262 64H291" stroke="#ad5a6d" strokeWidth=".9"/>
            <g fill="#914258" fontFamily="monospace" fontSize="9" letterSpacing=".5"><text x="190" y="33">144</text><text x="319" y="118">112</text><text x="257" y="198">Ø52</text><text x="268" y="58">4 × Ø8</text><text x="33" y="217">FRONT VIEW / PRECISION COMPONENT</text></g>
          </svg>
          <div className="login-story-copy"><p className="login-eyebrow">PRECISION. PEOPLE. PROGRESS.</p><h2>Great work starts <br/>with <span>one connection.</span></h2><p>From the first order to the final delivery.<br/>Your people. Your process. In sync.</p></div>
        </aside>
        <section className="login-form" aria-labelledby="login-title">
          <div className="login-form-inner">
            <div className="login-form-heading"><h1 id="login-title">Welcome back.</h1><p>Sign in to access your Dolf Industries workspace.</p></div>
            {!configured && <p role="alert" className="login-message">Sign-in is temporarily unavailable. Please contact your administrator.</p>}
            <form aria-label="Workspace sign in" aria-busy={busy} onSubmit={handleSubmit(async values => {
              if(submitting.current || authenticated)return;
              submitting.current=true;setPending(true);setError('');
              try {
                if(!supabase) {setError('Sign-in is temporarily unavailable. Please contact your administrator.');return;}
                const result=await supabase.auth.signInWithPassword(values);
                if(result.error) {
                  const problem=result.error;
                  setError(problem.code==='invalid_credentials'?'The email or password is incorrect. Please try again.':problem.name==='AuthRetryableFetchError'||problem.status===0?'Unable to reach sign-in. Check your connection and try again.':problem.message);
                } else if(result.data.session) {setAuthenticated(true);}
                else {setError('Sign-in could not be completed. Please try again.');}
              } catch {setError('Unable to sign in. Check your connection and try again.');}
              finally {submitting.current=false;setPending(false);}
            })} noValidate>
              <div className="login-field"><label htmlFor="login-email">Email address</label><div className="login-input"><Mail size={18} aria-hidden="true"/><input id="login-email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@company.com" disabled={busy} aria-invalid={!!errors.email} aria-describedby={errors.email?'login-email-error':undefined} {...register('email')}/></div>{errors.email && <p id="login-email-error" className="field-error" role="alert">{errors.email.message}</p>}</div>
              <div className="login-field"><label htmlFor="login-password">Password</label><div className="login-input"><LockKeyhole size={18} aria-hidden="true"/><input id="login-password" type={showPassword?'text':'password'} autoComplete="current-password" placeholder="Enter your password" disabled={busy} aria-invalid={!!errors.password} aria-describedby={errors.password?'login-password-error':undefined} {...register('password')}/><button type="button" className="login-password-toggle" disabled={busy} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(value=>!value)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>{errors.password && <p id="login-password-error" className="field-error" role="alert">{errors.password.message}</p>}</div>
              {error && <p className="login-message" role="alert" tabIndex={-1} ref={failure}>{error}</p>}
              <Button className="login-submit" disabled={!configured||busy} type="submit">{pending||isSubmitting?<><LoaderCircle size={18} className="animate-spin" aria-hidden="true"/>Signing in...</>:authenticated?'Opening workspace...':<>Sign in<ArrowRight size={18} aria-hidden="true"/></>}</Button>
              {authenticated&&<p className="login-feedback" role="status">Signed in. Opening your workspace...</p>}
            </form>
            <button className="login-support" type="button" aria-expanded={showHelp} aria-controls="login-access-help" onClick={()=>setShowHelp(value=>!value)}>Trouble signing in?</button>
            <p className="login-access-help" id="login-access-help" hidden={!showHelp}>Contact your administrator to request access or reset your password.</p>
            <div className="login-security"><ShieldCheck size={16} aria-hidden="true"/><span>Secure access. Built around your role.</span></div>
          </div>
        </section>
      </div>
      <footer className="login-card-footer"><span>© {new Date().getFullYear()} Dolf Industries</span><span>Made for the way you manufacture.</span></footer>
    </section>
  </main>;
}
