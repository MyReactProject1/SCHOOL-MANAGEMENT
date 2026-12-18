import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import DataTable from '../../components/common/DataTable';
import Badge from '../../components/common/Badge';
import { formatNaira } from '../../utils/formatters';

export default function InvoiceManager() {
  const { activeSession, activeTerm } = useAcademicContext();
  const { logAction } = useAuditLog();
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [invoices, setInvoices] = useState([]);

  const loadInvoices = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('invoices')
      .select('*, students(first_name, last_name, admission_number), classes(name)')
      .order('created_at', { ascending: false });
    setInvoices(data || []);
  };

  useEffect(() => {
    if (!supabase) return;
    supabase.from('classes').select('*').order('level_order').then(({ data }) => setClasses(data || []));
    loadInvoices();
  }, []);

  const generateForClass = async () => {
    if (!selectedClass || !activeSession || !activeTerm || !supabase) return;
    const [{ data: fees }, { data: students }, { data: existingInv }] = await Promise.all([
      supabase
        .from('fee_structures')
        .select('amount, fee_categories(name)')
        .eq('class_id', selectedClass)
        .eq('session_id', activeSession.id)
        .eq('term_id', activeTerm.id),
      supabase.from('students').select('id').eq('current_class_id', selectedClass).eq('status', 'active'),
      supabase
        .from('invoices')
        .select('student_id')
        .eq('session_id', activeSession.id)
        .eq('term_id', activeTerm.id),
    ]);

    const lineItems = (fees || []).map((f) => ({
      name: f.fee_categories?.name || 'School Fee',
      amount: Number(f.amount || 0),
    }));
    const totalAmount = lineItems.reduce((sum, item) => sum + item.amount, 0);

    if (totalAmount <= 0 || !students?.length) {
      alert('Ensure fee structure and active students exist for this class and active term.');
      return;
    }

    const billedStudentIds = new Set((existingInv || []).map((i) => i.student_id));
    const unbilledStudents = students.filter((st) => !billedStudentIds.has(st.id));

    if (unbilledStudents.length === 0) {
      alert('All active students in this class already have invoices for the current term.');
      return;
    }

    const newInvoices = unbilledStudents.map((st, idx) => ({
      invoice_number: `INV-${Date.now()}-${idx + 1}`,
      student_id: st.id,
      class_id: selectedClass,
      session_id: activeSession.id,
      term_id: activeTerm.id,
      total_amount: totalAmount,
      amount_paid: 0,
      status: 'unpaid',
      line_items: lineItems,
    }));

    const { error } = await supabase.from('invoices').insert(newInvoices);
    if (error) {
      alert(error.message);
      return;
    }

    await logAction('GENERATE_CLASS_INVOICES', 'invoices', selectedClass, { count: newInvoices.length });
    alert(`Generated ${newInvoices.length} itemized invoice(s).`);
    loadInvoices();
  };

  const columns = [
    { header: 'Invoice No', accessor: 'invoice_number' },
    { header: 'Student', render: (r) => `${r.students?.first_name || ''} ${r.students?.last_name || ''}` },
    { header: 'Class', render: (r) => r.classes?.name || '—' },
    { header: 'Total', render: (r) => formatNaira(r.total_amount) },
    { header: 'Paid', render: (r) => formatNaira(r.amount_paid) },
    {
      header: 'Balance',
      render: (r) => formatNaira(Math.max(0, Number(r.total_amount) - Number(r.amount_paid))),
    },
    {
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === 'paid' ? 'success' : r.status === 'partial' ? 'warning' : 'danger'}>
          {r.status}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Invoice Manager</h1>
        <p className="text-sm text-slate-500">Batch generate itemized termly fee invoices per class.</p>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap gap-3 items-center">
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Class to Bill</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <button
          onClick={generateForClass}
          className="px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg"
        >
          Generate Class Invoices
        </button>
      </div>

      <DataTable columns={columns} data={invoices} searchPlaceholder="Search invoices..." />
    </div>
  );
}
