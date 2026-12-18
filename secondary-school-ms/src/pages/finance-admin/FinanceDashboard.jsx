import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LockKeyhole, ClipboardCheck } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import FinancialOverview from '../common/FinancialOverview';
import StaffSalarySummary from '../../components/common/StaffSalarySummary';

export default function FinanceDashboard() {
  const { activeSession, activeTerm } = useAcademicContext();
  const [pending, setPending] = useState(0);
  const [locking, setLocking] = useState(false);
  const [notice, setNotice] = useState('');
  const loadPending = async () => {
    const { count } = await supabase.from('fee_payment_codes').select('*', { count: 'exact', head: true }).eq('status', 'pending_principal_approval');
    setPending(count || 0);
  };
  useEffect(() => { loadPending(); }, []);
  const lockOwing = async () => {
    if (!activeSession?.id || !activeTerm?.id) { setNotice('An active academic session and term are required.'); return; }
    if (!window.confirm('Apply a fee hold to every student with an outstanding invoice for the active term?')) return;
    setLocking(true); setNotice('');
    const { data, error } = await supabase.rpc('finance_lock_students_with_outstanding_fees', { p_session_id: activeSession.id, p_term_id: activeTerm.id, p_reason: 'Outstanding fees at the school fee restriction checkpoint' });
    setNotice(error ? error.message : `Fee holds applied to ${data || 0} student account(s).`); setLocking(false);
  };
  return <div className="space-y-6"><FinancialOverview audience="finance_admin"/><div className="grid sm:grid-cols-2 gap-4"><Link to="/finance/payments" className="bg-white border rounded-xl p-4 flex items-center gap-3"><ClipboardCheck className="w-6 h-6 text-primary"/><div><p className="font-bold">Payment code requests</p><p className="text-xs text-slate-500">{pending} record(s) awaiting Principal approval</p></div></Link><div className="bg-white border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold">Fee account restrictions</p><p className="text-xs text-slate-500">Apply a fee hold to students still owing for the active term.</p></div><button onClick={lockOwing} disabled={locking} className="inline-flex items-center gap-2 rounded-lg bg-amber-700 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"><LockKeyhole className="w-4 h-4"/>{locking ? 'Applying…' : 'Lock owing accounts'}</button></div></div>{notice && <p className="p-3 rounded-lg bg-blue-50 text-blue-800 text-sm">{notice}</p>}<StaffSalarySummary/></div>;
}
