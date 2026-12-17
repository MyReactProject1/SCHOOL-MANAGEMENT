import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Crown, RefreshCw, ShieldCheck, UserCog, Users,
  UserPlus, Search, BriefcaseBusiness, X, Mail, Phone, IdCard, KeyRound,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';

const STATUS_LABELS = { active: 'Active', suspended: 'Suspended', on_leave: 'On leave', terminated: 'Terminated' };
const EMPTY_FORM = { full_name: '', email: '', phone: '', staff_id: '', designation: '', role: 'staff', secondary_roles: [], password: '' };

export default function SuperAdminDashboard() {
  const { profile } = useAuth();
  const [staff, setStaff] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [creating, setCreating] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError('');
    const [staffResult, historyResult] = await Promise.all([
      supabase.from('profiles').select('id,full_name,email,phone,role,staff_category,secondary_roles,staff_id,designation,is_active,employment_status,employment_status_reason,created_at').neq('role', 'student').neq('role', 'super_admin').order('full_name'),
      supabase.from('principal_appointments').select('id,principal_id,appointed_by,appointed_at,ended_at,end_reason,notes,principal:profiles!principal_appointments_principal_id_fkey(full_name,email),appointed_by_profile:profiles!principal_appointments_appointed_by_fkey(full_name)').order('appointed_at', { ascending: false }).limit(12),
    ]);
    if (staffResult.error) setError(staffResult.error.message);
    else setStaff(staffResult.data || []);
    if (!historyResult.error) setAppointments(historyResult.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const currentPrincipal = staff.find((person) => person.role === 'principal');
  const staffList = useMemo(() => staff.filter((person) => `${person.full_name} ${person.email || ''} ${person.staff_id || ''}`.toLowerCase().includes(search.toLowerCase())), [staff, search]);
  const activeCount = staff.filter((person) => person.employment_status === 'active' && person.is_active).length;
  const pendingCount = staff.filter((person) => !person.staff_id || !person.email).length;

  const changeStatus = async (person, status) => {
    const reason = status === 'active' ? null : window.prompt(`Reason for setting ${person.full_name} to ${STATUS_LABELS[status]} (optional):`);
    if (status !== 'active' && reason === null) return;
    setBusyId(person.id); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('super_admin_set_staff_status', { p_staff_id: person.id, p_status: status, p_reason: reason });
    if (rpcError) setError(rpcError.message);
    else { setNotice(`${person.full_name}'s employment status is now ${STATUS_LABELS[status]}.`); await loadData(); }
    setBusyId('');
  };

  const appointPrincipal = async (person) => {
    if (!window.confirm(`Appoint ${person.full_name} as the school's Principal? The current Principal will lose Principal authority.`)) return;
    setBusyId(person.id); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('super_admin_appoint_principal', { p_staff_id: person.id, p_notes: 'Appointment made from Super Admin dashboard' });
    if (rpcError) setError(rpcError.message);
    else { setNotice(`${person.full_name} has been appointed Principal.`); await loadData(); }
    setBusyId('');
  };

  const submitEmployment = async (event) => {
    event.preventDefault(); setCreating(true); setError(''); setNotice('');
    try {
      const payload = { ...form, role: 'staff', secondary_roles: [], full_name: form.full_name.trim(), email: form.email.trim().toLowerCase(), phone: form.phone.trim(), staff_id: form.staff_id.trim(), designation: form.designation.trim() };
      const { data, error: functionError } = await supabase.functions.invoke('create-user-account', { body: payload });
      if (functionError) {
        let detail = functionError.message;
        try { const response = functionError.context; if (response?.json) { const body = await response.json(); detail = body.error || detail; } } catch { /* retain function message */ }
        throw new Error(detail);
      }
      if (!data?.user?.id) throw new Error(data?.error || 'The staff account was not created.');
      setModalOpen(false); setForm(EMPTY_FORM); setNotice(`${payload.full_name} has been employed and their login account created.`);
      await loadData();
    } catch (caught) { setError(caught.message || 'Staff employment failed.'); }
    finally { setCreating(false); }
  };


  const cards = [
    { label: 'Employees on record', value: staff.length, icon: Users },
    { label: 'Active employees', value: activeCount, icon: CheckCircle2 },
    { label: 'Current Principal', value: currentPrincipal?.full_name || 'Not appointed', icon: Crown },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary"><ShieldCheck className="w-5 h-5"/><span className="text-xs font-bold uppercase tracking-wider">School ownership & human resources</span></div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Super Admin Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">Welcome, {profile?.full_name}. Employ staff, maintain employee records and appoint school leadership.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={loadData} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border bg-white text-sm font-semibold"><RefreshCw className="w-4 h-4"/>Refresh</button>
          <button onClick={() => { setError(''); setNotice(''); setModalOpen(true); }} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold shadow-sm hover:opacity-90"><UserPlus className="w-4 h-4"/>Employ New Staff</button>
        </div>
      </div>

      {error && <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700 flex gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5"/>{error}</div>}
      {notice && <div role="status" className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">{notice}</div>}

      <div className="grid sm:grid-cols-3 gap-4">
        {cards.map(({ label, value, icon: Icon }) => <div key={label} className="bg-white border rounded-xl p-5"><div className="flex items-center justify-between text-slate-500 text-sm"><span>{label}</span><Icon className="w-5 h-5 text-primary"/></div><div className="mt-3 text-2xl font-bold text-slate-900">{value}</div></div>)}
      </div>

      <section className="bg-white border rounded-xl overflow-hidden">
        <div className="p-5 border-b flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div><h2 className="font-bold text-slate-900 flex items-center gap-2"><BriefcaseBusiness className="w-5 h-5"/>Employee register</h2><p className="text-xs text-slate-500 mt-1">The Super Admin is responsible for recruiting, registering and managing every employee.</p></div>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email or staff ID" className="w-full sm:w-72 border rounded-lg pl-9 pr-3 py-2 text-sm"/></div>
            <button onClick={() => setModalOpen(true)} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-primary text-primary text-sm font-semibold"><UserPlus className="w-4 h-4"/>Add employee</button>
          </div>
        </div>
        {loading ? <div className="p-8 text-center text-sm text-slate-500">Loading employee records…</div> : staffList.length === 0 ? (
          <div className="p-10 text-center"><div className="mx-auto w-12 h-12 rounded-full bg-blue-50 text-primary flex items-center justify-center"><Users className="w-6 h-6"/></div><h3 className="font-semibold text-slate-900 mt-3">{search ? 'No matching employees' : 'Your employee register is empty'}</h3><p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto">{search ? 'Try another name, email address or staff ID.' : 'Start by employing your first employee. The Super Admin creates the employee record and login account; the Principal assigns the employee category afterwards.'}</p>{!search && <button onClick={() => setModalOpen(true)} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold"><UserPlus className="w-4 h-4"/>Employ your first staff member</button>}</div>
        ) : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="text-left p-3">Employee</th><th className="text-left p-3">Position & access</th><th className="text-left p-3">Employment status</th><th className="text-right p-3">Actions</th></tr></thead><tbody className="divide-y">{staffList.map((person) => <tr key={person.id} className="align-top"><td className="p-3"><div className="font-semibold text-slate-900">{person.full_name}</div><div className="text-xs text-slate-500">{person.email || 'No email'}{person.staff_id ? ` · ${person.staff_id}` : ''}</div>{person.phone && <div className="text-xs text-slate-500">{person.phone}</div>}</td><td className="p-3"><div className="capitalize font-medium">{person.designation || 'Employee'}</div><div className="flex flex-wrap gap-1 mt-1"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] capitalize">{(person.staff_category || 'unassigned').replaceAll('_', ' ')}</span><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] capitalize">Portal: {person.role?.replaceAll('_', ' ')}</span></div></td><td className="p-3"><span className={`inline-flex px-2 py-1 rounded-full text-xs font-semibold ${person.employment_status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{STATUS_LABELS[person.employment_status] || person.employment_status}</span>{person.employment_status_reason && <div className="text-xs text-slate-500 mt-1">{person.employment_status_reason}</div>}</td><td className="p-3"><div className="flex flex-wrap justify-end gap-2">{person.role !== 'principal' && person.employment_status === 'active' && <button disabled={busyId === person.id} onClick={() => appointPrincipal(person)} className="px-2.5 py-1.5 rounded-md bg-primary text-white text-xs font-semibold disabled:opacity-50">Appoint Principal</button>}<select disabled={busyId === person.id} value={person.employment_status} onChange={(event) => changeStatus(person, event.target.value)} className="border rounded-md px-2 py-1.5 text-xs bg-white disabled:opacity-50" aria-label={`Employment status for ${person.full_name}`}><option value="active">Active</option><option value="suspended">Suspend</option><option value="on_leave">On leave</option><option value="terminated">Terminate</option></select></div></td></tr>)}</tbody></table></div>
        )}
      </section>

      <section className="bg-white border rounded-xl overflow-hidden"><div className="p-5 border-b"><h2 className="font-bold text-slate-900">Principal appointment history</h2><p className="text-xs text-slate-500 mt-1">Leadership changes are retained for accountability.</p></div>{appointments.length === 0 ? <p className="p-5 text-sm text-slate-500">No Principal appointment has been recorded yet. Once you employ eligible staff, you can appoint a Principal from the employee register.</p> : <div className="divide-y">{appointments.map((item) => <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:justify-between gap-1"><div><p className="font-semibold text-sm">{item.principal?.full_name || 'Staff account'}</p><p className="text-xs text-slate-500">Appointed {new Date(item.appointed_at).toLocaleString()}</p></div><span className={`text-xs font-semibold ${item.ended_at ? 'text-slate-500' : 'text-emerald-700'}`}>{item.ended_at ? `Ended ${new Date(item.ended_at).toLocaleDateString()}` : 'Current Principal'}</span></div>)}</div>}</section>
      <p className="text-xs text-slate-500">Staff recruitment, employee records and employment status are controlled by the Super Admin. The Principal manages day-to-day school operations and academic staff responsibilities.</p>

      {modalOpen && <div className="fixed inset-0 z-50 bg-slate-950/50 p-3 sm:p-6 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="employ-title"><div className="bg-white w-full max-w-2xl max-h-[95vh] overflow-y-auto rounded-2xl shadow-2xl"><div className="p-5 border-b flex items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wide"><UserPlus className="w-4 h-4"/>Staff recruitment</div><h2 id="employ-title" className="text-xl font-bold text-slate-900 mt-1">Employ a new staff member</h2><p className="text-sm text-slate-500 mt-1">Create the employee record and secure login. The Principal will assign the job category after recruitment.</p></div><button onClick={() => !creating && setModalOpen(false)} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Close"><X className="w-5 h-5"/></button></div>
        <form onSubmit={submitEmployment} className="p-5 space-y-5">
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Personal information</h3><div className="grid sm:grid-cols-2 gap-3"><label className="block sm:col-span-2"><span className="text-xs font-semibold text-slate-600">Full name *</span><div className="relative mt-1"><UserCog className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required maxLength={120} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Employee's full legal name"/></div></label><label><span className="text-xs font-semibold text-slate-600">Email address *</span><div className="relative mt-1"><Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="name@example.com"/></div></label><label><span className="text-xs font-semibold text-slate-600">Phone number</span><div className="relative mt-1"><Phone className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Phone number"/></div></label></div></div>
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Employment information</h3><div className="grid sm:grid-cols-2 gap-3"><label><span className="text-xs font-semibold text-slate-600">Staff ID *</span><div className="relative mt-1"><IdCard className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="e.g. HMS/STAFF/001"/></div></label><label><span className="text-xs font-semibold text-slate-600">Designation *</span><input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full border rounded-lg px-3 py-2.5 text-sm mt-1" placeholder="e.g. Mathematics Teacher"/></label></div><p className="sm:col-span-2 rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800">Job role is intentionally not selected during recruitment. After the employee is registered, the Principal assigns a category such as Teacher, Cleaner, Driver, Librarian or Finance Admin.</p></div>
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Login credentials</h3><label className="block"><span className="text-xs font-semibold text-slate-600">Temporary password * (minimum 8 characters)</span><div className="relative mt-1"><KeyRound className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required minLength={8} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Create a temporary password"/></div><p className="text-xs text-slate-500 mt-1">The new employee will be required to change this password at first sign-in.</p></label></div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 border-t pt-4"><button type="button" disabled={creating} onClick={() => setModalOpen(false)} className="px-4 py-2.5 rounded-lg border text-sm font-semibold">Cancel</button><button type="submit" disabled={creating} className="px-4 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">{creating ? 'Creating employee account…' : 'Confirm employment & create account'}</button></div>
        </form></div></div>}
    </div>
  );
}
