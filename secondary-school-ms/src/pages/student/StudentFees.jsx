import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!user || !supabase) return;
    supabase
      .from('students')
      .select('*')
      .eq('profile_id', user.id)
      .single()
      .then(({ data: st }) => {
        setStudent(st);
        if (st) {
          Promise.all([
            supabase
              .from('invoices')
              .select('*')
              .eq('student_id', st.id)
              .order('created_at', { ascending: false }),
            supabase
              .from('payments')
              .select('*, invoices(*)')
              .eq('student_id', st.id)
              .order('payment_date', { ascending: false }),
          ]).then(([{ data: invs }, { data: pays }]) => {
            setInvoices(invs || []);
            setPayments(pays || []);
          });
        }
      });
  }, [user]);

  const invoiceColumns = [
    { header: 'Invoice No', accessor: 'invoice_number' },
    { header: 'Total Amount', render: (r) => formatNaira(r.total_amount) },
    { header: 'Amount Paid', render: (r) => formatNaira(r.amount_paid) },
    {
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === 'paid' ? 'success' : r.status === 'partial' ? 'warning' : 'danger'}>
          {r.status}
        </Badge>
      ),
    },
  ];

  const paymentColumns = [
    { header: 'Receipt No', accessor: 'receipt_number' },
    { header: 'Date', render: (r) => formatDate(r.payment_date) },
    { header: 'Method', render: (r) => <span className="capitalize">{r.payment_method?.replace('_', ' ')}</span> },
    { header: 'Amount Paid', render: (r) => formatNaira(r.amount) },
    {
      header: 'Receipt',
      render: (r) => (
        <button
          type="button"
          onClick={() =>
            generateReceiptPDF({
              school: settings,
              branding,
              payment: r,
              student,
              invoice: r.invoices,
            })
          }
          className="text-xs font-medium text-primary hover:underline"
        >
          Download PDF
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">School Fees & Official Receipts</h1>
        <p className="text-sm text-slate-500">View your termly fee invoices and download verified payment receipts.</p>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-slate-800">My Invoices</h2>
        <DataTable columns={invoiceColumns} data={invoices} searchPlaceholder="Search invoices..." />
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-slate-800">Payment Receipts</h2>
        <DataTable columns={paymentColumns} data={payments} searchPlaceholder="Search receipts..." />
      </div>
    </div>
  );
}
