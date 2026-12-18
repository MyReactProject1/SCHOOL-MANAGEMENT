import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generateReceiptPDF } from '../../lib/pdfGenerator';
import ReceiptPreview from '../../components/documents/ReceiptPreview';
import { formatNaira } from '../../utils/formatters';

export default function PaymentCollection() {
  const { user } = useAuth();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();
  const [invoices, setInvoices] = useState([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [lastReceipt, setLastReceipt] = useState(null);
  const [issuedCode, setIssuedCode] = useState('');
  const [codeNotice, setCodeNotice] = useState('');

  const loadInvoices = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('invoices')
      .select('*, students(*)')
      .neq('status', 'paid')
      .order('created_at', { ascending: false });
    setInvoices(data || []);
  };

  useEffect(() => {
    loadInvoices();
  }, []);

  const selectedInvoice = invoices.find((i) => i.id === selectedInvoiceId);
  const remainingBalance = selectedInvoice
    ? Math.max(0, Number(selectedInvoice.total_amount) - Number(selectedInvoice.amount_paid))
    : 0;

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!selectedInvoice || !supabase) return;
    const numericAmount = Number(amount);
    if (numericAmount <= 0 || numericAmount > remainingBalance) {
      alert(`Enter an amount between ₦1 and ${formatNaira(remainingBalance)}.`);
      return;
    }
    const { data: code, error } = await supabase.rpc('finance_issue_student_payment_code', {
      p_invoice_id: selectedInvoice.id,
      p_amount: numericAmount,
      p_payment_method: method,
      p_reference: reference.trim() || null,
      p_notes: null,
    });
    if (error) { alert(error.message); return; }
    setIssuedCode(code);
    setCodeNotice('Payment record submitted for Principal approval. Give this one-time code to the student after approval; the invoice updates only when the student redeems it.');
    await logAction('ISSUE_STUDENT_PAYMENT_CODE', 'fee_payment_codes', selectedInvoice.id, { amount: numericAmount, method });
    setAmount(''); setReference(''); loadInvoices();
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payment Collection</h1>
        <p className="text-sm text-slate-500">
          Record an offline payment only after checking the cash, bank-transfer or POS evidence. Submit the entry for Principal approval, then issue a one-time 10-character student code. No payment gateway, bank API or POS API is connected.
        </p>
      </div>

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">All money changes hands outside this app. The Finance Officer manually enters the verified offline transaction details; the system stores the school record, approval history and audit trail only.</div>
      <form onSubmit={handleRecordPayment} className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <select
          required
          value={selectedInvoiceId}
          onChange={(e) => setSelectedInvoiceId(e.target.value)}
          className="w-full px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Unpaid / Partial Invoice</option>
          {invoices.map((inv) => (
            <option key={inv.id} value={inv.id}>
              {inv.invoice_number} — {inv.students?.first_name} {inv.students?.last_name} (Bal:{' '}
              {formatNaira(inv.total_amount - inv.amount_paid)})
            </option>
          ))}
        </select>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input
            type="number"
            required
            min="1"
            max={remainingBalance || undefined}
            step="0.01"
            placeholder="Amount Paid (₦)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="bank_transfer">Bank Transfer</option>
            <option value="pos">POS Terminal</option>
            <option value="cash">Cash</option>
          </select>
          <input
            type="text"
            placeholder="Teller / Transfer Ref"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          />
        </div>

        <button type="submit" className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-lg">
          Generate Payment Code & Submit for Approval
        </button>
      </form>

      {issuedCode && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-2"><p className="font-bold text-emerald-900">One-time student payment code</p><div className="font-mono text-2xl tracking-[0.25em] font-extrabold text-emerald-950">{issuedCode}</div><p className="text-sm text-emerald-800">{codeNotice}</p><button type="button" onClick={() => { navigator.clipboard?.writeText(issuedCode); }} className="text-xs font-semibold underline text-emerald-900">Copy code</button></div>}
      {lastReceipt && (
        <div className="space-y-4">
          <ReceiptPreview {...lastReceipt} />
          <div className="text-center">
            <button
              onClick={() => generateReceiptPDF({ school: settings, branding, ...lastReceipt })}
              className="px-5 py-2 bg-slate-800 text-white text-sm rounded-lg"
            >
              Download PDF Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
