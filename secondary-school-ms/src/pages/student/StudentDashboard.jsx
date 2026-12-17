import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarCheck, Receipt, BookMarked } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import StatCard from '../../components/common/StatCard';
import { formatNaira } from '../../utils/formatters';

export default function StudentDashboard() {
  const { user } = useAuth();
  const { activeSession } = useAcademicContext();
  const [student, setStudent] = useState(null);
  const [balance, setBalance] = useState(0);
  const [courseCount, setCourseCount] = useState(0);

  useEffect(() => {
    if (!user || !supabase) return;
    supabase
      .from('students')
      .select('*, classes(name)')
      .eq('profile_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        setStudent(data);
        if (data) {
          supabase
            .from('invoices')
            .select('total_amount, amount_paid')
            .eq('student_id', data.id)
            .then(({ data: invs }) => {
              const due = (invs || []).reduce((s, i) => s + (Number(i.total_amount) - Number(i.amount_paid)), 0);
              setBalance(Math.max(0, due));
            });

          if (activeSession?.id) {
            supabase
              .from('student_courses')
              .select('*', { count: 'exact', head: true })
              .eq('student_id', data.id)
              .eq('session_id', activeSession.id)
              .then(({ count }) => setCourseCount(count || 0));
          }
        }
      });
  }, [user, activeSession]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Welcome, {student?.first_name || 'Student'}
        </h1>
        <p className="text-sm text-slate-500">
          Admission No: {student?.admission_number || '—'} • Class: {student?.classes?.name || '—'}
        </p>
      </div>

      <div className="flex flex-wrap gap-3"><Link to="/student/journey" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold">View My Academic Journey</Link><Link to="/student/timetable" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold">View My Class Timetable</Link></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Current Class" value={student?.classes?.name || 'N/A'} icon={BookOpen} />
        <StatCard title="Assigned Courses" value={courseCount} icon={BookMarked} />
        <StatCard title="Fee Balance" value={formatNaira(balance)} icon={Receipt} />
        <StatCard title="Enrollment Status" value={student?.status || 'Active'} icon={CalendarCheck} />
      </div>
    </div>
  );
}
