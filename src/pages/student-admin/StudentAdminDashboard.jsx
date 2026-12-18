import React, { useEffect, useState } from 'react';
import { GraduationCap, UserCheck, BookOpen } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import StatCard from '../../components/common/StatCard';
import StaffSalarySummary from '../../components/common/StaffSalarySummary';

export default function StudentAdminDashboard() {
  const [counts, setCounts] = useState({ total: 0, active: 0, classes: 0 });

  useEffect(() => {
    async function load() {
      const [{ count: total }, { count: active }, { count: classes }] = await Promise.all([
        supabase.from('students').select('*', { count: 'exact', head: true }),
        supabase.from('students').select('*', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('classes').select('*', { count: 'exact', head: true }),
      ]);
      setCounts({ total: total || 0, active: active || 0, classes: classes || 0 });
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Student Administration</h1>
        <p className="text-sm text-slate-500">Manage enrollment, attendance, examinations, and report cards.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Enrolled" value={counts.total} icon={GraduationCap} />
        <StatCard title="Active Students" value={counts.active} icon={UserCheck} />
        <StatCard title="Classes" value={counts.classes} icon={BookOpen} />
      </div>
      <StaffSalarySummary />
    </div>
  );
}
