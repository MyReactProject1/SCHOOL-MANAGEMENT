import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import DataTable from '../../components/common/DataTable';
import Badge from '../../components/common/Badge';
import { formatDate } from '../../utils/formatters';

export default function StudentAttendance() {
  const { user } = useAuth();
  const [records, setRecords] = useState([]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('students')
      .select('id')
      .eq('profile_id', user.id)
      .single()
      .then(({ data: st }) => {
        if (st) {
          supabase
            .from('attendance')
            .select('*')
            .eq('student_id', st.id)
            .order('attendance_date', { ascending: false })
            .then(({ data }) => setRecords(data || []));
        }
      });
  }, [user]);

  const columns = [
    { header: 'Date', render: (r) => formatDate(r.attendance_date) },
    {
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === 'present' ? 'success' : r.status === 'late' ? 'warning' : 'danger'}>
          {r.status}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Attendance History</h1>
        <p className="text-sm text-slate-500">Your daily class attendance log.</p>
      </div>
      <DataTable columns={columns} data={records} searchPlaceholder="Search by date..." />
    </div>
  );
}
