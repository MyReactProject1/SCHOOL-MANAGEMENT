import React, { useEffect, useState } from 'react';
import { Users, GraduationCap, BookOpen, CreditCard } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import StatCard from '../../components/common/StatCard';
import { formatNaira } from '../../utils/formatters';

export default function PrincipalDashboard() {
  const [stats, setStats] = useState({ students: 0, staff: 0, classes: 0, revenue: 0 });

  useEffect(() => {
    async function load() {
      const [{ count: studentCount }, { count: staffCount }, { count: classCount }, { data: payments }] =
        await Promise.all([
          supabase.from('students').select('*', { count: 'exact', head: true }),
          supabase.from('profiles').select('*', { count: 'exact', head: true }).neq('role', 'student'),
          supabase.from('classes').select('*', { count: 'exact', head: true }),
          supabase.from('payments').select('amount'),
        ]);

      const totalRev = (payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
      setStats({
        students: studentCount || 0,
        staff: staffCount || 0,
        classes: classCount || 0,
        revenue: totalRev,
      });
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Principal's Overview</h1>
        <p className="text-sm text-slate-500">Executive summary of school operations, enrollment, and revenue.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Students" value={stats.students} icon={GraduationCap} />
        <StatCard title="Staff Members" value={stats.staff} icon={Users} />
        <StatCard title="Active Classes" value={stats.classes} icon={BookOpen} />
        <StatCard title="Total Revenue" value={formatNaira(stats.revenue)} icon={CreditCard} />
      </div>
    </div>
  );
}
