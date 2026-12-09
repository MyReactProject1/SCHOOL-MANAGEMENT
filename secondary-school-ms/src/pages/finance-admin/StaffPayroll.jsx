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
  const { user } = useAuth();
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
        .select('*')
        .neq('role', 'student')
        .order('staff_id', { ascending: true }),
      supabase
        .from('staff_salaries')
        .select('*, profiles:staff_id(id, full_name, staff_id, designation, email)')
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
      alert('Select a staff member and enter a valid basic salary.');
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
        status: 'pending_acceptance',
        notification_status: 'queued_for_resend',
        initiated_by: user?.id || null,
      });

      if (error) throw error;

      await logAction('INITIATE_SALARY_PAYMENT', 'staff_salaries', refNo, {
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
      alert('Salary disbursement initiated! The staff member can now click Accept in their portal to complete the transaction.');
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const totalDisbursed = salaries.reduce((s, r) => s + Number(r.net_amount || 0), 0);
  const acceptedCount = salaries.filter((r) => r.status === 'accepted').length;
  const pendingCount = salaries.filter((r) => r.status === 'pending_acceptance').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Staff Payroll & Salary Disbursement</h1>
        <p className="text-sm text-slate-500">
          Initiate salary payments to teachers and administrative staff. Once the staff member clicks <strong>Accept</strong> in their portal, the transaction completes.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Payroll Disbursed" value={formatNaira(totalDisbursed)} icon={Wallet} />
        <StatCard title="Accepted by Staff" value={acceptedCount} icon={CheckCircle2} />
        <StatCard title="Awaiting Staff Acceptance" value={pendingCount} icon={Clock} />
      </div>

      {/* Disburse Salary Form */}
      <form onSubmit={handleDisburseSalary} className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">Initiate New Salary Payment</h2>
          <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
            <Mail className="w-3.5 h-3.5 text-primary" />
            <span>Email alerts queued (Resend integration ready)</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Select Staff / Teacher *</label>
            <select
              required
              value={form.staff_id}
              onChange={(e) => setForm({ ...form, staff_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Choose Staff Member...</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.staff_id ? `${st.staff_id} — ` : ''}
                  {st.full_name} ({st.role.replace('_', ' ')}) {!st.is_active ? '[Deactivated]' : ''}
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          <span>{submitting ? 'Disbursing...' : 'Pay Salary & Send for Staff Acceptance'}</span>
        </button>
      </form>

      {/* Salary Ledger */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-bold text-slate-900">Salary Disbursement Ledger</h2>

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
                  <th className="py-2 text-right">Payslip</th>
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
                      <Badge variant={sal.status === 'accepted' ? 'success' : 'warning'}>
                        {sal.status === 'accepted'
                          ? `Accepted (${formatDate(sal.accepted_at)})`
                          : 'Pending Staff Acceptance'}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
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
