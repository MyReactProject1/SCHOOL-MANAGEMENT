import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, UserCheck, Eye, ShieldOff, CheckCircle2, Mail, Phone, Award, BookOpen, Wallet } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Badge from '../../components/common/Badge';
import { useAuditLog } from '../../hooks/useAuditLog';
import { formatDate, formatNaira } from '../../utils/formatters';

const SECONDARY_ROLE_OPTIONS = [
  { value: 'teacher', label: 'Subject Teacher / Form Master' },
  { value: 'student_admin', label: 'Student Admin' },
  { value: 'finance_admin', label: 'Finance Admin' },
];

export default function StaffManagement() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'suspended'
  const [modalOpen, setModalOpen] = useState(false);

  // Suspend / Deactivate Modal state
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [suspensionReason, setSuspensionReason] = useState('');
  const [suspending, setSuspending] = useState(false);

  // Profile & Historical Review Modal state
  const [reviewStaff, setReviewStaff] = useState(null);
  const [reviewDetails, setReviewDetails] = useState({ fm: [], subjects: [], salaries: [] });
  const [loadingReview, setLoadingReview] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    role: 'teacher',
    secondary_roles: [],
    staff_id: '',
    designation: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const { logAction } = useAuditLog();

  const fetchStaff = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .neq('role', 'student')
      .order('staff_id', { ascending: true });
    setStaff(data || []);
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  const toggleSecondaryRole = (roleValue) => {
    setForm((prev) => {
      const exists = prev.secondary_roles.includes(roleValue);
      return {
        ...prev,
        secondary_roles: exists
          ? prev.secondary_roles.filter((r) => r !== roleValue)
          : [...prev.secondary_roles, roleValue],
      };
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const filteredSecondary = form.secondary_roles.filter((r) => r !== form.role);
      const payload = {
        ...form,
        email: form.email.trim(),
        full_name: form.full_name.trim(),
        staff_id: form.staff_id.trim(),
        secondary_roles: filteredSecondary,
      };

      const { error: fnError } = await supabase.functions.invoke('create-user-account', {
        body: payload,
      });

      if (fnError) {
        const isolatedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: signUpData, error: signUpErr } = await isolatedClient.auth.signUp({
          email: payload.email,
          password: payload.password,
          options: {
            data: {
              full_name: payload.full_name,
              role: payload.role,
              secondary_roles: filteredSecondary,
              staff_id: payload.staff_id,
              designation: payload.designation,
              phone: payload.phone,
              must_change_password: true,
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (signUpData?.user?.id) {
          await supabase.from('profiles').upsert({
            id: signUpData.user.id,
            full_name: payload.full_name,
            email: payload.email,
            phone: payload.phone || null,
            role: payload.role,
            secondary_roles: filteredSecondary,
            staff_id: payload.staff_id || null,
            designation: payload.designation || null,
            is_active: true,
            must_change_password: true,
          });
        }
      }

      await logAction('CREATE_STAFF', 'profiles', payload.email, {
        role: payload.role,
        secondary_roles: filteredSecondary,
      });
      setModalOpen(false);
      setForm({
        full_name: '',
        email: '',
        phone: '',
        role: 'teacher',
        secondary_roles: [],
        staff_id: '',
        designation: '',
        password: '',
      });
      fetchStaff();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openSuspendModal = (member) => {
    if (member.id === user?.id) {
      alert('You cannot suspend your own active Principal account.');
      return;
    }
    setSuspendTarget(member);
    setSuspensionReason(member.suspension_reason || 'Left the school / Employment ended');
  };

  const handleConfirmSuspend = async (e) => {
    e.preventDefault();
    if (!suspendTarget) return;
    setSuspending(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          is_active: false,
          suspended_at: new Date().toISOString(),
          suspension_reason: suspensionReason.trim() || 'Deactivated by Principal',
        })
        .eq('id', suspendTarget.id);

      if (error) throw error;

      await logAction('SUSPEND_STAFF_PROFILE', 'profiles', suspendTarget.id, {
        staff_id: suspendTarget.staff_id,
        reason: suspensionReason.trim(),
      });
      setSuspendTarget(null);
      setSuspensionReason('');
      fetchStaff();
    } catch (err) {
      alert(err.message);
    } finally {
      setSuspending(false);
    }
  };

  const handleReactivate = async (member) => {
    const { error } = await supabase
      .from('profiles')
      .update({
        is_active: true,
        suspended_at: null,
        suspension_reason: null,
      })
      .eq('id', member.id);

    if (error) {
      alert(error.message);
      return;
    }
    await logAction('REACTIVATE_STAFF_PROFILE', 'profiles', member.id, {
      staff_id: member.staff_id,
    });
    fetchStaff();
  };

  const openReviewModal = async (member) => {
    setReviewStaff(member);
    setLoadingReview(true);
    try {
      const [{ data: fm }, { data: subjects }, { data: salaries }] = await Promise.all([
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
      setReviewDetails({
        fm: fm || [],
        subjects: subjects || [],
        salaries: salaries || [],
      });
    } finally {
      setLoadingReview(false);
    }
  };

  const filteredStaff = React.useMemo(() => {
    if (statusFilter === 'active') return staff.filter((s) => s.is_active);
    if (statusFilter === 'suspended') return staff.filter((s) => !s.is_active);
    return staff;
  }, [staff, statusFilter]);

  const activeCount = staff.filter((s) => s.is_active).length;
  const suspendedCount = staff.filter((s) => !s.is_active).length;

  const columns = [
    { header: 'Staff ID', accessor: 'staff_id' },
    {
      header: 'Full Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">{r.designation || 'Academic Staff'}</p>
        </div>
      ),
    },
    { header: 'Email', accessor: 'email' },
    {
      header: 'Assigned Roles',
      render: (r) => {
        const allRoles = [r.role, ...(r.secondary_roles || [])];
        return (
          <div className="flex flex-wrap gap-1">
            {allRoles.map((rl) => (
              <span
                key={rl}
                className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium capitalize"
              >
                {rl.replace('_', ' ')}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      header: 'Status',
      render: (r) => (
        <div>
          <Badge variant={r.is_active ? 'success' : 'danger'}>
            {r.is_active ? 'Active' : 'Deactivated / Archived'}
          </Badge>
          {!r.is_active && r.suspension_reason && (
            <p className="text-[11px] text-red-600 mt-0.5 max-w-[180px] truncate" title={r.suspension_reason}>
              {r.suspension_reason}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (r) => (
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
          ) : r.is_active ? (
            <button
              type="button"
              onClick={() => openSuspendModal(r)}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
            >
              <ShieldOff className="w-3.5 h-3.5" />
              <span>Suspend / Deactivate</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleReactivate(r)}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Reactivate</span>
            </button>
          )}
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
            Manage teachers and staff. Departing teachers are deactivated (never deleted) so their profiles remain archived for review.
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
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Staff / Teacher</span>
          </button>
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
          onClick={() => setStatusFilter('suspended')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
            statusFilter === 'suspended' ? 'bg-red-700 text-white border-red-700' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          Deactivated / Former Staff ({suspendedCount})
        </button>
      </div>

      <DataTable columns={columns} data={filteredStaff} searchPlaceholder="Search staff by name, ID, email, or role..." />

      {/* Create Staff Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Staff / Teacher Account">
        <form onSubmit={handleCreate} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Full Name (e.g. Mr. Chinedu Okafor)"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Staff ID (e.g. TCH-021)"
              value={form.staff_id}
              onChange={(e) => setForm({ ...form, staff_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <input
              type="text"
              placeholder="Designation (e.g. Senior Maths Teacher)"
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="email"
              required
              placeholder="Email Address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <input
              type="text"
              placeholder="Phone Number"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Primary Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="teacher">Teacher (Subject Teacher / Form Master)</option>
              <option value="student_admin">Student Admin</option>
              <option value="finance_admin">Finance Admin</option>
              <option value="principal">Principal</option>
            </select>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Additional / Stacked Roles (Optional)</p>
            <div className="space-y-1.5">
              {SECONDARY_ROLE_OPTIONS.filter((opt) => opt.value !== form.role).map((opt) => (
                <label key={opt.value} className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.secondary_roles.includes(opt.value)}
                    onChange={() => toggleSecondaryRole(opt.value)}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <input
            type="password"
            required
            minLength={8}
            placeholder="Temporary Password (min 8 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
          <button type="submit" disabled={submitting} className="w-full py-2.5 bg-primary text-white rounded-lg text-sm font-semibold">
            {submitting ? 'Creating Account...' : 'Create Staff Account'}
          </button>
        </form>
      </Modal>

      {/* Suspend / Deactivate Confirmation Modal */}
      <Modal
        isOpen={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title="Suspend / Deactivate Staff Access"
      >
        {suspendTarget && (
          <form onSubmit={handleConfirmSuspend} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <p className="font-semibold">Non-Destructive Profile Deactivation</p>
              <p>
                Deactivating <strong>{suspendTarget.full_name}</strong> ({suspendTarget.staff_id}) immediately revokes portal login access, while keeping their profile, historical exam grades, report remarks, and salary records intact for future review.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason for Suspension / Departure *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Resigned / Left the school, Contract ended, Administrative suspension"
                value={suspensionReason}
                onChange={(e) => setSuspensionReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="px-4 py-2 text-xs font-medium border rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={suspending}
                className="px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg"
              >
                {suspending ? 'Deactivating...' : 'Confirm Deactivation'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Review Staff Profile & Historical Record Modal */}
      <Modal
        isOpen={Boolean(reviewStaff)}
        onClose={() => setReviewStaff(null)}
        title={reviewStaff ? `Staff Profile & Record Review — ${reviewStaff.full_name}` : 'Staff Profile'}
      >
        {reviewStaff && (
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{reviewStaff.full_name}</h3>
                  <p className="text-xs text-slate-500">
                    {reviewStaff.staff_id || 'No Staff ID'} • {reviewStaff.designation || 'Academic Staff'}
                  </p>
                </div>
                <Badge variant={reviewStaff.is_active ? 'success' : 'danger'}>
                  {reviewStaff.is_active ? 'Active' : 'Deactivated / Archived'}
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

              {!reviewStaff.is_active && (
                <div className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <p className="font-semibold">
                    Deactivated on {reviewStaff.suspended_at ? formatDate(reviewStaff.suspended_at) : 'N/A'}
                  </p>
                  <p>Reason: {reviewStaff.suspension_reason || 'Deactivated by Principal'}</p>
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
