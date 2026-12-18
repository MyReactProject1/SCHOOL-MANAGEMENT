import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FileText, Users } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import StatCard from '../../components/common/StatCard';
import { formatNaira, formatDate } from '../../utils/formatters';

export default function FinancialOverview({ audience = 'super_admin', compact = false }) {
  const { activeSession } = useAcademicContext();
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [terms, setTerms] = useState([]);
  const [feeStructures, setFeeStructures] = useState([]);
  const [activeStudents, setActiveStudents] = useState([]);
  const [paymentCodes, setPaymentCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const load = async () => {
      setLoading(true); setError('');
      const [inv, pay, sal, term, structures, students, codes] = await Promise.all([
        supabase.from('invoices').select('id,student_id,session_id,term_id,total_amount,amount_paid,status,line_items,students(first_name,middle_name,last_name,admission_number,guardian_phone),classes(name),academic_terms(name)').order('created_at', { ascending: false }),
        supabase.from('payments').select('id,amount,payment_date,receipt_number,student_id,students(first_name,last_name,admission_number),invoices(session_id)').order('payment_date', { ascending: false }).limit(1000),
        supabase.from('staff_salaries').select('id,net_amount,status,pay_month,staff_id,session_id,profiles:staff_id(full_name,staff_id)').order('created_at', { ascending: false }),
        supabase.from('academic_terms').select('id,name,session_id').order('created_at'),
        supabase.from('fee_structures').select('id,class_id,session_id,term_id,amount,fee_categories(name)').order('created_at'),
        supabase.from('students').select('id,current_class_id').eq('status','active'),
        supabase.from('fee_payment_codes').select('id,amount,status,created_at,students(first_name,last_name,admission_number),invoices(session_id)').in('status',['pending_principal_approval','approved']),
      ]);
      const failed = [inv, pay, sal, term, structures, students, codes].find((r) => r.error);
      if (failed) setError(failed.error.message);
      if (!alive) return;
      setInvoices(inv.data || []); setPayments(pay.data || []); setSalaries(sal.data || []); setTerms(term.data || []);
      setFeeStructures(structures.data || []); setActiveStudents(students.data || []); setPaymentCodes(codes.data || []);
      setLoading(false);
    };
    load();
    return () => { alive = false; };
  }, [activeSession?.id]);

  const scopedInvoices = useMemo(() => activeSession?.id ? invoices.filter((i) => i.session_id === activeSession.id) : invoices, [invoices, activeSession?.id]);
  const expectedByTerm = useMemo(() => {
    const result = new Map();
    const sessionStructures = activeSession?.id ? feeStructures.filter((f) => f.session_id === activeSession.id) : [];
    sessionStructures.forEach((fee) => {
      const billedIds = new Set(scopedInvoices.filter((i) => i.class_id === fee.class_id && i.session_id === fee.session_id && i.term_id === fee.term_id).map((i) => i.student_id));
      const unbilledCount = activeStudents.filter((st) => st.current_class_id === fee.class_id && !billedIds.has(st.id)).length;
      result.set(fee.term_id, (result.get(fee.term_id) || 0) + Number(fee.amount || 0) * unbilledCount);
    });
    return result;
  }, [feeStructures, activeStudents, scopedInvoices, activeSession?.id]);
  const totals = useMemo(() => {
    const invoicedExpected = scopedInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
    const paid = scopedInvoices.reduce((s, i) => s + Number(i.amount_paid || 0), 0);
    const unbilledExpected = [...expectedByTerm.values()].reduce((s, v) => s + v, 0);
    return { expected: invoicedExpected + unbilledExpected, paid, balance: Math.max(0, invoicedExpected + unbilledExpected - paid) };
  }, [scopedInvoices, expectedByTerm]);
  const termRows = useMemo(() => {
    const ids = new Set([...scopedInvoices.map((i) => i.term_id), ...expectedByTerm.keys()]);
    return terms.filter((t) => ids.has(t.id) && (!activeSession?.id || t.session_id === activeSession.id)).map((t) => {
      const rows = scopedInvoices.filter((i) => i.term_id === t.id);
      const invoiced = rows.reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const paid = rows.reduce((s, i) => s + Number(i.amount_paid || 0), 0);
      const expected = invoiced + (expectedByTerm.get(t.id) || 0);
      return { ...t, expected, paid, owing: Math.max(0, expected - paid) };
    });
  }, [scopedInvoices, terms, expectedByTerm, activeSession?.id]);
  const debtors = useMemo(() => scopedInvoices.filter((i) => Number(i.total_amount) > Number(i.amount_paid)).sort((a, b) => (Number(b.total_amount)-Number(b.amount_paid)) - (Number(a.total_amount)-Number(a.amount_paid))), [scopedInvoices]);
  const owingStudents = new Set(debtors.map((i) => i.student_id)).size;
  const scopedPayments = activeSession?.id ? payments.filter((p) => p.invoices?.session_id === activeSession.id) : payments;
  const paidByStudent = useMemo(() => {
    const map = new Map();
    scopedPayments.forEach((p) => { const key = p.student_id; const current = map.get(key) || { student: p.students, amount: 0, count: 0, latest: p.payment_date }; current.amount += Number(p.amount || 0); current.count += 1; if (new Date(p.payment_date) > new Date(current.latest)) current.latest = p.payment_date; map.set(key, current); });
    return [...map.entries()].sort((a,b) => b[1].amount-a[1].amount);
  }, [scopedPayments]);
  const scopedCodes = activeSession?.id ? paymentCodes.filter((p) => p.invoices?.session_id === activeSession.id) : paymentCodes;
  const pendingApprovalAmount = scopedCodes.filter((p) => p.status === 'pending_principal_approval').reduce((sum,p) => sum + Number(p.amount || 0), 0);
  const approvedAwaitingRedemption = scopedCodes.filter((p) => p.status === 'approved').reduce((sum,p) => sum + Number(p.amount || 0), 0);
  const paidStudents = new Set(scopedInvoices.filter((i) => Number(i.amount_paid) > 0).map((i) => i.student_id)).size;
  const scopedSalaries = activeSession?.id ? salaries.filter((s) => s.session_id === activeSession.id) : salaries;
  const salaryTotals = scopedSalaries.reduce((a, s) => ({ expected: a.expected + Number(s.net_amount || 0), paid: a.paid + (s.status === 'accepted' ? Number(s.net_amount || 0) : 0), pending: a.pending + (s.status === 'accepted' ? 0 : Number(s.net_amount || 0)) }), { expected: 0, paid: 0, pending: 0 });
  const otherFeeOwing = useMemo(() => {
    const map = new Map();
    debtors.forEach((inv) => {
      const remainingRatio = Number(inv.total_amount) > 0 ? Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid)) / Number(inv.total_amount) : 0;
      (inv.line_items || []).forEach((item) => {
        const name = item.name || 'Other fee';
        map.set(name, (map.get(name) || 0) + Number(item.amount || 0) * remainingRatio);
      });
    });
    return [...map.entries()].sort((a,b) => b[1]-a[1]);
  }, [debtors]);

  return <div className="space-y-6">
    {!compact && <div><h2 className="text-xl font-bold text-slate-900">Financial Analysis {audience === 'super_admin' ? '& Institutional Oversight' : 'Overview'}</h2><p className="text-sm text-slate-500">{activeSession?.name || 'All recorded sessions'} · figures are calculated from generated invoices and verified payment records.</p></div>}
    {error && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Some finance data could not be loaded: {error}</div>}
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <StatCard title="Total Expected" value={formatNaira(totals.expected)} icon={FileText} />
      <StatCard title="Verified Money Received" value={formatNaira(totals.paid)} icon={CheckCircle2} />
      <StatCard title="Outstanding Fees" value={formatNaira(totals.balance)} icon={AlertCircle} />
      <StatCard title="Students With Balances" value={owingStudents} icon={Users} />
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="bg-white border rounded-xl p-5"><h3 className="font-bold text-slate-900">Expected fees by term</h3><p className="text-xs text-slate-500 mb-4">Includes generated student invoices plus fee structures multiplied by active, not-yet-invoiced students.</p>{loading ? <p className="text-sm text-slate-500">Loading financial records…</p> : termRows.length ? <div className="divide-y">{termRows.map((t) => <div key={t.id} className="py-3 grid grid-cols-3 gap-2 text-sm"><div className="font-semibold">{t.name}</div><div><span className="block text-[11px] text-slate-500">Expected</span>{formatNaira(t.expected)}</div><div><span className="block text-[11px] text-slate-500">Received</span>{formatNaira(t.paid)}<span className="block text-[11px] text-amber-700">Owing {formatNaira(t.owing)}</span></div></div>)}<div className="pt-3 flex justify-between font-bold text-sm"><span>Total</span><span>{formatNaira(totals.expected)}</span></div></div> : <p className="text-sm text-slate-500">No fee structures or invoices exist for this session yet. Configure term fees to populate expected totals.</p>}</section>
      <section className="bg-white border rounded-xl p-5"><h3 className="font-bold text-slate-900">Staff salary position</h3><p className="text-xs text-slate-500 mb-4">A salary is counted as paid only after the staff member acknowledges receipt.</p><div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500">Recorded payroll</span><p className="font-bold text-lg">{formatNaira(salaryTotals.expected)}</p></div><div className="rounded-lg bg-emerald-50 p-3"><span className="text-xs text-emerald-700">Acknowledged as paid</span><p className="font-bold text-lg text-emerald-800">{formatNaira(salaryTotals.paid)}</p></div><div className="rounded-lg bg-amber-50 p-3 col-span-2"><span className="text-xs text-amber-700">Awaiting staff acknowledgement / not confirmed paid</span><p className="font-bold text-lg text-amber-900">{formatNaira(salaryTotals.pending)}</p></div></div><div className="mt-4 divide-y">{scopedSalaries.slice(0,6).map((s) => <div key={s.id} className="py-2 flex justify-between gap-3 text-xs"><div><b>{s.profiles?.full_name || "Staff member"}</b><span className="block text-slate-500">{s.pay_month} · {s.status === "accepted" ? "Acknowledged paid" : "Not yet confirmed paid"}</span></div><b>{formatNaira(s.net_amount)}</b></div>)}</div></section>
    </div>
    <section className="bg-white border rounded-xl p-4 grid sm:grid-cols-2 gap-3"><div><p className="text-xs text-slate-500">Payment records awaiting Principal approval</p><p className="text-lg font-bold">{formatNaira(pendingApprovalAmount)}</p></div><div><p className="text-xs text-slate-500">Approved codes awaiting student redemption</p><p className="text-lg font-bold">{formatNaira(approvedAwaitingRedemption)}</p></div></section>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="bg-white border rounded-xl p-5"><h3 className="font-bold text-slate-900">Students who have paid</h3><p className="text-xs text-slate-500 mb-3">{paidStudents} students have at least one verified payment record in this session.</p><div className="max-h-72 overflow-auto divide-y">{paidByStudent.slice(0,12).map(([id, row]) => <div key={id} className="py-2 flex justify-between gap-3 text-sm"><div><p className="font-medium">{row.student?.first_name} {row.student?.last_name}</p><p className="text-xs text-slate-500">{row.student?.admission_number} · {row.count} payment(s) · Last: {formatDate(row.latest)}</p></div><b className="whitespace-nowrap">{formatNaira(row.amount)}</b></div>)}{!paidByStudent.length && <p className="text-sm text-slate-500 py-3">No verified payments recorded yet.</p>}</div></section>
      <section className="bg-white border rounded-xl p-5"><h3 className="font-bold text-slate-900">Outstanding by fee type</h3><p className="text-xs text-slate-500 mb-3">Estimated allocation of outstanding invoice balances across fee line items.</p><div className="divide-y">{otherFeeOwing.map(([name, amount]) => <div key={name} className="py-2 flex justify-between text-sm"><span>{name}</span><b>{formatNaira(amount)}</b></div>)}{!otherFeeOwing.length && <p className="text-sm text-slate-500 py-3">No outstanding fee items.</p>}</div></section>
    </div>
    <section className="bg-white border rounded-xl p-5"><div className="flex flex-wrap items-center justify-between gap-2 mb-3"><div><h3 className="font-bold text-slate-900">Students owing school fees</h3><p className="text-xs text-slate-500">Outstanding invoice balances, including part-payments.</p></div>{audience === 'super_admin' ? <Link to="/super-admin/finance" className="text-xs text-primary font-semibold">Open full finance register</Link> : audience === 'principal' ? <Link to="/principal/finance-approvals" className="text-xs text-primary font-semibold">Review payment approvals</Link> : <Link to="/finance/reports" className="text-xs text-primary font-semibold">Open reports</Link>}</div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500 border-b"><th className="py-2">Student</th><th>Class</th><th>Invoice total</th><th>Paid</th><th>Balance</th></tr></thead><tbody>{debtors.slice(0,12).map((i) => <tr key={i.id} className="border-b last:border-0"><td className="py-2">{i.students?.first_name} {i.students?.last_name}<span className="block text-xs text-slate-500">{i.students?.admission_number}</span></td><td>{i.classes?.name || '—'}</td><td>{formatNaira(i.total_amount)}</td><td>{formatNaira(i.amount_paid)}</td><td className="font-semibold text-amber-700">{formatNaira(Number(i.total_amount)-Number(i.amount_paid))}</td></tr>)}</tbody></table>{!debtors.length && <p className="text-sm text-slate-500 py-3">No outstanding invoices.</p>}</div></section>
  </div>;
}
