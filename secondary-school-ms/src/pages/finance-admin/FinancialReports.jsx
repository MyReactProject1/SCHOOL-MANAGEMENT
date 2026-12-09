import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import DataTable from '../../components/common/DataTable';
import { formatNaira, formatDate } from '../../utils/formatters';

export default function FinancialReports() {
  const [debtors, setDebtors] = useState([]);
  const [payments, setPayments] = useState([]);

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase
        .from('invoices')
        .select('*, students(first_name, last_name, admission_number, guardian_phone), classes(name)')
        .neq('status', 'paid'),
      supabase
        .from('payments')
        .select('*, students(first_name, last_name, admission_number)')
        .order('payment_date', { ascending: false })
        .limit(200),
    ]).then(([{ data: d }, { data: p }]) => {
      setDebtors(d || []);
      setPayments(p || []);
    });
  }, []);

  const exportDebtorsCSV = () => {
    const header = 'Admission No,Student Name,Class,Guardian Phone,Total Billed,Amount Paid,Balance Due\n';
    const rows = debtors
      .map((r) => {
        const name = `${r.students?.first_name || ''} ${r.students?.last_name || ''}`.trim();
        const bal = Math.max(0, Number(r.total_amount) - Number(r.amount_paid));
        return `"${r.students?.admission_number || ''}","${name}","${r.classes?.name || ''}","${
          r.students?.guardian_phone || ''
        }",${r.total_amount},${r.amount_paid},${bal}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `debtors_report_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const debtorColumns = [
    { header: 'Admission No', render: (r) => r.students?.admission_number },
    { header: 'Student Name', render: (r) => `${r.students?.first_name || ''} ${r.students?.last_name || ''}` },
    { header: 'Class', render: (r) => r.classes?.name || '—' },
    { header: 'Guardian Phone', render: (r) => r.students?.guardian_phone || '—' },
    { header: 'Total Billed', render: (r) => formatNaira(r.total_amount) },
    { header: 'Balance Due', render: (r) => formatNaira(Math.max(0, Number(r.total_amount) - Number(r.amount_paid))) },
  ];

  const paymentColumns = [
    { header: 'Receipt No', accessor: 'receipt_number' },
    { header: 'Date', render: (r) => formatDate(r.payment_date) },
    { header: 'Student', render: (r) => `${r.students?.first_name || ''} ${r.students?.last_name || ''}` },
    { header: 'Method', render: (r) => <span className="capitalize">{r.payment_method?.replace('_', ' ')}</span> },
    { header: 'Amount', render: (r) => formatNaira(r.amount) },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Debtors & Financial Reports</h1>
          <p className="text-sm text-slate-500">Track pending balances and verified fee payment transactions.</p>
        </div>
        <button
          type="button"
          onClick={exportDebtorsCSV}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg"
        >
          <Download className="w-4 h-4" />
          <span>Export Debtors CSV</span>
        </button>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-slate-800">Outstanding Debtors List</h2>
        <DataTable columns={debtorColumns} data={debtors} searchPlaceholder="Search debtors..." />
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold text-slate-800">Recent Payment Transactions</h2>
        <DataTable columns={paymentColumns} data={payments} searchPlaceholder="Search receipts..." />
      </div>
    </div>
  );
}
