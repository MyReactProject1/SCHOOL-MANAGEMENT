import React, { useEffect, useState } from 'react';
import { UserCheck, BookOpen, Trash2, Shield } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import Badge from '../../components/common/Badge';

export default function TeacherAssignments() {
  const { user } = useAuth();
  const { activeSession } = useAcademicContext();
  const { logAction } = useAuditLog();

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [teachers, setTeachers] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);

  const [formMasters, setFormMasters] = useState([]);
  const [subjectAssignments, setSubjectAssignments] = useState([]);

  // Form Master form
  const [fmClassId, setFmClassId] = useState('');
  const [fmTeacherId, setFmTeacherId] = useState('');

  // Teaching Subject + Class form
  const [tsTeacherId, setTsTeacherId] = useState('');
  const [tsClassId, setTsClassId] = useState('');
  const [tsSubjectId, setTsSubjectId] = useState('');

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('academic_sessions').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').neq('role', 'student').eq('is_active', true).order('full_name'),
      supabase.from('classes').select('*').order('level_order'),
      supabase.from('subjects').select('*').order('name'),
    ]).then(([{ data: sess }, { data: profs }, { data: cls }, { data: subs }]) => {
      setSessions(sess || []);
      setTeachers(profs || []);
      setClasses(cls || []);
      setSubjects(subs || []);
    });
  }, []);

  useEffect(() => {
    if (activeSession?.id && !selectedSessionId) {
      setSelectedSessionId(activeSession.id);
    }
  }, [activeSession, selectedSessionId]);

  const loadAssignments = async () => {
    if (!supabase || !selectedSessionId) return;
    const [{ data: fm }, { data: tsa }] = await Promise.all([
      supabase
        .from('form_master_assignments')
        .select('*, profiles:teacher_id(id, full_name, staff_id, email), classes(id, name)')
        .eq('session_id', selectedSessionId)
        .order('created_at', { ascending: false }),
      supabase
        .from('teacher_subject_assignments')
        .select('*, profiles:teacher_id(id, full_name, staff_id, email), classes(id, name), subjects(id, name, code)')
        .eq('session_id', selectedSessionId)
        .order('created_at', { ascending: false }),
    ]);
    setFormMasters(fm || []);
    setSubjectAssignments(tsa || []);
  };

  useEffect(() => {
    loadAssignments();
  }, [selectedSessionId]);

  const handleAssignFormMaster = async (e) => {
    e.preventDefault();
    if (!selectedSessionId || !fmClassId || !fmTeacherId) return;

    const { error } = await supabase.from('form_master_assignments').upsert(
      {
        class_id: fmClassId,
        teacher_id: fmTeacherId,
        session_id: selectedSessionId,
        assigned_by: user?.id || null,
      },
      { onConflict: 'class_id,session_id' }
    );

    if (error) {
      alert(error.message);
      return;
    }

    await logAction('ASSIGN_FORM_MASTER', 'form_master_assignments', fmClassId, {
      teacher_id: fmTeacherId,
      session_id: selectedSessionId,
    });
    setFmClassId('');
    setFmTeacherId('');
    loadAssignments();
  };

  const removeFormMaster = async (id) => {
    await supabase.from('form_master_assignments').delete().eq('id', id);
    await logAction('REMOVE_FORM_MASTER', 'form_master_assignments', id);
    loadAssignments();
  };

  const handleAssignSubjectTeacher = async (e) => {
    e.preventDefault();
    if (!selectedSessionId || !tsTeacherId || !tsClassId || !tsSubjectId) return;

    const { error } = await supabase.from('teacher_subject_assignments').upsert(
      {
        teacher_id: tsTeacherId,
        class_id: tsClassId,
        subject_id: tsSubjectId,
        session_id: selectedSessionId,
        assigned_by: user?.id || null,
      },
      { onConflict: 'class_id,subject_id,session_id' }
    );

    if (error) {
      alert(error.message);
      return;
    }

    await logAction('ASSIGN_SUBJECT_TEACHER', 'teacher_subject_assignments', `${tsClassId}:${tsSubjectId}`, {
      teacher_id: tsTeacherId,
      session_id: selectedSessionId,
    });
    setTsSubjectId('');
    loadAssignments();
  };

  const removeSubjectAssignment = async (id) => {
    await supabase.from('teacher_subject_assignments').delete().eq('id', id);
    await logAction('REMOVE_SUBJECT_TEACHER', 'teacher_subject_assignments', id);
    loadAssignments();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Teacher & Form Master Assignments</h1>
          <p className="text-sm text-slate-500">
            Assign Form Masters for class administration and allocate teaching subjects & classes to each teacher.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Session:</span>
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg bg-white"
          >
            <option value="">Select Session</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.is_active ? '(Active)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SECTION 1: FORM MASTER ASSIGNMENTS (CLASS ADMINISTRATION) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-semibold text-slate-900">1. Assign Form Master (Class Administration)</h2>
            <p className="text-xs text-slate-500">
              Form Masters oversee class broadsheets (read-only) and add report card remarks. They cannot edit exam scores unless they also teach the subject.
            </p>
          </div>
        </div>

        <form onSubmit={handleAssignFormMaster} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <select
            required
            value={fmClassId}
            onChange={(e) => setFmClassId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Class to Administer</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            required
            value={fmTeacherId}
            onChange={(e) => setFmTeacherId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Teacher / Staff</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} {t.staff_id ? `(${t.staff_id})` : ''}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90"
          >
            <UserCheck className="w-4 h-4" />
            <span>Assign Form Master</span>
          </button>
        </form>

        <div className="overflow-x-auto pt-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-500 text-xs uppercase">
                <th className="py-2">Class</th>
                <th className="py-2">Form Master</th>
                <th className="py-2">Staff ID</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {formMasters.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-xs text-slate-400">
                    No Form Masters assigned for this session yet.
                  </td>
                </tr>
              ) : (
                formMasters.map((fm) => (
                  <tr key={fm.id}>
                    <td className="py-2.5 font-semibold text-slate-800">{fm.classes?.name}</td>
                    <td className="py-2.5">{fm.profiles?.full_name}</td>
                    <td className="py-2.5 text-xs text-slate-500">{fm.profiles?.staff_id || '—'}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeFormMaster(fm.id)}
                        className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: SUBJECT TEACHER ASSIGNMENTS */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-semibold text-slate-900">2. Assign Teaching Subjects & Classes</h2>
            <p className="text-xs text-slate-500">
              Only the teacher assigned to a specific Subject + Class pair can enter and modify grades for that subject.
            </p>
          </div>
        </div>

        <form onSubmit={handleAssignSubjectTeacher} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <select
            required
            value={tsTeacherId}
            onChange={(e) => setTsTeacherId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Teacher</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} {t.staff_id ? `(${t.staff_id})` : ''}
              </option>
            ))}
          </select>

          <select
            required
            value={tsClassId}
            onChange={(e) => setTsClassId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            required
            value={tsSubjectId}
            onChange={(e) => setTsSubjectId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Subject</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name} {sub.code ? `(${sub.code})` : ''}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90"
          >
            Assign Subject
          </button>
        </form>

        <div className="overflow-x-auto pt-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-500 text-xs uppercase">
                <th className="py-2">Teacher</th>
                <th className="py-2">Class</th>
                <th className="py-2">Subject</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {subjectAssignments.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-xs text-slate-400">
                    No subject teaching assignments created for this session yet.
                  </td>
                </tr>
              ) : (
                subjectAssignments.map((sa) => (
                  <tr key={sa.id}>
                    <td className="py-2.5 font-medium text-slate-800">
                      {sa.profiles?.full_name}{' '}
                      <span className="text-xs text-slate-400">({sa.profiles?.staff_id || 'Staff'})</span>
                    </td>
                    <td className="py-2.5">
                      <Badge variant="neutral">{sa.classes?.name}</Badge>
                    </td>
                    <td className="py-2.5 font-medium text-primary">
                      {sa.subjects?.name} {sa.subjects?.code ? `(${sa.subjects.code})` : ''}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeSubjectAssignment(sa.id)}
                        className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
