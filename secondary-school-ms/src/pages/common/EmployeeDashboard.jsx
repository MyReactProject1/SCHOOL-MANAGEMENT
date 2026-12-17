import React, { useEffect, useState, useCallback } from 'react';
import { Briefcase, ClipboardCheck, Mail, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { formatNaira, formatDate } from '../../utils/formatters';
import Badge from '../../components/common/Badge';

const ROLE_CONTENT = {
  cleaner: { title: 'Cleaner Dashboard', intro: 'Your employee portal for school notices, assigned duties and salary records.', tasks: ['Review cleaning duties and instructions from school management.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
  driver: { title: 'Driver Dashboard', intro: 'Your employee portal for transport duties, school notices and salary records.', tasks: ['Review transport instructions and duty updates.', 'Check notices from school management.', 'Review salary records and acknowledge offline payments when received.'] },
  librarian: { title: 'Librarian Dashboard', intro: 'Your employee portal for library responsibilities, notices and salary records.', tasks: ['Review library-related instructions from management.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
  laboratory_attendant: { title: 'Laboratory Attendant Dashboard', intro: 'Your employee portal for laboratory duties, notices and salary records.', tasks: ['Review laboratory preparation and safety instructions.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
  security: { title: 'Security Dashboard', intro: 'Your employee portal for security duties, notices and salary records.', tasks: ['Review security instructions and duty updates.', 'Check notices from school management.', 'Review salary records and acknowledge offline payments when received.'] },
  accountant: { title: 'Accountant Dashboard', intro: 'Your employee portal for assigned administrative duties, notices and salary records.', tasks: ['Review instructions assigned by school management.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
  bursar: { title: 'Bursar Dashboard', intro: 'Your employee portal for bursary duties, notices and salary records.', tasks: ['Review bursary instructions from school management.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
  administrative_officer: { title: 'Administrative Officer Dashboard', intro: 'Your employee portal for administrative duties, notices and salary records.', tasks: ['Review administrative instructions from school management.', 'Check staff notices and operational updates.', 'Review salary records and acknowledge offline payments when received.'] },
};

export default function EmployeeDashboard() {
  const { user, profile } = useAuth();
  const [salaries, setSalaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const loadSalaries = useCallback(async () => {
    if (!supabase || !user?.id) return;
    const { data } = await supabase.from('staff_salaries').select('id,pay_month,net_amount,status,paid_at,accepted_at,reference_number').eq('staff_id', user.id).order('created_at', { ascending: false });
    setSalaries(data || []);
    setLoading(false);
  }, [user?.id]);
  useEffect(() => { loadSalaries(); }, [loadSalaries]);
  const content = ROLE_CONTENT[profile?.staff_category] || { title: 'Staff Dashboard', intro: 'Your employee portal for school communication, work updates and salary records.', tasks: ['Review instructions and updates from school management.', 'Check your employee details and assigned job category.', 'Review salary records and acknowledge offline payments when received.'] };
  const pending = salaries.filter((salary) => salary.status === 'pending_acceptance').length;
  return <div className="space-y-6">
    <section className="rounded-xl bg-white border p-6">
      <div className="flex items-start gap-4"><div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><Briefcase className="w-6 h-6"/></div><div className="min-w-0"><h1 className="text-2xl font-bold text-slate-900">{content.title}</h1><p className="text-sm text-slate-500 mt-1">{content.intro}</p><p className="text-sm font-semibold text-slate-800 mt-3">{profile?.full_name}</p><p className="text-xs text-slate-500">{profile?.staff_id || 'Staff ID pending'} · {profile?.designation || 'Employee'}</p><div className="flex flex-wrap gap-3 mt-2 text-xs text-slate-500">{profile?.email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3"/>{profile.email}</span>}{profile?.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3"/>{profile.phone}</span>}</div></div></div>
    </section>
    <div className="grid sm:grid-cols-3 gap-4"><div className="bg-white border rounded-xl p-4"><p className="text-xs text-slate-500">Salary records</p><p className="text-2xl font-bold mt-1">{salaries.length}</p></div><div className="bg-white border rounded-xl p-4"><p className="text-xs text-slate-500">Awaiting your acknowledgement</p><p className="text-2xl font-bold mt-1">{pending}</p></div><div className="bg-white border rounded-xl p-4"><p className="text-xs text-slate-500">Job category</p><p className="text-lg font-bold mt-1 capitalize">{(profile?.staff_category || 'unassigned').replaceAll('_',' ')}</p></div></div>
    <section className="bg-white border rounded-xl p-5"><h2 className="font-bold text-slate-900 mb-3">Your work dashboard</h2><ul className="space-y-3">{content.tasks.map((task) => <li key={task} className="flex items-start gap-2 text-sm text-slate-600"><ClipboardCheck className="w-4 h-4 text-primary mt-0.5 shrink-0"/>{task}</li>)}</ul></section>
    <section className="bg-white border rounded-xl p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-bold text-slate-900">Recent salary records</h2><div className="flex gap-3"><Link to="/staff/messages" className="text-xs text-primary font-semibold">Staff messages</Link><Link to="/my-payslips" className="text-xs text-primary font-semibold">View all salary records</Link></div></div>{loading ? <p className="text-sm text-slate-500 mt-3">Loading…</p> : salaries.length === 0 ? <p className="text-sm text-slate-500 mt-3">No salary records have been assigned yet.</p> : <div className="divide-y mt-2">{salaries.slice(0,4).map((salary) => <div key={salary.id} className="py-3 flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold text-sm">{salary.pay_month}</p><p className="text-xs text-slate-500">{salary.reference_number}{salary.paid_at ? ` · Marked paid ${formatDate(salary.paid_at)}` : ' · Not yet marked paid'}</p></div><div className="text-right"><p className="font-bold text-sm">{formatNaira(salary.net_amount)}</p><Badge variant={salary.status === 'accepted' ? 'success' : salary.status === 'pending_acceptance' ? 'warning' : 'neutral'}>{salary.status === 'accepted' ? 'Acknowledged' : salary.status === 'pending_acceptance' ? 'Please acknowledge' : 'Salary recorded'}</Badge></div></div>)}</div>}</section>
  </div>;
}
