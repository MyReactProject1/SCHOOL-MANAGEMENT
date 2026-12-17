import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Shield,
  FileSpreadsheet,
  ClipboardList,
  Users,
  ArrowRight,
  UserCircle,
  Mail,
  Phone,
  AlertCircle,
  Wallet,
  CheckCircle2,
  Download,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generatePayslipPDF } from '../../lib/pdfGenerator';
import { formatNaira, formatDate } from '../../utils/formatters';
import Badge from '../../components/common/Badge';

export default function TeacherDashboard() {
  const { user, profile, roles, formMasterClasses, teachingAssignments } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();

  const [classCounts, setClassCounts] = useState({});
  const [courseCounts, setCourseCounts] = useState({});
  const [salaries, setSalaries] = useState([]);
  const [acceptingId, setAcceptingId] = useState(null);

  const activeFmClasses = React.useMemo(() => {
    if (!activeSession?.id) return formMasterClasses;
    const filtered = formMasterClasses.filter((fm) => fm.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : formMasterClasses;
  }, [formMasterClasses, activeSession]);

  const activeTeaching = React.useMemo(() => {
    if (!activeSession?.id) return teachingAssignments;
    const filtered = teachingAssignments.filter((tsa) => tsa.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : teachingAssignments;
  }, [teachingAssignments, activeSession]);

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

  useEffect(() => {
    if (!supabase) return;
    async function loadCounts() {
      const cMap = {};
      for (const fm of activeFmClasses) {
        const { count } = await supabase
          .from('students')
          .select('*', { count: 'exact', head: true })
          .eq('current_class_id', fm.class_id)
          .eq('status', 'active');
        cMap[fm.class_id] = count || 0;
      }
      setClassCounts(cMap);

      const subMap = {};
      for (const tsa of activeTeaching) {
        const { data: stRows } = await supabase
          .from('students')
          .select('id')
          .eq('current_class_id', tsa.class_id)
          .eq('status', 'active');
        const stIds = (stRows || []).map((s) => s.id);
        if (stIds.length > 0) {
          const { count } = await supabase
            .from('student_courses')
            .select('*', { count: 'exact', head: true })
            .eq('subject_id', tsa.subject_id)
            .eq('session_id', tsa.session_id)
            .in('student_id', stIds);
          subMap[`${tsa.class_id}:${tsa.subject_id}`] = {
            courseStudents: count || 0,
            classTotal: stIds.length,
          };
        } else {
          subMap[`${tsa.class_id}:${tsa.subject_id}`] = {
            courseStudents: 0,
            classTotal: 0,
          };
        }
      }
      setCourseCounts(subMap);
    }
    loadCounts();
  }, [activeFmClasses, activeTeaching]);

  const handleAcceptSalary = async (salary) => {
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

  const isUnassigned = activeFmClasses.length === 0 && activeTeaching.length === 0;
  const pendingSalaries = salaries.filter((s) => s.status === 'pending_acceptance');

  return (
    <div className="space-y-6">
      {/* Teacher Profile Card */}
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="h-14 w-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <UserCircle className="w-8 h-8" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">{profile?.full_name || 'Teacher Portal'}</h1>
                <Badge variant="neutral">{profile?.staff_id || 'Staff'}</Badge>
                <Badge variant={profile?.is_active !== false ? 'success' : 'danger'}>
                  {profile?.is_active !== false ? 'Active Profile' : 'Deactivated'}
                </Badge>
              </div>
              <p className="text-sm font-medium text-slate-600 mt-0.5">
                {profile?.designation || 'Academic Staff'}
              </p>
              <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" />
                  {profile?.email}
                </span>
                {profile?.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {profile.phone}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                <span className="text-[11px] text-slate-400">Portal Roles:</span>
                {roles.map((r) => (
                  <span
                    key={r}
                    className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold capitalize"
                  >
                    {r.replace('_', ' ')}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="text-right text-xs text-slate-500 bg-slate-50 px-4 py-3 rounded-lg border border-slate-100">
            <p className="font-semibold text-slate-800">{activeSession?.name || 'Current Session'}</p>
            <p>{activeTerm?.name || 'Current Term'}</p>
            <p className="mt-1 text-[11px] text-primary font-semibold">
              {activeFmClasses.length > 0 ? 'Form Master' : 'Subject Teacher'} • {activeTeaching.length} Course(s)
            </p>
          </div>
        </div>
      </div>

      {/* CLEAR NOTICE IF TEACHER CURRENTLY HAS NO CLASS OR SUBJECT ASSIGNED */}
      {isUnassigned && (
        <div className="p-5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900">
            <p className="font-bold">No Classes or Subjects Assigned Yet</p>
            <p className="text-xs text-amber-800 mt-1">
              Your teacher profile is active, but you currently have <strong>0 teaching subjects</strong> and <strong>no Form Master class</strong> assigned for the {activeSession?.name || 'current'} session. Once the Principal allocates your classes or courses, they will appear automatically below.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3"><Link to="/teacher/performance" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold">View Class Performance</Link><Link to="/timetable" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold">View Teaching Timetable</Link></div>

      {/* PENDING SALARY ACCEPTANCE BANNER */}
      {pendingSalaries.length > 0 && (
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-900">
            <Wallet className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 className="font-bold text-base">Salary Payment Awaiting Your Acknowledgement</h2>
              <p className="text-xs text-emerald-800">
                Finance has marked this salary as paid offline. Please acknowledge only after you have actually received the money.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {pendingSalaries.map((sal) => (
              <div
                key={sal.id}
                className="bg-white p-4 rounded-lg border border-emerald-200 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{sal.pay_month}</span>
                    <span className="text-xs font-mono text-slate-500">({sal.reference_number})</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Basic: <strong>{formatNaira(sal.basic_salary)}</strong> • Allowances:{' '}
                    <strong className="text-emerald-700">+{formatNaira(sal.allowances)}</strong> • Deductions:{' '}
                    <strong className="text-red-600">-{formatNaira(sal.deductions)}</strong>
                  </p>
                  <p className="text-sm font-bold text-primary">
                    Net Payable: {formatNaira(sal.net_amount)}
                  </p>
                  {sal.notes && <p className="text-xs text-slate-500 italic">Note: {sal.notes}</p>}
                </div>

                <button
                  type="button"
                  disabled={acceptingId === sal.id}
                  onClick={() => handleAcceptSalary(sal)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white text-xs font-bold rounded-lg hover:bg-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{acceptingId === sal.id ? 'Confirming...' : 'Acknowledge Receipt'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION A: FORM MASTER CLASS (CLASS ADMINISTRATION) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-bold text-slate-900">Form Master Status (Class Administration)</h2>
              <p className="text-xs text-slate-500">
                Shows whether you are assigned as a Form Master to oversee a class broadsheet and report card remarks.
              </p>
            </div>
          </div>
          <Badge variant={activeFmClasses.length > 0 ? 'success' : 'neutral'}>
            {activeFmClasses.length > 0 ? 'Assigned Form Master' : 'Not a Form Master'}
          </Badge>
        </div>

        {activeFmClasses.length === 0 ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-dashed text-xs text-slate-500">
            You are <strong>not currently assigned</strong> as a Form Master for any class.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeFmClasses.map((fm) => (
              <div
                key={fm.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4"
              >
                <div>
                  <span className="text-xs font-semibold uppercase text-primary">Form Master</span>
                  <h3 className="text-lg font-bold text-slate-900">{fm.classes?.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    <span>{classCounts[fm.class_id] ?? 0} Active Students in Class</span>
                  </p>
                </div>
                <Link
                  to={`/teacher/form-class?classId=${fm.class_id}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:opacity-90"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Open Class & Remarks</span>
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION B: SUBJECTS & CLASSES ASSIGNED TO TEACH */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-bold text-slate-900">My Teaching Courses & Classes</h2>
            <p className="text-xs text-slate-500">
              Subjects allocated to you, the number of students offering each course, and direct gradebook access.
            </p>
          </div>
        </div>

        {activeTeaching.length === 0 ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-dashed text-xs text-slate-500">
            You currently have <strong>no classes or subjects assigned</strong> to your profile. Contact the Principal if you expect course allocations.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeTeaching.map((tsa) => {
              const stats = courseCounts[`${tsa.class_id}:${tsa.subject_id}`] || { courseStudents: 0, classTotal: 0 };
              return (
                <div
                  key={tsa.id}
                  className="p-4 rounded-xl border border-slate-200 hover:border-primary/50 transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="neutral">{tsa.classes?.name}</Badge>
                      <span className="text-xs text-slate-400">{tsa.subjects?.code || ''}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-2">{tsa.subjects?.name}</h3>
                    <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-0.5">
                      <p>
                        Students Offering Course: <strong className="text-primary">{stats.courseStudents}</strong>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Total Active Students in {tsa.classes?.name}: {stats.classTotal}
                      </p>
                    </div>
                  </div>

                  <Link
                    to={`/teacher/gradebook?classId=${tsa.class_id}&subjectId=${tsa.subject_id}`}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Enter Grades</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION C: SALARY PAYMENT HISTORY */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-bold text-slate-900">My Salary Disbursements & Payslips</h2>
              <p className="text-xs text-slate-500">
                Confirm receipt of salary payments from the Bursary and download official payslips.
              </p>
            </div>
          </div>
          <Link to="/my-payslips" className="text-xs font-semibold text-primary hover:underline">
            View Full Payslip History
          </Link>
        </div>

        {salaries.length === 0 ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-dashed text-xs text-slate-500">
            No salary disbursements have been initiated for your profile yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-2">Reference</th>
                  <th className="py-2">Pay Period</th>
                  <th className="py-2">Net Amount</th>
                  <th className="py-2">Disbursed</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {salaries.map((sal) => (
                  <tr key={sal.id}>
                    <td className="py-2.5 font-mono text-xs">{sal.reference_number}</td>
                    <td className="py-2.5 font-semibold text-slate-800">{sal.pay_month}</td>
                    <td className="py-2.5 font-bold text-slate-900">{formatNaira(sal.net_amount)}</td>
                    <td className="py-2.5 text-xs text-slate-500">{formatDate(sal.initiated_at)}</td>
                    <td className="py-2.5">
                      <Badge variant={sal.status === 'accepted' ? 'success' : sal.status === 'assigned' ? 'neutral' : 'warning'}>
                        {sal.status === 'accepted' ? 'Receipt Acknowledged' : sal.status === 'assigned' ? 'Salary Recorded · Not Marked Paid' : sal.status === 'disputed' ? 'Under Review' : 'Awaiting Your Acknowledgement'}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {sal.status === 'pending_acceptance' ? (
                        <button
                          type="button"
                          disabled={acceptingId === sal.id}
                          onClick={() => handleAcceptSalary(sal)}
                          className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800"
                        >
                          {acceptingId === sal.id ? 'Saving…' : 'Acknowledge'}
                        </button>
                      ) : (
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-lg hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5 text-primary" />
                          <span>Payslip PDF</span>
                        </button>
                      )}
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
