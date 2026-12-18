import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { formatNaira, formatDate } from '../../utils/formatters';
import Badge from './Badge';

export default function StaffSalarySummary() {
  const { user } = useAuth();
  const [salary, setSalary] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!supabase || !user?.id) return undefined;
    supabase.from('staff_salaries').select('id,pay_month,net_amount,status,paid_at,accepted_at,reference_number,created_at')
      .eq('staff_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (alive) { setSalary(data || null); setLoaded(true); } });
    return () => { alive = false; };
  }, [user?.id]);
  const status = salary?.status === 'accepted' ? 'Receipt acknowledged' : salary?.status === 'pending_acceptance' ? 'Marked paid · Awaiting acknowledgement' : salary?.status === 'assigned' ? 'Recorded · Not yet marked paid' : salary?.status === 'disputed' ? 'Under review' : 'No salary record';
  return <section className="bg-white border rounded-xl p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-bold text-slate-900 flex items-center gap-2"><Wallet className="w-4 h-4 text-primary"/>My Salary</h2><Link to="/my-payslips" className="text-xs text-primary font-semibold">Open salary records</Link></div>{!loaded ? <p className="text-sm text-slate-500 mt-3">Loading salary record…</p> : !salary ? <p className="text-sm text-slate-500 mt-3">No salary record has been assigned to you yet.</p> : <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold text-slate-900">{salary.pay_month}</p><p className="text-xs text-slate-500">{salary.reference_number}{salary.paid_at ? ` · Marked paid ${formatDate(salary.paid_at)}` : ''}</p><p className="text-xl font-bold text-primary mt-1">{formatNaira(salary.net_amount)}</p></div><Badge variant={salary.status === 'accepted' ? 'success' : salary.status === 'pending_acceptance' ? 'warning' : salary.status === 'disputed' ? 'danger' : 'neutral'}>{status}</Badge></div>}</section>;
}
