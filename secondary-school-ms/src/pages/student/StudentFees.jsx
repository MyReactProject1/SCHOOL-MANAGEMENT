import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';
import { generateReceiptPDF } from '../../lib/pdfGenerator';
import DataTable from '../../components/common/DataTable';
import Badge from '../../components/common/Badge';
import { formatNaira, formatDate } from '../../utils/formatters';

export default function StudentFees() {
  const { user } = useAuth();
  const { settings, branding } = useSchool();
  const [student, setStudent] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [feeHolds, setFeeHolds] = useState([]);
  const [paymentCode, setPaymentCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadRecords = useCallback(async (studentId) => {
    if (!studentId) return;
    const [inv, pay, holds] = await Promise.all([
      supabase.from('invoices').select('*, academic_terms(name)').eq('student_id', studentId).order('created_at', { ascending: false }),
      supabase.from('payments').select('*, invoices(*)').eq('student_id', studentId).order('payment_date', { ascending: false }),
      supabase.from('student_fee_access_locks').select('*').eq('student_id', studentId).eq('is_locked', true),
    ]);
    setInvoices(inv.data || []); setPayments(pay.data || []); setFeeHolds(holds.data || []);
  }, []);

  useEffect(() => {
    if (!user || !supabase) return;
    supabase.from('students').select('*').eq('profile_id', user.id).single().then(({ data: st }) => {
      setStudent(st); if (st) loadRecords(st.id);
    });
  }, [user, loadRecords]);

  const redeemCode = async (event) => {
    event.preventDefault(); setError(''); setMessage('');
    if (!paymentCode.trim()) return;
    setRedeeming(true);
    const { error: rpcError } = await supabase.rpc('student_redeem_payment_code', { p_code: paymentCode.trim().toUpperCase() });
    if (rpcError) setError(rpcError.message);
    else { setMessage('Payment verified successfully. Your fee balance and payment history have been updated.'); setPaymentCode(''); await loadRecords(student.id); }
    setRedeeming(false);
  };

  const invoiceColumns = [
    { header: 'Invoice No', accessor: 'invoice_number' },
    { header: 'Term', render: (r) => r.academic_terms?.name || '—' },
    { header: 'Total Amount', render: (r) => formatNaira(r.total_amount) },
    { header: 'Amount Paid', render: (r) => formatNaira(r.amount_paid) },
    { header: 'Balance', render: (r) => formatNaira(Math.max(0, Number(r.total_amount)-Number(r.amount_paid))) },
    { header: 'Status', render: (r) => <Badge variant={r.status === 'paid' ? 'success' : r.status === 'partial' ? 'warning' : 'danger'}>{r.status}</Badge> },
  ];
  const paymentColumns = [
    { header: 'Receipt No', accessor: 'receipt_number' },
    { header: 'Date', render: (r) => formatDate(r.payment_date) },
    { header: 'Method', render: (r) => <span className="capitalize">{r.payment_method?.replace('_', ' ')}</span> },
    { header: 'Amount Paid', render: (r) => formatNaira(r.amount) },
    { header: 'Receipt', render: (r) => <button type="button" onClick={() => generateReceiptPDF({ school: settings, branding, payment: r, student, invoice: r.invoices })} className="text-xs font-medium text-primary hover:underline">Download PDF</button> },
  ];

  return <div className="space-y-8">
    <div><h1 className="text-2xl font-bold text-slate-900">School Fees & Official Receipts</h1><p className="text-sm text-slate-500">View invoices, redeem a Finance Office payment code and download verified receipts.</p></div>
    {feeHolds.length > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4"><h2 className="font-bold text-amber-900">School fee account restriction</h2><p className="text-sm text-amber-800 mt-1">Your account has an outstanding-fee hold. Contact the Finance Office or redeem an approved payment code. Any school access restrictions are subject to the school's published fee policy.</p></div>}
    <form onSubmit={redeemCode} className="bg-white p-5 rounded-xl border space-y-3"><div><h2 className="font-bold text-slate-900">Input Payment Code</h2><p className="text-sm text-slate-500">Enter the one-time code issued by the Finance Office after your payment record has been approved by the Principal.</p></div><div className="flex flex-col sm:flex-row gap-2"><input value={paymentCode} onChange={(e) => setPaymentCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,10))} maxLength={10} minLength={10} placeholder="10-character payment code" className="flex-1 border rounded-lg px-3 py-2.5 font-mono tracking-widest uppercase"/><button disabled={redeeming || paymentCode.length !== 10} className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50">{redeeming ? 'Verifying…' : 'Verify & Update Payment'}</button></div>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}{message && <p role="status" className="text-sm text-emerald-700">{message}</p>}</form>
    <div className="space-y-3"><h2 className="font-semibold text-slate-800">My Invoices</h2><DataTable columns={invoiceColumns} data={invoices} searchPlaceholder="Search invoices..."/></div>
    <div className="space-y-3"><h2 className="font-semibold text-slate-800">Payment Receipts</h2><DataTable columns={paymentColumns} data={payments} searchPlaceholder="Search receipts..."/></div>
  </div>;
}
