import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  GraduationCap,
  BookOpen,
  CreditCard,
  Search,
  Eye,
  Unlock,
  ArrowRight,
  ArrowDownAZ,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import StatCard from '../../components/common/StatCard';
import StaffSalarySummary from '../../components/common/StaffSalarySummary';
import FinancialOverview from '../common/FinancialOverview';
import Badge from '../../components/common/Badge';
import { formatNaira, getStudentFullName, sortStudentsAlphabetically } from '../../utils/formatters';

export default function PrincipalDashboard() {
  const [stats, setStats] = useState({
    students: 0,
    staff: 0,
    classes: 0,
    revenue: 0,
    pendingScoreEdits: 0,
    pendingPaymentApprovals: 0,
  });
  const [allStudents, setAllStudents] = useState([]);
  const [studentQuery, setStudentQuery] = useState('');

  useEffect(() => {
    async function load() {
      const [
        { count: studentCount },
        { count: staffCount },
        { count: classCount },
        { data: payments },
        { count: pendingEdits },
        { data: studentList },
      ] = await Promise.all([
        supabase.from('students').select('*', { count: 'exact', head: true }),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).neq('role', 'student'),
        supabase.from('classes').select('*', { count: 'exact', head: true }),
        supabase.from('payments').select('amount'),
        supabase
          .from('score_edit_requests')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'pending'),
        supabase
          .from('students')
          .select('id, admission_number, first_name, middle_name, last_name, gender, status, guardian_name, guardian_phone, classes(name)')
          .order('first_name', { ascending: true })
          .order('last_name', { ascending: true }),
      ]);

      const totalRev = (payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
      setStats({
        students: studentCount || 0,
        staff: staffCount || 0,
        classes: classCount || 0,
        revenue: totalRev,
        pendingScoreEdits: pendingEdits || 0,
      });
      setAllStudents(sortStudentsAlphabetically(studentList || []));
      const { count: pendingPayments } = await supabase.from('fee_payment_codes').select('*', { count: 'exact', head: true }).eq('status', 'pending_principal_approval');
      setStats((current) => ({ ...current, pendingPaymentApprovals: pendingPayments || 0 }));
    }
    load();
  }, []);

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return [];
    const filtered = allStudents.filter((st) => {
      const fullName = getStudentFullName(st).toLowerCase();
      const reverseName = `${st.last_name || ''} ${st.first_name || ''}`.toLowerCase();
      const adm = String(st.admission_number || '').toLowerCase();
      return fullName.includes(q) || reverseName.includes(q) || adm.includes(q);
    });
    return sortStudentsAlphabetically(filtered);
  }, [allStudents, studentQuery]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Principal's Overview</h1>
        <p className="text-sm text-slate-500">
          Executive summary of school operations, quick student record search, and score approval controls.
        </p>
      </div>

      {stats.pendingPaymentApprovals > 0 && <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-bold text-emerald-950">{stats.pendingPaymentApprovals} payment record(s) awaiting your approval</p><p className="text-xs text-emerald-800">Approve or reject Finance Office records before students can redeem payment codes.</p></div><Link to="/principal/finance-approvals" className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold">Review payments</Link></div>}

      {/* Pending Score Edit Approval Alert */}
      {stats.pendingScoreEdits > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Unlock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-950">
                {stats.pendingScoreEdits} Pending Score Edit Request{stats.pendingScoreEdits > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-amber-800">
                Course teacher(s) have requested approval to modify already-submitted scores.
              </p>
            </div>
          </div>
          <Link
            to="/principal/score-approvals"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 text-white text-xs font-semibold rounded-lg hover:bg-amber-800"
          >
            <span>Review & Approve</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Students" value={stats.students} icon={GraduationCap} />
        <StatCard title="Staff Members" value={stats.staff} icon={Users} />
        <StatCard title="Active Classes" value={stats.classes} icon={BookOpen} />
        <StatCard title="Total Revenue" value={formatNaira(stats.revenue)} icon={CreditCard} />
      </div>
      <FinancialOverview audience="principal" compact />
      <StaffSalarySummary />

      {/* Quick Student Search by Name (A-Z Alphabetical) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">Quick Student Record Search</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
                <ArrowDownAZ className="w-3 h-3" />
                A–Z Order
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Type a student's name to jump straight to their complete academic, attendance, and fee record.
            </p>
          </div>
          <Link
            to="/principal/students"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:opacity-90"
          >
            <span>View All Students (A–Z)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={studentQuery}
            onChange={(e) => setStudentQuery(e.target.value)}
            placeholder="Start typing student's first name, middle name, surname, or admission number..."
            className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {studentQuery.trim() !== '' && (
          <div className="border rounded-xl overflow-hidden">
            {matchingStudents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No students found matching "{studentQuery}".
              </div>
            ) : (
              <div className="divide-y max-h-96 overflow-y-auto">
                {matchingStudents.map((st, idx) => (
                  <div
                    key={st.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="text-xs font-mono text-slate-400 mr-2">{idx + 1}.</span>
                        {getStudentFullName(st)}
                      </p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{st.admission_number}</span> • Class:{' '}
                        <strong>{st.classes?.name || 'Unassigned'}</strong> • Guardian:{' '}
                        {st.guardian_name || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant={st.status === 'active' ? 'success' : 'neutral'}>
                        {st.status}
                      </Badge>
                      <Link
                        to={`/principal/students/${st.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Full Record</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
