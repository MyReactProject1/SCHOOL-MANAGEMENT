import React, { useEffect, useState, useCallback } from 'react';
import { Wallet, Send, Download, CheckCircle2, Clock, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generatePayslipPDF } from '../../lib/pdfGenerator';
import { formatNaira, formatDate } from '../../utils/formatters';
import StatCard from '../../components/common/StatCard';
import Badge from '../../components/common/Badge';

export default function StaffPayroll() {
  const { user, roles } = useAuth();
  const canManagePayroll = roles.includes('finance_admin');
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();

  const [staffList, setStaffList] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    staff_id: '',
    pay_month: 'December 2026',
    basic_salary: '',
    allowances: '0',
    deductions: '0',
    payment_method: 'bank_transfer',
    payment_reference: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    if (!supabase) return;
    const [{ data: staff }, { data: sal }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id,full_name,email,staff_id,designation,staff_category,role,is_active,employment_status')
        .neq('role', 'student')
        .neq('role', 'super_admin')
        .order('staff_id', { ascending: true }),
      supabase
        .from('staff_salaries')
        .select('*, profiles:staff_id(id, full_name, staff_id, designation, email, staff_category)')
        .order('created_at', { ascending: false }),
    ]);
    setStaffList(staff || []);
    setSalaries(sal || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const basicNum = Number(form.basic_salary || 0);
  const allowNum = Number(form.allowances || 0);
  const deductNum = Number(form.deductions || 0);
  const netPay = Math.max(0, basicNum + allowNum - deductNum);

  const handleDisburseSalary = async (e) => {
    e.preventDefault();
    if (!form.staff_id || basicNum <= 0) {
      alert('Select an employee and enter a valid basic salary.');
      return;
    }

    setSubmitting(true);
    try {
      const refNo = `SAL-${Date.now()}`;
      const { error } = await supabase.from('staff_salaries').insert({
        reference_number: refNo,
        staff_id: form.staff_id,
        session_id: activeSession?.id || null,
        term_id: activeTerm?.id || null,
        pay_month: form.pay_month.trim(),
        basic_salary: basicNum,
        allowances: allowNum,
        deductions: deductNum,
        net_amount: netPay,
        payment_method: form.payment_method,
        payment_reference: form.payment_reference.trim() || null,
        notes: form.notes.trim() || null,
        status: 'assigned',
        notification_status: 'in_app_only',
        initiated_by: user?.id || null,
      });

      if (error) throw error;

      await logAction('ASSIGN_STAFF_SALARY', 'staff_salaries', refNo, {
        staff_id: form.staff_id,
        pay_month: form.pay_month,
        net_amount: netPay,
      });

      setForm((prev) => ({
        ...prev,
        staff_id: '',
        basic_salary: '',
        allowances: '0',
        deductions: '0',
        payment_reference: '',
        notes: '',
      }));
      await loadData();
      alert('Salary record saved. No money has moved through this app. After arranging payment offline, use Mark as Paid in the ledger so the employee can acknowledge receipt.');
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const paidSalaries = salaries.filter((r) => ['pending_acceptance', 'accepted'].includes(r.status));
  const totalDisbursed = paidSalaries.reduce((s, r) => s + Number(r.net_amount || 0), 0);
  const acceptedCount = salaries.filter((r) => r.status === 'accepted').length;
  const pendingCount = salaries.filter((r) => r.status === 'pending_acceptance').length;
  const recordedCount = salaries.filter((r) => r.status === 'assigned').length;

  const markAsPaid = async (salary) => {
    if (!window.confirm(`Confirm that ${formatNaira(salary.net_amount)} for ${salary.profiles?.full_name || 'this employee'} (${salary.pay_month}) has already been paid offline? This will notify the employee to acknowledge receipt.`)) return;
    try {
      const { error } = await supabase.rpc('finance_mark_salary_paid', { p_salary_id: salary.id, p_note: null });
      if (error) throw error;
      await logAction('MARK_SALARY_PAID_OFFLINE', 'staff_salaries', salary.reference_number, { pay_month: salary.pay_month, net_amount: salary.net_amount });
      await loadData();
    } catch (error) { alert(error.message); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Staff Payroll & Salary Disbursement</h1>
        <p className="text-sm text-slate-500">
          Keep salary records here. Payments happen offline: save the salary record first, then mark it paid only after the real-world payment has been made. The employee can acknowledge receipt in their own dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="Total Payroll Disbursed" value={formatNaira(totalDisbursed)} icon={Wallet} />
        <StatCard title="Accepted by Staff" value={acceptedCount} icon={CheckCircle2} />
        <StatCard title="Awaiting Staff Acknowledgement" value={pendingCount} icon={Clock} />
        <StatCard title="Salary Records Not Yet Marked Paid" value={recordedCount} icon={Clock} />
      </div>

      {/* Finance Admin records salary; Principal has read-only oversight. */}
      {canManagePayroll && <form onSubmit={handleDisburseSalary} className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">Assign / Record Staff Salary</h2>
          <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
            <Mail className="w-3.5 h-3.5 text-primary" />
            <span>Record keeping only · No payment API required</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Select Employee *</label>
            <select
              required
              value={form.staff_id}
              onChange={(e) => setForm({ ...form, staff_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Choose Staff Member...</option>
              {staffList.filter((st) => st.is_active && st.employment_status === 'active' && st.staff_category && st.staff_category !== 'unassigned').map((st) => (
                <option key={st.id} value={st.id}>
                  {st.staff_id ? `${st.staff_id} — ` : ''}
                  {st.full_name} ({String(st.staff_category || st.role).replaceAll('_', ' ')})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Salary Month / Period *</label>
            <input
              type="text"
              required
              placeholder="e.g. December 2026"
              value={form.pay_month}
              onChange={(e) => setForm({ ...form, pay_month: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Basic Salary (₦) *</label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              placeholder="150000"
              value={form.basic_salary}
              onChange={(e) => setForm({ ...form, basic_salary: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Allowances (₦)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.allowances}
              onChange={(e) => setForm({ ...form, allowances: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Deductions (₦)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.deductions}
              onChange={(e) => setForm({ ...form, deductions: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-center">
            <span className="text-[11px] text-slate-500">Net Salary Payable</span>
            <span className="text-base font-bold text-primary">{formatNaira(netPay)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Payment Method</label>
            <select
              value={form.payment_method}
              onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Bank / Transaction Reference</label>
            <input
              type="text"
              placeholder="e.g. NIP/20261209/8831"
              value={form.payment_reference}
              onChange={(e) => setForm({ ...form, payment_reference: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes (Optional)</label>
            <input
              type="text"
              placeholder="e.g. December salary + transport allowance"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'Saving salary record…' : 'Save Salary Record'}</span>
        </button>
      </form>}

      {/* Salary Ledger */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-bold text-slate-900">Salary Register & Offline Payment Acknowledgement</h2><p className="text-xs text-slate-500">'Marked paid' is an administrative record, not a bank or payment confirmation from this app.</p>

        {salaries.length === 0 ? (
          <p className="text-xs text-slate-500">No salary payments recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-2">Ref</th>
                  <th className="py-2">Staff Member</th>
                  <th className="py-2">Pay Period</th>
                  <th className="py-2">Net Amount</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {salaries.map((sal) => (
                  <tr key={sal.id}>
                    <td className="py-2.5 font-mono text-xs">{sal.reference_number}</td>
                    <td className="py-2.5">
                      <p className="font-semibold text-slate-800">{sal.profiles?.full_name}</p>
                      <p className="text-xs text-slate-400">{sal.profiles?.staff_id || 'Staff'}</p>
                    </td>
                    <td className="py-2.5 font-medium">{sal.pay_month}</td>
                    <td className="py-2.5 font-bold text-slate-900">{formatNaira(sal.net_amount)}</td>
                    <td className="py-2.5">
                      <Badge variant={sal.status === 'accepted' ? 'success' : sal.status === 'assigned' ? 'neutral' : sal.status === 'disputed' ? 'danger' : 'warning'}>
                        {sal.status === 'accepted' ? `Acknowledged (${formatDate(sal.accepted_at)})` : sal.status === 'assigned' ? 'Recorded · Not marked paid' : sal.status === 'disputed' ? 'Disputed · Review required' : 'Marked paid · Awaiting acknowledgement'}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {canManagePayroll && sal.status === 'assigned' && <button type="button" onClick={() => markAsPaid(sal)} className="mr-2 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800">Mark as Paid</button>}
                      <button
                        type="button"
                        onClick={() =>
                          generatePayslipPDF({
                            school: settings,
                            branding,
                            salary: sal,
                            staffProfile: sal.profiles,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-lg hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5 text-primary" />
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
