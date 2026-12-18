import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { formatNaira, formatDate } from '../../utils/formatters';

export default function FinancePaymentApprovals() {
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from('fee_payment_codes')
      .select('id,amount,payment_method,payment_reference,notes,created_at,students(first_name,middle_name,last_name,admission_number),invoices(invoice_number,classes(name))')
      .eq('status', 'pending_principal_approval').order('created_at', { ascending: true });
    if (queryError) setError(queryError.message); else { setError(''); setRequests(data || []); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const review = async (row, approve) => {
    setBusy(row.id); setError(''); setNotice('');
    const { error: rpcError } = await supabase.rpc('principal_review_student_payment_code', { p_code_id: row.id, p_approve: approve, p_reason: null });
    if (rpcError) setError(rpcError.message);
    else setNotice(approve ? 'Payment record approved. The student can now redeem the one-time code.' : 'Payment record rejected. The student cannot redeem its code.');
    await load(); setBusy('');
  };
  return <div className="space-y-5"><div className="flex items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Payment Verification Approvals</h1><p className="text-sm text-slate-500">Review payment records submitted by the Finance Officer before students can redeem their codes.</p></div><button onClick={load} className="inline-flex items-center gap-2 border rounded-lg px-3 py-2 text-sm"><RefreshCw className="w-4 h-4"/>Refresh</button></div>{error && <p className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</p>}{notice && <p className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm">{notice}</p>}<div className="bg-white border rounded-xl overflow-hidden">{requests.length ? <div className="divide-y">{requests.map((r) => <article key={r.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3"><div><p className="font-semibold">{r.students?.first_name} {r.students?.middle_name || ''} {r.students?.last_name}</p><p className="text-xs text-slate-500">{r.students?.admission_number} · {r.invoices?.invoice_number} · {r.invoices?.classes?.name || 'Class not listed'}</p><p className="text-xs text-slate-500 mt-1">{String(r.payment_method || '').replaceAll('_',' ')} · {r.payment_reference || 'No payment reference'} · {formatDate(r.created_at)}</p></div><div className="flex items-center gap-3"><b>{formatNaira(r.amount)}</b><button disabled={busy === r.id} onClick={() => review(r, true)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"><CheckCircle2 className="w-4 h-4"/>Approve</button><button disabled={busy === r.id} onClick={() => review(r, false)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-50"><XCircle className="w-4 h-4"/>Reject</button></div></article>)}</div> : <p className="p-6 text-sm text-slate-500">There are no payment records awaiting your approval.</p>}</div></div>;
}
