import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserCheck, Eye, Mail, Phone, Award, BookOpen, Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Badge from '../../components/common/Badge';
import { formatNaira } from '../../utils/formatters';

export default function StaffManagement() {
  const { user } = useAuth();
  const [assigningId, setAssigningId] = useState('');
  const [assignmentNotice, setAssignmentNotice] = useState('');
  const [staff, setStaff] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [staffError, setStaffError] = useState('');

  // Profile & Historical Review Modal state
  const [reviewStaff, setReviewStaff] = useState(null);
  const [reviewDetails, setReviewDetails] = useState({ fm: [], subjects: [], salaries: [] });
  const [loadingReview, setLoadingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const fetchStaff = async () => {
    if (!supabase) {
      setStaffError('The school database is not configured.');
      setLoadingStaff(false);
      return;
    }

    setLoadingStaff(true);
    setStaffError('');
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, phone, role, staff_category, secondary_roles, staff_id, designation, is_active, employment_status, employment_status_reason, created_at')
      .neq('role', 'student')
      .neq('role', 'super_admin')
      .order('staff_id', { ascending: true });

    if (error) {
      setStaffError('Staff records could not be loaded. Please refresh or contact the system administrator.');
      setStaff([]);
    } else {
      setStaff(data || []);
    }
    setLoadingStaff(false);
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  const openReviewModal = async (member) => {
    setReviewStaff(member);
    setReviewDetails({ fm: [], subjects: [], salaries: [] });
    setLoadingReview(true);
    setReviewError('');
    try {
      const [fmResult, subjectResult, salaryResult] = await Promise.all([
        supabase
          .from('form_master_assignments')
          .select('*, classes(name), academic_sessions(name)')
          .eq('teacher_id', member.id),
        supabase
          .from('teacher_subject_assignments')
          .select('*, classes(name), subjects(name, code), academic_sessions(name)')
          .eq('teacher_id', member.id),
        supabase
          .from('staff_salaries')
          .select('*')
          .eq('staff_id', member.id)
          .order('created_at', { ascending: false }),
      ]);
      const failedResult = [fmResult, subjectResult, salaryResult].find((result) => result.error);
      if (failedResult) throw failedResult.error;
      setReviewDetails({
        fm: fmResult.data || [],
        subjects: subjectResult.data || [],
        salaries: salaryResult.data || [],
      });
    } catch {
      setReviewError('Some staff history could not be loaded. Please close this profile and try again.');
    } finally {
      setLoadingReview(false);
    }
  };


  const assignCategory = async (member, category) => {
    if (!category || category === member.staff_category) return;
    const label = category.replaceAll('_', ' ');
    if (!window.confirm(`Assign ${member.full_name} as ${label}? This changes the employee's portal dashboard and access.`)) return;
    setAssigningId(member.id);
    setAssignmentNotice('');
    const { error } = await supabase.rpc('principal_assign_staff_category', {
      p_staff_id: member.id,
      p_category: category,
    });
    if (error) {
      setAssignmentNotice(`Could not assign this role: ${error.message}`);
    } else {
      setAssignmentNotice(`${member.full_name} is now assigned as ${label}.`);
      await fetchStaff();
    }
    setAssigningId('');
  };

  const CATEGORY_OPTIONS = [
    ['teacher', 'Teacher'], ['cleaner', 'Cleaner'], ['driver', 'Driver'],
    ['librarian', 'Librarian'], ['laboratory_attendant', 'Laboratory Attendant'],
    ['security', 'Security'], ['accountant', 'Accountant'], ['bursar', 'Bursar'],
    ['administrative_officer', 'Administrative Officer'],
    ['student_admin', 'Student Administrator'], ['finance_admin', 'Finance Admin'],
  ];

  const filteredStaff = React.useMemo(() => {
    if (statusFilter === 'active') return staff.filter((s) => s.is_active);
    if (statusFilter === 'inactive') return staff.filter((s) => !s.is_active || s.employment_status !== 'active');
    return staff;
  }, [staff, statusFilter]);

  const activeCount = staff.filter((s) => s.is_active && (!s.employment_status || s.employment_status === 'active')).length;
  const inactiveCount = staff.filter((s) => !s.is_active || s.employment_status !== 'active').length;

  const columns = [
    { header: 'Staff ID', accessor: 'staff_id' },
    {
      header: 'Full Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">{r.designation || 'Staff'} <span className="text-slate-400">· {String(r.staff_category || 'unassigned').replaceAll('_', ' ')}</span></p>
        </div>
      ),
    },
    { header: 'Email', accessor: 'email' },
    {
      header: 'Job Category / Portal Access',
      render: (r) => {
        return (
          <div className="flex flex-wrap gap-1">
            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-medium capitalize">{String(r.staff_category || 'unassigned').replaceAll('_', ' ')}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium capitalize">Portal: {String(r.role || '').replaceAll('_', ' ')}</span>
          </div>
        );
      },
    },
    {
      header: 'Status',
      render: (r) => (
        <div>
          <Badge variant={r.is_active ? 'success' : 'danger'}>
            {r.employment_status ? r.employment_status.replaceAll('_', ' ') : (r.is_active ? 'Active' : 'Inactive')}
          </Badge>
          {r.employment_status_reason && (
            <p className="text-[11px] text-slate-500 mt-0.5 max-w-[180px] truncate" title={r.employment_status_reason}>
              {r.employment_status_reason}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-col items-start gap-2 min-w-[190px]">
          <select
            value={r.staff_category || 'unassigned'}
            disabled={assigningId === r.id || !r.is_active || r.id === user?.id}
            onChange={(event) => assignCategory(r, event.target.value)}
            className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-xs bg-white disabled:bg-slate-100"
            aria-label={`Assign job role for ${r.full_name}`}
          >
            <option value="unassigned" disabled>Choose job role…</option>
            {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => openReviewModal(r)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-primary"
            title="Review Profile & History"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Review</span>
          </button>

          {r.id === user?.id ? (
            <span className="text-xs text-slate-400">Current Principal</span>
          ) : (
            <span className="text-[11px] text-slate-400">Principal</span>
          )}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff & Teacher Management</h1>
          <p className="text-sm text-slate-500">
            Review employee records, assign each employee's job role and dashboard, and configure teaching responsibilities. Recruitment and employment status remain controlled by the School Super Admin.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/principal/teacher-assignments"
            className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50"
          >
            <UserCheck className="w-4 h-4 text-primary" />
            <span>Assign Form Masters & Subjects</span>
          </Link>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
            statusFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          All Staff ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
            statusFilter === 'active' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          Active ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('inactive')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
            statusFilter === 'inactive' ? 'bg-red-700 text-white border-red-700' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          Inactive / On Leave / Former Staff ({inactiveCount})
        </button>
      </div>

      {assignmentNotice && <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">{assignmentNotice}</div>}
      {staffError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{staffError}</div>}
      {loadingStaff ? (
        <div className="rounded-lg border bg-white p-8 text-center text-sm text-slate-500">Loading staff records…</div>
      ) : (
        <DataTable columns={columns} data={filteredStaff} searchPlaceholder="Search staff by name, ID, email, or role..." />
      )}

      {/* Staff recruitment is intentionally restricted to the Super Admin dashboard. */}
      {/* Review Staff Profile & Historical Record Modal */}
      <Modal
        isOpen={Boolean(reviewStaff)}
        onClose={() => setReviewStaff(null)}
        title={reviewStaff ? `Staff Profile & Record Review — ${reviewStaff.full_name}` : 'Staff Profile'}
      >
        {reviewStaff && (
          <div className="space-y-4 text-sm">
            {reviewError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{reviewError}</div>}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{reviewStaff.full_name}</h3>
                  <p className="text-xs text-slate-500">
                    {reviewStaff.staff_id || 'No Staff ID'} • {reviewStaff.designation || 'Academic Staff'}
                  </p>
                </div>
                <Badge variant={reviewStaff.is_active ? 'success' : 'danger'}>
                  {reviewStaff.employment_status ? reviewStaff.employment_status.replaceAll('_', ' ') : (reviewStaff.is_active ? 'Active' : 'Inactive')}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs text-slate-600">
                <p className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>{reviewStaff.email || '—'}</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{reviewStaff.phone || '—'}</span>
                </p>
              </div>

              {reviewStaff.employment_status_reason && (
                <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <p className="font-semibold">Employment status note</p>
                  <p>{reviewStaff.employment_status_reason}</p>
                </div>
              )}
            </div>

            {loadingReview ? (
              <p className="text-xs text-slate-400 text-center py-4">Loading historical assignments & payroll...</p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-primary" />
                    <span>Form Master Assignments ({reviewDetails.fm.length})</span>
                  </h4>
                  {reviewDetails.fm.length === 0 ? (
                    <p className="text-xs text-slate-400">None recorded.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {reviewDetails.fm.map((f) => (
                        <span key={f.id} className="px-2.5 py-1 rounded bg-blue-50 text-blue-800 text-xs font-medium">
                          {f.classes?.name} ({f.academic_sessions?.name})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-primary" />
                    <span>Teaching Subjects & Classes ({reviewDetails.subjects.length})</span>
                  </h4>
                  {reviewDetails.subjects.length === 0 ? (
                    <p className="text-xs text-slate-400">No subjects assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {reviewDetails.subjects.map((s) => (
                        <span key={s.id} className="px-2.5 py-1 rounded bg-slate-100 text-slate-800 text-xs">
                          <strong>{s.classes?.name}:</strong> {s.subjects?.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-primary" />
                    <span>Salary History ({reviewDetails.salaries.length})</span>
                  </h4>
                  {reviewDetails.salaries.length === 0 ? (
                    <p className="text-xs text-slate-400">No salary payments recorded.</p>
                  ) : (
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {reviewDetails.salaries.map((sal) => (
                        <div key={sal.id} className="flex items-center justify-between text-xs p-2 rounded border bg-white">
                          <span>
                            <strong>{sal.pay_month}</strong> • {formatNaira(sal.net_amount)}
                          </span>
                          <Badge variant={sal.status === 'accepted' ? 'success' : 'warning'}>
                            {sal.status === 'accepted' ? 'Accepted' : 'Awaiting Acceptance'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
