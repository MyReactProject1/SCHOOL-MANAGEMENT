import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Settings,
  BookOpen,
  Award,
  ShieldAlert,
  UserPlus,
  GraduationCap,
  CalendarCheck,
  FileSpreadsheet,
  FileText,
  CreditCard,
  Receipt,
  BarChart3,
  Megaphone,
  ClipboardList,
  UserCheck,
  BookMarked,
  MessageSquarePlus,
  Wallet,
  Unlock,
  ShieldCheck,
  Globe,
  Network as NetworkIcon,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';

const MENU_BY_ROLE = {
  super_admin: [
    { label: 'Owner Dashboard', to: '/super-admin', icon: ShieldCheck },
    { label: 'Website Builder', to: '/super-admin/website', icon: Globe },
    { label: 'Staff Messages', to: '/super-admin/staff-messages', icon: MessageSquarePlus },
    { label: 'Learning Library', to: '/learning', icon: BookOpen },
    { label: 'School Timetable', to: '/timetable', icon: CalendarCheck },
  ],

  principal: [
    { label: 'Dashboard', to: '/principal', icon: LayoutDashboard },
    { label: 'Students Directory', to: '/student-admin/students', icon: GraduationCap },
    { label: 'Score Edit Approvals', to: '/principal/score-approvals', icon: Unlock, badgeKey: 'pendingScoreEdits' },
    { label: 'Staff Management', to: '/principal/staff', icon: Users },
    { label: 'Staff Duty Roster', to: '/principal/staff-roster', icon: ClipboardList },
    { label: 'School Organogram', to: '/principal/organogram', icon: NetworkIcon },
    { label: 'School Timetable', to: '/timetable', icon: CalendarCheck },
    { label: 'Staff Messages', to: '/principal/staff-messages', icon: MessageSquarePlus },
    { label: 'Teacher & Form Master', to: '/principal/teacher-assignments', icon: UserCheck },
    { label: 'Student Courses', to: '/principal/student-courses', icon: BookMarked },
    { label: "Principal's Remarks", to: '/principal/remarks', icon: MessageSquarePlus },
    { label: 'Academic Setup', to: '/principal/academic-config', icon: BookOpen },
    { label: 'Grading & CA', to: '/principal/grading', icon: Award },
    { label: 'School Config', to: '/principal/school-config', icon: Settings },
    { label: 'Audit Logs', to: '/principal/audit-logs', icon: ShieldAlert },
    { label: 'Learning Library & Archive', to: '/principal/learning', icon: BookOpen },
    { label: 'Staff Payroll', to: '/finance/salaries', icon: Wallet },
    { label: 'Finance Overview', to: '/finance', icon: BarChart3 },
  ],

  teacher: [
    { label: 'My Profile & Classes', to: '/teacher', icon: LayoutDashboard },
    { label: 'Subject Gradebook', to: '/teacher/gradebook', icon: FileSpreadsheet },
    { label: 'Class Performance', to: '/teacher/performance', icon: BarChart3 },
    { label: 'My Teaching Timetable', to: '/timetable', icon: CalendarCheck },
    { label: 'Form Master Class', to: '/teacher/form-class', icon: ClipboardList },
    { label: 'My Salary & Payslips', to: '/my-payslips', icon: Wallet },
    { label: 'Staff Messages', to: '/teacher/messages', icon: MessageSquarePlus },
    { label: 'Lesson Plans & Library', to: '/teacher/learning', icon: BookOpen },
  ],

  student_admin: [
    { label: 'Dashboard', to: '/student-admin', icon: LayoutDashboard },
    { label: 'Student Directory', to: '/student-admin/students', icon: GraduationCap },
    { label: 'Register Student', to: '/student-admin/students/new', icon: UserPlus },
    { label: 'Promotions', to: '/student-admin/promotions', icon: Users },
    { label: 'Attendance', to: '/student-admin/attendance', icon: CalendarCheck },
    { label: 'Results Manager', to: '/student-admin/results', icon: FileSpreadsheet },
    { label: 'Report Cards', to: '/student-admin/report-cards', icon: FileText },
    { label: 'My Salary & Payslips', to: '/my-payslips', icon: Wallet },
    { label: 'Staff Messages', to: '/student-admin/staff-messages', icon: MessageSquarePlus },
  ],

  finance_admin: [
    { label: 'Dashboard', to: '/finance', icon: LayoutDashboard },
    { label: 'Fee Structure', to: '/finance/fees', icon: Settings },
    { label: 'Invoices', to: '/finance/invoices', icon: FileText },
    { label: 'Payment Collection', to: '/finance/payments', icon: CreditCard },
    { label: 'Staff Payroll', to: '/finance/salaries', icon: Wallet },
    { label: 'Staff Messages', to: '/finance/staff-messages', icon: MessageSquarePlus },
    { label: 'Learning Library', to: '/learning', icon: BookOpen },
    { label: 'Financial Reports', to: '/finance/reports', icon: BarChart3 },
    { label: 'My Salary & Payslips', to: '/my-payslips', icon: Receipt },
  ],

  staff: [
    { label: 'My Dashboard', to: '/staff', icon: LayoutDashboard },
    { label: 'My Salary & Payslips', to: '/my-payslips', icon: Wallet },
    { label: 'Staff Messages', to: '/staff/messages', icon: MessageSquarePlus },
    { label: 'Library & Student Archive', to: '/learning', icon: BookOpen },
  ],

  student: [
    { label: 'Dashboard', to: '/student', icon: LayoutDashboard },
    { label: 'My Academic Journey', to: '/student/journey', icon: BarChart3 },
    { label: 'My Class Timetable', to: '/student/timetable', icon: CalendarCheck },
    { label: 'My Gradings & Report', to: '/student/results', icon: FileSpreadsheet },
    { label: 'Attendance', to: '/student/attendance', icon: CalendarCheck },
    { label: 'Fees & Receipts', to: '/student/fees', icon: Receipt },
    { label: 'Announcements', to: '/student/announcements', icon: Megaphone },
    { label: 'Learning Library & My Portfolio', to: '/student/learning', icon: BookOpen },
  ],
};

