import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { sortStudentsAlphabetically, getStudentFullName } from '../../utils/formatters';

export default function AttendanceManager() {
  const { activeSession, activeTerm } = useAcademicContext();
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({});

  useEffect(() => {
    supabase.from('classes').select('*').order('level_order').then(({ data }) => setClasses(data || []));
  }, []);

  useEffect(() => {
    if (!selectedClass) return;
    supabase.from('students').select('*').eq('current_class_id', selectedClass).order('first_name').then(({ data }) => {
      setStudents(sortStudentsAlphabetically(data || []));
      const initial = {};
      (data || []).forEach((s) => { initial[s.id] = 'present'; });
      setRecords(initial);
    });
  }, [selectedClass]);

  const handleSave = async () => {
    if (!activeSession || !activeTerm) {
      alert('Please configure an active session and term first.');
      return;
    }
    const payload = students.map((s) => ({
      student_id: s.id,
      class_id: selectedClass,
      session_id: activeSession.id,
      term_id: activeTerm.id,
      attendance_date: date,
      status: records[s.id] || 'present',
    }));
    await supabase.from('attendance').upsert(payload, { onConflict: 'student_id,attendance_date' });
    alert('Attendance saved.');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Attendance Manager</h1>
        <p className="text-sm text-slate-500">Record daily class roll call.</p>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className="px-3 py-2 text-sm border rounded-lg">
            <option value="">Select Class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 text-sm border rounded-lg" />
        </div>

        {students.length > 0 && (
          <div className="space-y-3 pt-4 border-t">
            {students.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-sm">
                <span>{getStudentFullName(s)} ({s.admission_number})</span>
                <select
                  value={records[s.id] || 'present'}
                  onChange={(e) => setRecords({ ...records, [s.id]: e.target.value })}
                  className="px-2.5 py-1 border rounded"
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                  <option value="excused">Excused</option>
                </select>
              </div>
            ))}
            <button onClick={handleSave} className="px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg">
              Save Roll Call
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
