import React, { useEffect, useState, useCallback } from 'react';
import { Wallet, CheckCircle2, Download, Clock } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generatePayslipPDF } from '../../lib/pdfGenerator';
import { formatNaira, formatDate } from '../../utils/formatters';
import Badge from '../../components/common/Badge';

export default function MyPayslips() {
  const { user, profile } = useAuth();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();

  const [salaries, setSalaries] = useState([]);
  const [acceptingId, setAcceptingId] = useState(null);

  const loadSalaries = useCallback(async () => {
    if (!supabase || !user?.id) return;
    const { data } = await supabase
      .from('staff_salaries')
      .select('*')
      .eq('staff_id', user.id)
      .order('created_at', { ascending: false });
    setSalaries(data || []);
  }, [user?.id]);

  useEffect(() => {
    loadSalaries();
  }, [loadSalaries]);

  const handleAccept = async (salary) => {
    setAcceptingId(salary.id);
    try {
      const { error } = await supabase.rpc('staff_acknowledge_salary', { p_salary_id: salary.id });

      if (error) throw error;

      await logAction('ACCEPT_SALARY_PAYMENT', 'staff_salaries', salary.reference_number, {
        pay_month: salary.pay_month,
        net_amount: salary.net_amount,
      });
      await loadSalaries();
    } catch (err) {
      alert(err.message);
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Salary & Payslips</h1>
        <p className="text-sm text-slate-500">
          Finance records salary amounts here after arranging payment offline. Only click acknowledge after you have actually received the money.
        </p>
      </div>

      {salaries.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          No salary records found for {profile?.full_name || 'your account'} yet.
        </div>
      ) : (
        <div className="space-y-4">
          {salaries.map((sal) => {
            const isPending = sal.status === 'pending_acceptance';
            const isAssigned = sal.status === 'assigned';
            return (
              <div
                key={sal.id}
                className={`bg-white p-5 rounded-xl border ${
                  isPending ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-slate-200'
                } flex flex-wrap items-center justify-between gap-4`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Wallet className="w-4 h-4 text-primary" />
                    <span className="font-bold text-slate-900 text-base">{sal.pay_month}</span>
                    <span className="text-xs font-mono text-slate-500">{sal.reference_number}</span>
                    <Badge variant={isPending ? 'warning' : isAssigned ? 'neutral' : sal.status === 'disputed' ? 'danger' : 'success'}>
                      {isPending ? 'Marked Paid — Awaiting Your Acknowledgement' : isAssigned ? 'Salary Recorded — Not Yet Marked Paid' : sal.status === 'disputed' ? 'Under Review' : 'Receipt Acknowledged'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                    <span>Basic: <strong>{formatNaira(sal.basic_salary)}</strong></span>
                    <span>Allowances: <strong className="text-emerald-700">+{formatNaira(sal.allowances)}</strong></span>
                    <span>Deductions: <strong className="text-red-600">-{formatNaira(sal.deductions)}</strong></span>
                    <span>Method: <strong className="uppercase">{String(sal.payment_method).replace('_', ' ')}</strong></span>
                  </div>

                  <p className="text-sm font-bold text-primary">
                    Net Salary: {formatNaira(sal.net_amount)}
                  </p>

                  <p className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>
                      Salary recorded {formatDate(sal.initiated_at)}{sal.paid_at ? ` · Marked paid ${formatDate(sal.paid_at)}` : ''}
                      {sal.accepted_at ? ` • Accepted on ${formatDate(sal.accepted_at)}` : ''}
                    </span>
                  </p>
                  {sal.notes && <p className="text-xs text-slate-500 italic">Note: {sal.notes}</p>}
                </div>

                <div className="flex items-center gap-2">
                  {isPending ? (
                    <button
                      type="button"
                      disabled={acceptingId === sal.id}
                      onClick={() => handleAccept(sal)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white text-xs font-bold rounded-lg hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{acceptingId === sal.id ? 'Accepting...' : 'Acknowledge Receipt'}</span>
                    </button>
                  ) : sal.status === 'accepted' ? (
                    <button
                      type="button"
                      onClick={() =>
                        generatePayslipPDF({
                          school: settings,
                          branding,
                          salary: sal,
                          staffProfile: profile,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-xs font-semibold rounded-lg hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5 text-primary" />
                      <span>Download Payslip PDF</span>
                    </button>
                  ) : <span className="text-xs text-slate-500">No action required yet.</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
