import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Crown, RefreshCw, ShieldCheck, UserCog, Users,
  UserPlus, Search, BriefcaseBusiness, X, Mail, Phone, IdCard, KeyRound,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { Link } from 'react-router-dom';
import FinancialOverview from '../common/FinancialOverview';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

const STATUS_LABELS = { active: 'Active', suspended: 'Suspended', on_leave: 'On leave', terminated: 'Terminated' };
const EMPTY_FORM = { full_name: '', phone: '', designation: '', role: 'staff', secondary_roles: [], password: '' };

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
  const [schoolSettings, setSchoolSettings] = useState(null);
  const [domainInput, setDomainInput] = useState('');
  const [savingDomain, setSavingDomain] = useState(false);
  const [bulkRows, setBulkRows] = useState([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState(null);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError('');
    const [staffResult, historyResult, settingsResult] = await Promise.all([
      supabase.from('profiles').select('id,full_name,email,phone,role,staff_category,secondary_roles,staff_id,designation,is_active,employment_status,employment_status_reason,created_at').neq('role', 'student').neq('role', 'super_admin').order('full_name'),
      supabase.from('principal_appointments').select('id,principal_id,appointed_by,appointed_at,ended_at,end_reason,notes,principal:profiles!principal_appointments_principal_id_fkey(full_name,email),appointed_by_profile:profiles!principal_appointments_appointed_by_fkey(full_name)').order('appointed_at', { ascending: false }).limit(12),
      supabase.from('school_settings').select('id,school_name,institutional_domain').limit(1).maybeSingle(),
    ]);
    if (!settingsResult.error) { setSchoolSettings(settingsResult.data); setDomainInput(settingsResult.data?.institutional_domain || ''); }
    if (staffResult.error) setError(staffResult.error.message);
    else setStaff(staffResult.data || []);
    if (!historyResult.error) setAppointments(historyResult.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const hasPrincipalRole = (person) => person.role === 'principal' || (person.secondary_roles || []).includes('principal');
  const currentPrincipal = staff.find(hasPrincipalRole);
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
    if (!window.confirm(`Assign the Principal role to ${person.full_name}? Their existing staff/teacher dashboard and permissions will remain available.`)) return;
    setBusyId(person.id); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('super_admin_appoint_principal', { p_staff_id: person.id, p_notes: 'Appointment made from Super Admin dashboard' });
    if (rpcError) setError(rpcError.message);
    else { setNotice(`${person.full_name} has been assigned the Principal role. Their original staff/teacher role remains unchanged.`); await loadData(); }
    setBusyId('');
  };

  const removePrincipalRole = async (person) => {
    if (!window.confirm(`Remove Principal access from ${person.full_name}? Their original staff/teacher role and dashboard will remain.`)) return;
    setBusyId(person.id); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('super_admin_remove_principal', { p_staff_id: person.id, p_reason: 'Principal assignment removed from Super Admin dashboard' });
    if (rpcError) setError(rpcError.message);
    else { setNotice(`Principal access has been removed from ${person.full_name}. Their original role remains active.`); await loadData(); }
    setBusyId('');
  };

  const saveInstitutionalDomain = async (event) => {
    event.preventDefault();
    const domain = domainInput.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!/^(?=.{4,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) { setError('Enter a valid domain such as gegschool.ng or gegschool.online.'); return; }
    if (!schoolSettings?.id) { setError('Create the school profile and school name before configuring institutional email.'); return; }
    if (schoolSettings.institutional_domain && schoolSettings.institutional_domain !== domain) { setError('Changing an existing domain requires the secure domain-migration operation. Contact the system administrator; do not overwrite the domain here.'); return; }
    setSavingDomain(true); setError(''); setNotice('');
    const { error: saveError } = await supabase.from('school_settings').update({ institutional_domain: domain, institutional_domain_configured_at: new Date().toISOString() }).eq('id', schoolSettings.id);
    if (saveError) setError(saveError.message); else { setSchoolSettings({ ...schoolSettings, institutional_domain: domain }); setNotice(`Institutional email domain configured: ${domain}. New staff and student accounts can now receive school login addresses.`); }
    setSavingDomain(false);
  };

  const submitEmployment = async (event) => {
    event.preventDefault(); setCreating(true); setError(''); setNotice('');
    try {
      if (!schoolSettings?.institutional_domain) throw new Error('Configure the school name and institutional domain before employing staff.');
      const payload = { ...form, role: 'staff', secondary_roles: [], full_name: form.full_name.trim(), phone: form.phone.trim() || null, designation: form.designation.trim() || null };
      const { data, error: functionError } = await supabase.functions.invoke('create-user-account', { body: payload });
      if (functionError) {
        let detail = functionError.message;
        try { const response = functionError.context; if (response?.json) { const body = await response.json(); detail = body.error || detail; } } catch { /* retain function message */ }
        throw new Error(detail);
      }
      if (!data?.user?.id) throw new Error(data?.error || 'The staff account was not created.');
      setModalOpen(false); setForm(EMPTY_FORM); setNotice(`${payload.full_name} has been employed. Institutional login: ${data.user.email}. Staff ID / initial temporary password: ${data.user.staff_id}. Give these credentials to the employee privately; they must change the password at first sign-in.`);
      await loadData();
    } catch (caught) { setError(caught.message || 'Staff employment failed.'); }
    finally { setCreating(false); }
  };


  const downloadStaffCsvTemplate = () => {
    const csv = 'full_name,phone,designation\n"Ada Okafor",08012345678,Mathematics Teacher\n"John Bello",08098765432,School Driver\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'staff_bulk_upload_template.csv'; link.click(); URL.revokeObjectURL(url);
  };

  const handleBulkCsv = async (event) => {
    const file = event.target.files?.[0];
    setBulkRows([]); setBulkReport(null); setBulkFileName(file?.name || '');
    if (!file) return;
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      let rows;
      if (ext === 'csv') {
        const parsed = await new Promise((resolve, reject) => Papa.parse(file, { header: true, skipEmptyLines: true, transformHeader: h => h.trim().toLowerCase(), complete: resolve, error: reject }));
        if (parsed.errors?.length) throw new Error(parsed.errors[0].message || 'Check the CSV format.');
        rows = parsed.data;
      } else if (['xlsx', 'xls'].includes(ext)) {
        const bytes = await file.arrayBuffer();
        const workbook = XLSX.read(bytes, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
        rows = rows.map(row => Object.fromEntries(Object.entries(row).map(([k,v]) => [String(k).trim().toLowerCase(), v])));
      } else throw new Error('Choose a .csv, .xlsx or .xls spreadsheet.');
      if (!rows.length || !Object.keys(rows[0] || {}).includes('full_name')) throw new Error('The first row must contain a full_name column.');
      const cleaned = rows.map((row, index) => ({ rowNumber: index + 2, full_name: String(row.full_name || '').trim(), phone: String(row.phone || '').trim(), designation: String(row.designation || '').trim() })).filter(row => row.full_name);
      if (!cleaned.length) throw new Error('No staff names were found.');
      setBulkRows(cleaned); setError('');
    } catch (e) { setError(e.message || 'The spreadsheet could not be read.'); }
    event.target.value = '';
  };

  const createBulkStaff = async () => {
    if (!schoolSettings?.institutional_domain) { setError('Configure the school name and institutional domain before employing staff.'); return; }
    if (!bulkRows.length) return;
    if (!window.confirm(`Create ${bulkRows.length} staff login account(s)? This action cannot be automatically undone.`)) return;
    setBulkBusy(true); setError(''); setNotice(''); setBulkReport(null);
    const results = [];
    for (const row of bulkRows.slice(0, 100)) {
      try {
        if (row.full_name.length > 120) throw new Error('Name exceeds 120 characters.');
        const { data, error: invokeError } = await supabase.functions.invoke('create-user-account', { body: {
          full_name: row.full_name, phone: row.phone || null, designation: row.designation || null,
          role: 'staff', secondary_roles: [],
        }});
        if (invokeError) {
          let detail = invokeError.message;
          try { if (invokeError.context?.json) { const body = await invokeError.context.json(); detail = body.error || detail; } } catch { /* keep function error */ }
          throw new Error(detail);
        }
        if (!data?.user?.id) throw new Error(data?.error || 'Account was not created.');
        results.push({ row: row.rowNumber, name: row.full_name, status: 'Created', email: data.user.email, staff_id: data.user.staff_id, temporaryPassword: data.user.temporary_password || data.user.staff_id });
      } catch (caught) { results.push({ row: row.rowNumber, name: row.full_name, status: 'Failed', error: caught.message || 'Unknown error' }); }
      setBulkReport([...results]);
    }
    const created = results.filter((r) => r.status === 'Created').length;
    setNotice(`Bulk employment completed: ${created} created, ${results.length - created} failed. Download or securely record the temporary credentials now.`);
    setBulkRows([]); setBulkBusy(false); await loadData();
  };

  const downloadBulkReport = () => {
    if (!bulkReport?.length) return;
    const csv = Papa.unparse(bulkReport);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'staff_bulk_upload_results.csv'; link.click(); URL.revokeObjectURL(url);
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

      <section className="bg-white border rounded-xl p-5 space-y-3"><div><h2 className="font-bold text-slate-900">Institutional email & school domain</h2><p className="text-sm text-slate-500 mt-1">The Super Admin must establish the school's recognized name and domain before recruiting staff. The Principal's account is also a staff identity.</p></div><div className="rounded-lg bg-slate-50 p-3 text-sm"><div><b>School:</b> {schoolSettings?.school_name || 'Not configured'}</div><div><b>Current domain:</b> {schoolSettings?.institutional_domain || 'Not configured'}</div><div className="text-xs text-slate-500 mt-1">Staff: name@staff.{schoolSettings?.institutional_domain || 'your-school-domain'} · Students: name@student.{schoolSettings?.institutional_domain || 'your-school-domain'}</div></div><form onSubmit={saveInstitutionalDomain} className="flex flex-col sm:flex-row gap-2"><input value={domainInput} onChange={e=>setDomainInput(e.target.value)} placeholder="gegschool.ng or gegschool.online" className="flex-1 border rounded-lg px-3 py-2 text-sm"/><button disabled={savingDomain || !!schoolSettings?.institutional_domain} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50">{savingDomain ? 'Saving…' : schoolSettings?.institutional_domain ? 'Domain configured' : 'Set school domain'}</button></form><p className="text-xs text-amber-700">Use a domain the school owns and has configured. This creates internal login identities, not external mailboxes. Domain changes must be performed through a controlled migration so existing accounts and messages remain linked.</p></section>

      <div className="grid sm:grid-cols-3 gap-4">
        {cards.map(({ label, value, icon: Icon }) => <div key={label} className="bg-white border rounded-xl p-5"><div className="flex items-center justify-between text-slate-500 text-sm"><span>{label}</span><Icon className="w-5 h-5 text-primary"/></div><div className="mt-3 text-2xl font-bold text-slate-900">{value}</div></div>)}
      </div>

      <section className="bg-white border rounded-xl p-5 space-y-4">
        <div><h2 className="font-bold text-slate-900">Mass staff upload (CSV / Excel)</h2><p className="text-sm text-slate-500 mt-1">Upload a CSV or Microsoft Excel (.xlsx/.xls) staff list. Use an AI assistant to prepare the template from your staff list. Each row creates a staff login using the same secure recruitment process as single-staff employment.</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={downloadStaffCsvTemplate} className="px-3 py-2 rounded-lg border text-sm font-semibold">Download CSV template</button><label className="px-3 py-2 rounded-lg bg-primary text-white text-sm font-semibold cursor-pointer">Choose spreadsheet<input type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={handleBulkCsv} className="hidden" /></label></div>
        <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800"><b>AI prompt:</b> “Convert this staff list into a spreadsheet with exactly these columns: full_name, phone, designation. Keep one employee per row and preserve phone numbers as text.” The system generates each institutional email and Staff ID. The Staff ID is the initial temporary password and is required again after an admin password reset.</div>
        {bulkFileName && <p className="text-xs text-slate-600">Selected: <b>{bulkFileName}</b> · {bulkRows.length} valid staff row(s)</p>}
        {bulkRows.length > 0 && <><div className="max-h-64 overflow-auto border rounded-lg"><table className="w-full text-xs"><thead className="bg-slate-50 sticky top-0"><tr><th className="p-2 text-left">#</th><th className="p-2 text-left">Full name</th><th className="p-2 text-left">Phone</th><th className="p-2 text-left">Designation</th></tr></thead><tbody>{bulkRows.slice(0,100).map((row) => <tr key={row.rowNumber} className="border-t"><td className="p-2">{row.rowNumber}</td><td className="p-2">{row.full_name}</td><td className="p-2">{row.phone || '—'}</td><td className="p-2">{row.designation || '—'}</td></tr>)}</tbody></table></div>{bulkRows.length > 100 && <p className="text-xs text-amber-700">Only the first 100 rows can be processed at a time. Split larger lists into multiple CSV files.</p>}<button type="button" disabled={bulkBusy || !schoolSettings?.institutional_domain} onClick={createBulkStaff} className="px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50">{bulkBusy ? 'Creating staff accounts…' : `Create ${Math.min(bulkRows.length,100)} staff accounts`}</button></>}
        {bulkReport?.length > 0 && <div className="space-y-2"><div className="flex flex-wrap justify-between items-center gap-2"><p className="text-sm font-semibold">Upload results · {bulkReport.filter((r) => r.status === 'Created').length} created · {bulkReport.filter((r) => r.status === 'Failed').length} failed</p><button type="button" onClick={downloadBulkReport} className="px-3 py-2 border rounded-lg text-xs font-semibold">Download results & temporary passwords</button></div><p className="text-xs text-amber-700">The results file contains temporary passwords (the generated Staff IDs) for newly created accounts. Store it securely and share credentials privately.</p><div className="max-h-40 overflow-auto text-xs">{bulkReport.map((r) => <p key={r.row} className={r.status === 'Created' ? 'text-emerald-700' : 'text-red-700'}>Row {r.row}: {r.name} — {r.status}{r.error ? `: ${r.error}` : ''}</p>)}</div></div>}
      </section>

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
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="text-left p-3">Employee</th><th className="text-left p-3">Position & access</th><th className="text-left p-3">Employment status</th><th className="text-right p-3">Actions</th></tr></thead><tbody className="divide-y">{staffList.map((person) => <tr key={person.id} className="align-top"><td className="p-3"><div className="font-semibold text-slate-900">{person.full_name}</div><div className="text-xs text-slate-500">{person.email || 'No email'}{person.staff_id ? ` · ${person.staff_id}` : ''}</div>{person.phone && <div className="text-xs text-slate-500">{person.phone}</div>}</td><td className="p-3"><div className="capitalize font-medium">{person.designation || 'Employee'}</div><div className="flex flex-wrap gap-1 mt-1"><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] capitalize">{(person.staff_category || 'unassigned').replaceAll('_', ' ')}</span><span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] capitalize">Base role: {person.role?.replaceAll('_', ' ')}{(person.secondary_roles || []).length ? ` · Additional: ${person.secondary_roles.join(', ').replaceAll('_', ' ')}` : ''}</span></div></td><td className="p-3"><span className={`inline-flex px-2 py-1 rounded-full text-xs font-semibold ${person.employment_status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{STATUS_LABELS[person.employment_status] || person.employment_status}</span>{person.employment_status_reason && <div className="text-xs text-slate-500 mt-1">{person.employment_status_reason}</div>}</td><td className="p-3"><div className="flex flex-wrap justify-end gap-2">{!hasPrincipalRole(person) && person.employment_status === 'active' && <button disabled={busyId === person.id} onClick={() => appointPrincipal(person)} className="px-2.5 py-1.5 rounded-md bg-primary text-white text-xs font-semibold disabled:opacity-50">Assign Principal</button>}{hasPrincipalRole(person) && <button disabled={busyId === person.id} onClick={() => removePrincipalRole(person)} className="px-2.5 py-1.5 rounded-md border border-amber-300 text-amber-800 text-xs font-semibold disabled:opacity-50">Remove Principal</button>}<select disabled={busyId === person.id} value={person.employment_status} onChange={(event) => changeStatus(person, event.target.value)} className="border rounded-md px-2 py-1.5 text-xs bg-white disabled:opacity-50" aria-label={`Employment status for ${person.full_name}`}><option value="active">Active</option><option value="suspended">Suspend</option><option value="on_leave">On leave</option><option value="terminated">Terminate</option></select></div></td></tr>)}</tbody></table></div>
        )}
      </section>

      <section className="bg-white border rounded-xl p-5 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold text-slate-900">School financial position</h2><p className="text-xs text-slate-500">Institution-wide expected fees, verified collections, outstanding balances and payroll.</p></div><Link to="/super-admin/finance" className="text-sm font-semibold text-primary">Open full finance records →</Link></div><FinancialOverview audience="super_admin" compact /></section>

      <section className="bg-white border rounded-xl overflow-hidden"><div className="p-5 border-b"><h2 className="font-bold text-slate-900">Principal appointment history</h2><p className="text-xs text-slate-500 mt-1">Leadership changes are retained for accountability.</p></div>{appointments.length === 0 ? <p className="p-5 text-sm text-slate-500">No Principal appointment has been recorded yet. Once you employ eligible staff, you can appoint a Principal from the employee register.</p> : <div className="divide-y">{appointments.map((item) => <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:justify-between gap-1"><div><p className="font-semibold text-sm">{item.principal?.full_name || 'Staff account'}</p><p className="text-xs text-slate-500">Appointed {new Date(item.appointed_at).toLocaleString()}</p></div><span className={`text-xs font-semibold ${item.ended_at ? 'text-slate-500' : 'text-emerald-700'}`}>{item.ended_at ? `Ended ${new Date(item.ended_at).toLocaleDateString()}` : 'Current Principal'}</span></div>)}</div>}</section>
      <p className="text-xs text-slate-500">Staff recruitment, employee records and employment status are controlled by the Super Admin. The Principal manages day-to-day school operations and academic staff responsibilities.</p>

      {modalOpen && <div className="fixed inset-0 z-50 bg-slate-950/50 p-3 sm:p-6 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="employ-title"><div className="bg-white w-full max-w-2xl max-h-[95vh] overflow-y-auto rounded-2xl shadow-2xl"><div className="p-5 border-b flex items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wide"><UserPlus className="w-4 h-4"/>Staff recruitment</div><h2 id="employ-title" className="text-xl font-bold text-slate-900 mt-1">Employ a new staff member</h2><p className="text-sm text-slate-500 mt-1">Enter the employee name and create their secure login. The system assigns a permanent Staff ID automatically; other employment details can be completed later.</p></div><button onClick={() => !creating && setModalOpen(false)} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Close"><X className="w-5 h-5"/></button></div>
        <form onSubmit={submitEmployment} className="p-5 space-y-5">
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Personal information</h3><div className="grid sm:grid-cols-2 gap-3"><label className="block sm:col-span-2"><span className="text-xs font-semibold text-slate-600">Full name *</span><div className="relative mt-1"><UserCog className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required maxLength={120} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Employee's full legal name"/></div></label><div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800 sm:col-span-2"><Mail className="w-4 h-4 inline mr-2"/>Email is generated automatically after employment using the configured school domain. No personal email is required.</div><label><span className="text-xs font-semibold text-slate-600">Phone number</span><div className="relative mt-1"><Phone className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Phone number"/></div></label></div></div>
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Employment information</h3><div className="grid sm:grid-cols-2 gap-3"><div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800 sm:col-span-2"><IdCard className="w-4 h-4 inline mr-2"/>Staff ID is generated automatically and permanently after creation (for example, PMC/staff/0001). It cannot be edited or reused.</div><label><span className="text-xs font-semibold text-slate-600">Designation (optional)</span><input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full border rounded-lg px-3 py-2.5 text-sm mt-1" placeholder="Can be assigned later"/></label></div><p className="sm:col-span-2 rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800">Job role is intentionally not selected during recruitment. After the employee is registered, the Principal assigns a category such as Teacher, Cleaner, Driver, Librarian or Finance Admin.</p></div>
          <div><h3 className="text-sm font-bold text-slate-800 mb-3">Login credentials</h3><label className="block"><span className="text-xs font-semibold text-slate-600">Temporary password * (minimum 8 characters)</span><div className="relative mt-1"><KeyRound className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input required minLength={8} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full border rounded-lg pl-9 pr-3 py-2.5 text-sm" placeholder="Create a temporary password"/></div><p className="text-xs text-slate-500 mt-1">The new employee will be required to change this password at first sign-in.</p></label></div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 border-t pt-4"><button type="button" disabled={creating} onClick={() => setModalOpen(false)} className="px-4 py-2.5 rounded-lg border text-sm font-semibold">Cancel</button><button type="submit" disabled={creating || !schoolSettings?.institutional_domain} className="px-4 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">{creating ? 'Creating employee account…' : 'Confirm employment & create account'}</button></div>
        </form></div></div>}
    </div>
  );
}
