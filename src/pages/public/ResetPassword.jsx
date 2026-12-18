import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, ArrowLeft } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useSchool } from '../../contexts/SchoolContext';

export default function ResetPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  const { settings } = useSchool();

  useEffect(() => {
    if (!supabase) { setError('Authentication service is not configured.'); return; }
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError || !data.session) setError('This reset link is invalid or has expired. Request a new link.');
      else setReady(true);
    });
    return () => { alive = false; };
  }, []);

  const submit = async (event) => {
    event.preventDefault(); setError(''); setMessage('');
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) { setError('Use at least 8 characters, including one uppercase letter and one number.'); return; }
    if (password !== confirm) { setError('The passwords do not match.'); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) setError(updateError.message);
    else {
      setMessage('Your password has been reset. You can now sign in with your new password.');
      await supabase.auth.signOut();
      window.setTimeout(() => navigate('/login', { replace: true }), 1400);
    }
    setBusy(false);
  };

  return <main className="min-h-screen flex items-center justify-center bg-slate-100 p-4"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
    <Link to="/login" className="mb-6 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-primary"><ArrowLeft className="h-3.5 w-3.5"/>Back to sign in</Link>
    <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100"><KeyRound className="h-5 w-5 text-slate-700"/></div>
    <h1 className="text-2xl font-bold text-slate-900">Set a new password</h1><p className="mt-1 mb-6 text-sm text-slate-500">{settings?.school_name || 'School account'}</p>
    {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {message && <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    {ready && !message && <form onSubmit={submit} className="space-y-4"><label className="block text-sm font-medium">New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5"/><span className="text-xs font-normal text-slate-500">At least 8 characters, one uppercase letter and one number.</span></label><label className="block text-sm font-medium">Confirm new password<input type="password" required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5"/></label><button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Reset password'}</button></form>}
    {!ready && !error && <p className="text-sm text-slate-500">Verifying your reset link…</p>}
    {error.includes('expired') && <Link to="/forgot-password" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Request another reset link</Link>}
  </section></main>;
}