export default function Sidebar({ isOpen, onClose }) {
  const { role, roles } = useAuth();
  const { settings, branding } = useSchool();

  const [badges, setBadges] = useState({
    pendingScoreEdits: 0,
  });

  useEffect(() => {
    if (!supabase || !roles.includes('principal')) return;

    supabase
      .from('score_edit_requests')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending')
      .then(({ count }) => {
        setBadges({
          pendingScoreEdits: count || 0,
        });
      });
  }, [roles]);

  const items = React.useMemo(() => {
    const primaryList = MENU_BY_ROLE[role] || [];
    const seen = new Set(primaryList.map((i) => i.to));
    const combined = [...primaryList];

    for (const r of roles) {
      if (r === role) continue;

      for (const item of MENU_BY_ROLE[r] || []) {
        if (!seen.has(item.to)) {
          seen.add(item.to);
          combined.push(item);
        }
      }
    }

    return combined;
  }, [role, roles]);

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 w-64 bg-secondary text-white transform transition-transform duration-200 lg:static lg:translate-x-0 ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Sidebar Header */}
      <div className="h-16 flex items-center justify-between gap-3 px-5 border-b border-slate-800">

        {/* School Branding */}
        <div className="flex items-center gap-3 min-w-0">
          {branding?.logo_url ? (
            <img
              src={branding.logo_url}
              alt="Logo"
              className="h-9 w-9 rounded object-cover bg-white p-0.5"
            />
          ) : (
            <div className="h-9 w-9 rounded bg-primary flex items-center justify-center font-bold">
              {settings?.school_name?.charAt(0) || 'S'}
            </div>
          )}

          <div className="truncate">
            <p className="font-semibold text-sm truncate">
              {settings?.school_name}
            </p>

            <p className="text-xs text-slate-400 capitalize">
              {role?.replace('_', ' ')}
            </p>
          </div>
        </div>

        {/* Close Sidebar Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close side menu"
          title="Close menu"
          className="shrink-0 rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-primary lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="p-4 space-y-1 overflow-y-auto max-h-[calc(100vh-4rem)]">

        {items.map((item) => {
          const Icon = item.icon;
          const badgeCount = item.badgeKey
            ? badges[item.badgeKey]
            : 0;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-3 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {item.label}
                </span>
              </span>

              {badgeCount > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-amber-500 text-slate-950 shrink-0">
                  {badgeCount}
                </span>
              )}
            </NavLink>
          );
        })}

      </nav>
    </aside>
  );
}