import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import DataTable from '../../components/common/DataTable';
import Badge from '../../components/common/Badge';

export default function StudentDirectory() {
  const [students, setStudents] = useState([]);

  useEffect(() => {
    supabase
      .from('students')
      .select('*, classes(name)')
      .order('created_at', { ascending: false })
      .then(({ data }) => setStudents(data || []));
  }, []);

  const columns = [
    { header: 'Admission No', accessor: 'admission_number' },
    { header: 'Full Name', render: (r) => `${r.first_name} ${r.last_name}` },
    { header: 'Gender', accessor: 'gender' },
    { header: 'Class', render: (r) => r.classes?.name || 'Unassigned' },
    {
      header: 'Status',
      render: (r) => <Badge variant={r.status === 'active' ? 'success' : 'neutral'}>{r.status}</Badge>,
    },
    {
      header: 'Profile',
      render: (r) => (
        <Link to={`/student-admin/students/${r.id}`} className="text-xs font-medium text-primary hover:underline">
          View
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student Directory</h1>
          <p className="text-sm text-slate-500">Search and manage all registered students.</p>
        </div>
        <Link
          to="/student-admin/students/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg"
        >
          <UserPlus className="w-4 h-4" />
          <span>New Student</span>
        </Link>
      </div>

      <DataTable columns={columns} data={students} searchPlaceholder="Search by name or admission number..." />
    </div>
  );
}
