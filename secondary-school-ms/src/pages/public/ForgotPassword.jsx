import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useSchool } from '../../contexts/SchoolContext';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const { settings } = useSchool();

  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    if (!supabase) { setError('Authentication service is not configured.'); setBusy(false); return; }
    const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (requestError) setError(requestError.message);
    else setMessage('If an account exists for that address, a password-reset link will be sent. Check your inbox and spam folder.');
    setBusy(false);
  };

  return <main className="min-h-screen flex items-center justify-center bg-slate-100 p-4"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
    <Link to="/login" className="mb-6 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-primary"><ArrowLeft className="h-3.5 w-3.5"/>Back to sign in</Link>
    <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100"><Mail className="h-5 w-5 text-slate-700"/></div>
    <h1 className="text-2xl font-bold text-slate-900">Forgot password?</h1><p className="mt-1 mb-6 text-sm text-slate-500">{settings?.school_name || 'School account'} · Enter your account email and we'll send a secure reset link.</p>
    {message && <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    <form onSubmit={submit} className="space-y-4"><label className="block text-sm font-medium text-slate-700">Account email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="name@school-domain"/></label><button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Sending…':'Send reset link'}</button></form>
  </section></main>;
}
