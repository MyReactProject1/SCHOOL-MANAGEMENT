import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, Search, ArrowDownAZ, Eye, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { getStudentFullName, sortStudentsAlphabetically, formatDate } from '../../utils/formatters';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';

export default function StudentDirectory() {
  const { roles } = useAuth();
  const studentBase = roles.includes('student_admin') ? '/student-admin/students' : '/principal/students';
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nameQuery, setNameQuery] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');

  useEffect(() => {
    if (!supabase) return;
    async function loadDirectory() {
      setLoading(true);
      try {
        const [{ data: stData }, { data: clsData }] = await Promise.all([
          supabase
            .from('students')
            .select('*, classes(id, name)')
            .order('first_name', { ascending: true })
            .order('last_name', { ascending: true }),
          supabase.from('classes').select('id, name').order('level_order', { ascending: true }),
        ]);

        // Enforce strict alphabetical ordering A -> Z by student name
        setStudents(sortStudentsAlphabetically(stData || []));
        setClasses(clsData || []);
      } finally {
        setLoading(false);
      }
    }
    loadDirectory();
  }, []);

  const filteredStudents = useMemo(() => {
    const q = nameQuery.trim().toLowerCase();
    const list = students.filter((st) => {
      if (selectedClassId && st.current_class_id !== selectedClassId) return false;
      if (selectedStatus !== 'all' && st.status !== selectedStatus) return false;
      if (!q) return true;

      const fullName = getStudentFullName(st).toLowerCase();
      const reverseName = `${st.last_name || ''} ${st.first_name || ''} ${st.middle_name || ''}`.toLowerCase();
      const adm = String(st.admission_number || '').toLowerCase();
      const examNo = String(st.exam_number || '').toLowerCase();
      const clsName = String(st.classes?.name || '').toLowerCase();
      const guardian = String(st.guardian_name || '').toLowerCase();

      return (
        fullName.includes(q) ||
        reverseName.includes(q) ||
        adm.includes(q) ||
        examNo.includes(q) ||
        clsName.includes(q) ||
        guardian.includes(q)
      );
    });

    return sortStudentsAlphabetically(list);
  }, [students, nameQuery, selectedClassId, selectedStatus]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Student Directory & Complete Records</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
              <ArrowDownAZ className="w-3.5 h-3.5" />
              A–Z Alphabetical
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Search any student by typing their name. All student records are kept in alphabetical order (A–Z) with every record visible.
          </p>
        </div>
        <Link
          to={`${studentBase}/new`}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:opacity-90"
        >
          <UserPlus className="w-4 h-4" />
          <span>New Student</span>
        </Link>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="Type student name (first, middle, or surname), admission no, or guardian..."
              className="w-full pl-9 pr-9 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {nameQuery && (
              <button
                type="button"
                onClick={() => setNameQuery('')}
                title="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="graduated">Graduated</option>
              <option value="transferred">Transferred</option>
              <option value="withdrawn">Withdrawn</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 pt-1">
          <span>
            Showing <strong>{filteredStudents.length}</strong> of <strong>{students.length}</strong> total student records (sorted alphabetically A–Z)
          </span>
          {(nameQuery || selectedClassId || selectedStatus !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setNameQuery('');
                setSelectedClassId('');
                setSelectedStatus('all');
              }}
              className="text-primary font-medium hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Complete Alphabetical Table (Everything Shows) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading student records...</div>
        ) : filteredStudents.length === 0 ? (
          <EmptyState
            title="No matching students found"
            description="Try typing another part of the student's name or clear your active filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4 w-12">#</th>
                  <th className="py-3 px-4">Student Full Name (A–Z)</th>
                  <th className="py-3 px-4">Admission / Exam No</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Gender & DOB</th>
                  <th className="py-3 px-4">Guardian & Contact</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Complete Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStudents.map((st, idx) => {
                  const fullName = getStudentFullName(st);
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/90">
                      <td className="py-3 px-4 text-xs font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {st.photo_url ? (
                            <img
                              src={st.photo_url}
                              alt={fullName}
                              className="w-9 h-9 rounded-full object-cover border shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                              {st.first_name?.[0]}
                              {st.last_name?.[0]}
                            </div>
                          )}
                          <div>
                            <Link
                              to={`${studentBase}/${st.id}`}
                              className="font-semibold text-slate-900 hover:text-primary"
                            >
                              {fullName}
                            </Link>
                            {st.email && <span className="block text-xs text-slate-400">{st.email}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs font-semibold text-slate-800 block">
                          {st.admission_number}
                        </span>
                        {st.exam_number && (
                          <span className="font-mono text-[11px] text-slate-400 block">
                            Exam: {st.exam_number}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">
                        {st.classes?.name || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <span className="block">{st.gender || '—'}</span>
                        <span className="text-slate-400">{formatDate(st.date_of_birth)}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <span className="font-medium text-slate-800 block">{st.guardian_name || '—'}</span>
                        <span className="text-slate-500">{st.guardian_phone || st.phone || '—'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={st.status === 'active' ? 'success' : 'neutral'}>{st.status}</Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={`${studentBase}/${st.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-primary text-white rounded-lg hover:opacity-90"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Everything</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
