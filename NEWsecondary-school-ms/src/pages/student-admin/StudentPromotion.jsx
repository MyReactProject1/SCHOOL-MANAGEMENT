import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuditLog } from '../../hooks/useAuditLog';

export default function StudentPromotion() {
  const { logAction } = useAuditLog();
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [targetSession, setTargetSession] = useState('');
  const [fromClass, setFromClass] = useState('');
  const [toClass, setToClass] = useState('');
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('classes').select('*').order('level_order'),
      supabase.from('academic_sessions').select('*').order('created_at', { ascending: false }),
    ]).then(([{ data: cls }, { data: ses }]) => {
      setClasses(cls || []);
      setSessions(ses || []);
      const active = (ses || []).find((s) => s.is_active);
      if (active) setTargetSession(active.id);
    });
  }, []);

  useEffect(() => {
    if (!fromClass || !supabase) return;
    supabase
      .from('students')
      .select('*')
      .eq('current_class_id', fromClass)
      .eq('status', 'active')
      .then(({ data }) => {
        setStudents(data || []);
        setSelected((data || []).map((s) => s.id));
      });
  }, [fromClass]);

  const handlePromote = async () => {
    if (!toClass || !targetSession || selected.length === 0 || !supabase) {
      alert('Select target session, destination class, and at least one student.');
      return;
    }

    await supabase.from('students').update({ current_class_id: toClass }).in('id', selected);

    const enrolmentRows = selected.map((studentId) => ({
      student_id: studentId,
      session_id: targetSession,
      class_id: toClass,
      status: 'promoted',
    }));

    await supabase.from('enrolments').upsert(enrolmentRows, { onConflict: 'student_id,session_id' });
    await logAction('PROMOTE_STUDENTS', 'enrolments', toClass, { count: selected.length });

    alert(`Promoted ${selected.length} student(s) while preserving previous academic records.`);
    setStudents([]);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Student Promotion</h1>
        <p className="text-sm text-slate-500">
          Promote students individually or in bulk into a new academic session without overwriting past records.
        </p>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <select
            value={targetSession}
            onChange={(e) => setTargetSession(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Target Academic Session</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={fromClass}
            onChange={(e) => setFromClass(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">From Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={toClass}
            onChange={(e) => setToClass(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Promote To Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {students.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            {students.map((st) => (
              <label key={st.id} className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(st.id)}
                  onChange={(e) => {
                    if (e.target.checked) setSelected([...selected, st.id]);
                    else setSelected(selected.filter((id) => id !== st.id));
                  }}
                />
                <span>{st.admission_number} — {st.first_name} {st.last_name}</span>
              </label>
            ))}
            <button
              onClick={handlePromote}
              className="mt-4 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg"
            >
              Promote Selected ({selected.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
