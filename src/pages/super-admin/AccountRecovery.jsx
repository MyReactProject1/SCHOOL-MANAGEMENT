import React, { useState } from 'react';
import { KeyRound, Search, Copy, ShieldAlert } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';

export default function AccountRecovery() {
  const [term, setTerm] = useState('');
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const searchUsers = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage(''); setTemporaryPassword(''); setSelected(null);
    const q = term.trim().replace(/[%,()]/g, ' ');
    if (q.length < 2) { setError('Enter at least two characters to search.'); setBusy(false); return; }
    const { data, error: searchError } = await supabase.from('profiles')
      .select('id,full_name,email,role,staff_id,student_id,admission_number,is_active')
      .neq('role', 'super_admin').or(`full_name.ilike.%${q}%,email.ilike.%${q}%,staff_id.ilike.%${q}%,student_id.ilike.%${q}%,admission_number.ilike.%${q}%`)
      .order('full_name').limit(25);
    if (searchError) setError(searchError.message); else setUsers(data || []);
    setBusy(false);
  };

  const reset = async () => {
    if (!selected || !window.confirm(`Reset the password for ${selected.full_name}? Their next sign-in will require a new password.`)) return;
    setBusy(true); setError(''); setMessage(''); setTemporaryPassword('');
    const { data, error: resetError } = await supabase.functions.invoke('admin-reset-user-password', { body: { user_id: selected.id } });
    if (resetError || data?.error) setError(data?.error || resetError.message);
    else { setTemporaryPassword(data.temporary_password); setMessage(`A new temporary password was generated for ${data.user.full_name}. Copy it now and deliver it privately.`); }
    setBusy(false);
  };

  const copyPassword = async () => { await navigator.clipboard.writeText(temporaryPassword); setMessage('Temporary password copied. Share it with the account holder privately.'); };

  return <div className="mx-auto max-w-4xl space-y-6">
    <header><p className="text-sm text-slate-500">Super Admin · Security</p><h1 className="text-2xl font-bold text-slate-900">Account Password Recovery</h1><p className="mt-1 text-sm text-slate-600">Reset a staff or student account when the account holder cannot access their password.</p></header>
    <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><ShieldAlert className="h-5 w-5 shrink-0"/><p>Use this only after verifying the person's identity. The temporary password is displayed once; deliver it privately and ask the user to change it immediately at their next sign-in. Never send it in a public group or store it in a note.</p></div>
    {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {message && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    <section className="rounded-xl border bg-white p-5 space-y-4"><form onSubmit={searchUsers} className="flex flex-col gap-2 sm:flex-row"><input value={term} onChange={e=>setTerm(e.target.value)} className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="Search name, email or school ID"/><button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Search className="h-4 w-4"/>Search accounts</button></form>
      {users.length>0 && <div className="divide-y">{users.map(u=><button key={u.id} type="button" onClick={()=>{setSelected(u);setTemporaryPassword('');setMessage('');}} className={`flex w-full items-center gap-3 py-3 text-left ${selected?.id===u.id?'bg-blue-50':''}`}><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{u.full_name}</p><p className="text-xs text-slate-500">{u.email} · {u.staff_id||u.student_id||u.admission_number||u.role}</p></div><span className="text-xs capitalize text-slate-500">{u.role}</span><span className={`text-xs ${u.is_active?'text-emerald-700':'text-red-700'}`}>{u.is_active?'Active':'Inactive'}</span></button>)}</div>}
      {selected && <div className="border-t pt-4"><p className="text-sm font-semibold">Selected: {selected.full_name}</p><p className="text-xs text-slate-500">{selected.email}</p><button type="button" disabled={busy || !selected.is_active} onClick={reset} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><KeyRound className="h-4 w-4"/>{busy?'Processing…':'Generate temporary password & require reset'}</button></div>}
    </section>
    {temporaryPassword && <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"><h2 className="font-semibold text-emerald-900">Temporary password — display once</h2><div className="mt-2 flex flex-wrap items-center gap-2"><code className="rounded bg-white px-3 py-2 text-base font-bold tracking-wide">{temporaryPassword}</code><button onClick={copyPassword} className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold"><Copy className="h-4 w-4"/>Copy</button></div><p className="mt-2 text-xs text-emerald-800">The user's next login will be redirected to the mandatory password-change page. Close or leave this page after securely delivering the temporary password.</p></section>}
  </div>;
}
