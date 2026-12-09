import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, UserCheck } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Badge from '../../components/common/Badge';
import { useAuditLog } from '../../hooks/useAuditLog';

const SECONDARY_ROLE_OPTIONS = [
  { value: 'teacher', label: 'Subject Teacher / Form Master' },
  { value: 'student_admin', label: 'Student Admin' },
  { value: 'finance_admin', label: 'Finance Admin' },
];

export default function StaffManagement() {
  const { user } = useAuth();
  const [staff, setStaff] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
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
      .order('created_at', { ascending: false });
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

      // Try Edge Function first; if not deployed, fall back to isolated non-persisting auth client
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

  const toggleStatus = async (member) => {
    if (member.id === user?.id) {
      alert('You cannot suspend your own active Principal account.');
      return;
    }
    await supabase.from('profiles').update({ is_active: !member.is_active }).eq('id', member.id);
    await logAction('TOGGLE_STAFF_STATUS', 'profiles', member.id, { is_active: !member.is_active });
    fetchStaff();
  };

  const columns = [
    { header: 'Staff ID', accessor: 'staff_id' },
    { header: 'Full Name', accessor: 'full_name' },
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
      render: (r) => <Badge variant={r.is_active ? 'success' : 'danger'}>{r.is_active ? 'Active' : 'Suspended'}</Badge>,
    },
    {
      header: 'Action',
      render: (r) =>
        r.id === user?.id ? (
          <span className="text-xs text-slate-400">Current Principal</span>
        ) : (
          <button onClick={() => toggleStatus(r)} className="text-xs font-medium text-primary hover:underline">
            {r.is_active ? 'Suspend' : 'Activate'}
          </button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff & Teacher Management</h1>
          <p className="text-sm text-slate-500">
            Create teachers and administrative staff, and stack multiple roles onto any staff profile.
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

      <DataTable columns={columns} data={staff} searchPlaceholder="Search staff by name, ID, or role..." />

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
              placeholder="Staff ID (e.g. TCH-001)"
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
          <input
            type="email"
            required
            placeholder="Email Address"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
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
    </div>
  );
}
