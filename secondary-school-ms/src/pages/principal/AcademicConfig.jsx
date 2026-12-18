import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import Badge from '../../components/common/Badge';
import { useAuditLog } from '../../hooks/useAuditLog';

export default function AcademicConfig() {
  const [sessions, setSessions] = useState([]);
  const [terms, setTerms] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [classSubjects, setClassSubjects] = useState([]);

  const [newSession, setNewSession] = useState('');
  const [newTerm, setNewTerm] = useState('First Term');
  const [newClass, setNewClass] = useState('');
  const [newClassCategory, setNewClassCategory] = useState('Junior');
  const [newSubject, setNewSubject] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [selectedAssignClass, setSelectedAssignClass] = useState('');
  const [selectedAssignSubject, setSelectedAssignSubject] = useState('');
  const { logAction } = useAuditLog();

  const loadAll = async () => {
    if (!supabase) return;
    const [{ data: s }, { data: t }, { data: c }, { data: sub }, { data: cs }] = await Promise.all([
      supabase.from('academic_sessions').select('*').order('created_at', { ascending: false }),
      supabase.from('academic_terms').select('*, academic_sessions(name)').order('created_at', { ascending: true }),
      supabase.from('classes').select('*').order('level_order', { ascending: true }),
      supabase.from('subjects').select('*').order('name', { ascending: true }),
      supabase.from('class_subjects').select('*, classes(name), subjects(name, code)'),
    ]);
    setSessions(s || []);
    setTerms(t || []);
    setClasses(c || []);
    setSubjects(sub || []);
    setClassSubjects(cs || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const addSession = async (e) => {
    e.preventDefault();
    if (!newSession.trim()) return;
    await supabase.from('academic_sessions').insert({ name: newSession.trim(), is_active: sessions.length === 0 });
    await logAction('CREATE_SESSION', 'academic_sessions', newSession.trim());
    setNewSession('');
    loadAll();
  };

  const activateSession = async (id) => {
    await supabase.from('academic_sessions').update({ is_active: true }).eq('id', id);
    await logAction('ACTIVATE_SESSION', 'academic_sessions', id);
    loadAll();
  };

  const addTerm = async (e) => {
    e.preventDefault();
    const active = sessions.find((s) => s.is_active);
    if (!newTerm.trim() || !active) {
      alert('Activate an academic session before creating a term.');
      return;
    }
    await supabase
      .from('academic_terms')
      .insert({ name: newTerm.trim(), session_id: active.id, is_active: terms.length === 0 });
    await logAction('CREATE_TERM', 'academic_terms', newTerm.trim());
    loadAll();
  };

  const activateTerm = async (id) => {
    await supabase.from('academic_terms').update({ is_active: true }).eq('id', id);
    await logAction('ACTIVATE_TERM', 'academic_terms', id);
    loadAll();
  };

  const addClass = async (e) => {
    e.preventDefault();
    if (!newClass.trim()) return;
    await supabase.from('classes').insert({
      name: newClass.trim(),
      category: newClassCategory,
      level_order: classes.length + 1,
    });
    await logAction('CREATE_CLASS', 'classes', newClass.trim());
    setNewClass('');
    loadAll();
  };

  const removeClass = async (cls) => {
    const { count } = await supabase
      .from('students')
      .select('*', { count: 'exact', head: true })
      .eq('current_class_id', cls.id);
    if ((count || 0) > 0) {
      alert(`Cannot delete ${cls.name} because ${count} student(s) are assigned to it.`);
      return;
    }
    await supabase.from('classes').delete().eq('id', cls.id);
    await logAction('DELETE_CLASS', 'classes', cls.id);
    loadAll();
  };

  const addSubject = async (e) => {
    e.preventDefault();
    if (!newSubject.trim()) return;
    await supabase.from('subjects').insert({
      name: newSubject.trim(),
      code: newSubjectCode.trim() || null,
    });
    await logAction('CREATE_SUBJECT', 'subjects', newSubject.trim());
    setNewSubject('');
    setNewSubjectCode('');
    loadAll();
  };

  const assignSubjectToClass = async (e) => {
    e.preventDefault();
    if (!selectedAssignClass || !selectedAssignSubject) return;
    await supabase.from('class_subjects').upsert(
      { class_id: selectedAssignClass, subject_id: selectedAssignSubject, is_compulsory: true },
      { onConflict: 'class_id,subject_id' }
    );
    loadAll();
  };

  const removeClassSubject = async (id) => {
    await supabase.from('class_subjects').delete().eq('id', id);
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Academic Configuration</h1>
        <p className="text-sm text-slate-500">
          Manage academic sessions, terms, classes, subjects, and class subject combinations.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Academic Sessions</h2>
          <form onSubmit={addSession} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. 2026/2027"
              value={newSession}
              onChange={(e) => setNewSession(e.target.value)}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            />
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>
          <ul className="divide-y text-sm">
            {sessions.map((s) => (
              <li key={s.id} className="py-2 flex items-center justify-between">
                <span>{s.name}</span>
                {s.is_active ? (
                  <Badge variant="success">Active</Badge>
                ) : (
                  <button onClick={() => activateSession(s.id)} className="text-xs text-primary hover:underline">
                    Set Active
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Academic Terms</h2>
          <form onSubmit={addTerm} className="flex gap-2">
            <select
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            >
              <option value="First Term">First Term</option>
              <option value="Second Term">Second Term</option>
              <option value="Third Term">Third Term</option>
            </select>
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>
          <ul className="divide-y text-sm">
            {terms.map((t) => (
              <li key={t.id} className="py-2 flex items-center justify-between">
                <span>
                  {t.name} <span className="text-xs text-slate-400">({t.academic_sessions?.name || ''})</span>
                </span>
                {t.is_active ? (
                  <Badge variant="success">Active</Badge>
                ) : (
                  <button onClick={() => activateTerm(t.id)} className="text-xs text-primary hover:underline">
                    Set Active
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Classes</h2>
          <form onSubmit={addClass} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. JSS 1A"
              value={newClass}
              onChange={(e) => setNewClass(e.target.value)}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            />
            <select
              value={newClassCategory}
              onChange={(e) => setNewClassCategory(e.target.value)}
              className="px-2.5 py-2 text-sm border rounded-lg"
            >
              <option value="Junior">Junior</option>
              <option value="Senior">Senior</option>
            </select>
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 rounded-full text-xs font-medium"
              >
                {c.name}
                <button
                  type="button"
                  onClick={() => removeClass(c)}
                  className="text-slate-400 hover:text-red-600"
                  title="Remove class"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Subjects Library</h2>
          <form onSubmit={addSubject} className="flex gap-2">
            <input
              type="text"
              placeholder="Subject Name"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            />
            <input
              type="text"
              placeholder="Code"
              value={newSubjectCode}
              onChange={(e) => setNewSubjectCode(e.target.value)}
              className="w-24 px-3 py-2 text-sm border rounded-lg"
            />
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>
          <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
            {subjects.map((sub) => (
              <span key={sub.id} className="px-3 py-1 bg-slate-100 rounded-full text-xs font-medium">
                {sub.name} {sub.code ? `(${sub.code})` : ''}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-semibold text-slate-800">Assign Subjects to Classes</h2>
        <form onSubmit={assignSubjectToClass} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={selectedAssignClass}
            onChange={(e) => setSelectedAssignClass(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={selectedAssignSubject}
            onChange={(e) => setSelectedAssignSubject(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Subject</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.name}</option>
            ))}
          </select>
          <button className="px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg">
            Assign Subject
          </button>
        </form>

        <div className="flex flex-wrap gap-2 pt-2">
          {classSubjects.map((cs) => (
            <span
              key={cs.id}
              className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-lg text-xs"
            >
              <strong>{cs.classes?.name}:</strong> {cs.subjects?.name}
              <button
                type="button"
                onClick={() => removeClassSubject(cs.id)}
                className="text-slate-400 hover:text-red-600"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
