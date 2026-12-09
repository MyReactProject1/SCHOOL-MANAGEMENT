import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';

export default function TeacherGradebook() {
  const { user, teachingAssignments } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();
  const { logAction } = useAuditLog();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedAssignmentKey, setSelectedAssignmentKey] = useState('');
  const [components, setComponents] = useState([]);
  const [scales, setScales] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState(null);

  const [students, setStudents] = useState([]);
  const [scores, setScores] = useState({});
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const availableAssignments = React.useMemo(() => {
    if (!activeSession?.id) return teachingAssignments;
    const filtered = teachingAssignments.filter((tsa) => tsa.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : teachingAssignments;
  }, [teachingAssignments, activeSession]);

  // Preselect from URL params or default to first assignment
  useEffect(() => {
    const qClass = searchParams.get('classId');
    const qSub = searchParams.get('subjectId');
    if (qClass && qSub) {
      setSelectedAssignmentKey(`${qClass}:${qSub}`);
    } else if (availableAssignments.length > 0 && !selectedAssignmentKey) {
      const first = availableAssignments[0];
      setSelectedAssignmentKey(`${first.class_id}:${first.subject_id}`);
    }
  }, [searchParams, availableAssignments, selectedAssignmentKey]);

  useEffect(() => {
    if (!supabase) return;
    async function loadGradingConfig() {
      const [{ data: comps }, { data: ver }] = await Promise.all([
        supabase.from('ca_configurations').select('*').order('weight_order'),
        supabase.from('grading_versions').select('*').eq('is_active', true).limit(1).maybeSingle(),
      ]);

      setComponents(
        comps && comps.length > 0
          ? comps
          : [
              { id: 'ca1', name: '1st CA', max_score: 10 },
              { id: 'ca2', name: '2nd CA', max_score: 10 },
              { id: 'exam', name: 'Examination', max_score: 80 },
            ]
      );
      setActiveVersionId(ver?.id || null);

      let gQuery = supabase.from('grading_scales').select('*').order('min_score', { ascending: false });
      if (ver?.id) gQuery = gQuery.eq('version_id', ver.id);
      const { data: g } = await gQuery;
      setScales(g || []);
    }
    loadGradingConfig();
  }, []);

  const [selectedClassId, selectedSubjectId] = selectedAssignmentKey ? selectedAssignmentKey.split(':') : ['', ''];
  const currentAssignment = availableAssignments.find(
    (a) => a.class_id === selectedClassId && a.subject_id === selectedSubjectId
  );

  // Load ONLY students in selectedClassId who were assigned selectedSubjectId in student_courses
  useEffect(() => {
    if (!supabase || !selectedClassId || !selectedSubjectId || !activeSession?.id) {
      setStudents([]);
      setScores({});
      return;
    }

    async function loadEnrolledStudentsAndScores() {
      setLoadingStudents(true);
      setStatusMessage('');
      try {
        // 1. Active students in the class
        const { data: classStudents } = await supabase
          .from('students')
          .select('id, admission_number, first_name, middle_name, last_name')
          .eq('current_class_id', selectedClassId)
          .eq('status', 'active')
          .order('first_name');

        const activeList = classStudents || [];
        if (activeList.length === 0) {
          setStudents([]);
          setScores({});
          return;
        }

        // 2. Filter to students enrolled in this subject in student_courses
        const { data: courseRows } = await supabase
          .from('student_courses')
          .select('student_id')
          .eq('subject_id', selectedSubjectId)
          .eq('session_id', activeSession.id)
          .in(
            'student_id',
            activeList.map((s) => s.id)
          );

        const enrolledIdSet = new Set((courseRows || []).map((r) => r.student_id));
        const filteredStudents = activeList.filter((s) => enrolledIdSet.has(s.id));
        setStudents(filteredStudents);

        // 3. Load existing scores for the active term
        if (activeTerm?.id && filteredStudents.length > 0) {
          const { data: existingResults } = await supabase
            .from('results')
            .select('*')
            .eq('class_id', selectedClassId)
            .eq('subject_id', selectedSubjectId)
            .eq('session_id', activeSession.id)
            .eq('term_id', activeTerm.id);

          const initialScores = {};
          for (const res of existingResults || []) {
            initialScores[res.student_id] = { ...(res.ca_scores || {}) };
          }
          setScores(initialScores);
        } else {
          setScores({});
        }
      } finally {
        setLoadingStudents(false);
      }
    }

    loadEnrolledStudentsAndScores();
  }, [selectedClassId, selectedSubjectId, activeSession, activeTerm]);

  const computeGrade = (total) => {
    const match = scales.find((g) => total >= Number(g.min_score) && total <= Number(g.max_score));
    return match ? { grade: match.grade, remark: match.remark } : { grade: 'F', remark: 'Fail' };
  };

  const getStudentTotal = (studentId) => {
    const entry = scores[studentId] || {};
    return components.reduce((sum, comp) => sum + Number(entry[comp.id] || 0), 0);
  };

  const handleSaveScores = async (publish = false) => {
    if (!activeSession?.id || !activeTerm?.id || !selectedClassId || !selectedSubjectId) {
      alert('Ensure an active session, active term, class, and subject are selected.');
      return;
    }
    setSaving(true);
    setStatusMessage('');
    try {
      const examComp = components.find((c) => c.name.toLowerCase().includes('exam'));
      const rows = students.map((st) => {
        const entry = scores[st.id] || {};
        const total = getStudentTotal(st.id);
        const examScore = examComp ? Number(entry[examComp.id] || 0) : 0;
        const caTotal = total - examScore;
        const { grade, remark } = computeGrade(total);

        return {
          student_id: st.id,
          class_id: selectedClassId,
          subject_id: selectedSubjectId,
          session_id: activeSession.id,
          term_id: activeTerm.id,
          grading_version_id: activeVersionId,
          ca_scores: { ...entry, total_ca: caTotal },
          exam_score: examScore,
          total_score: total,
          grade,
          remark,
          is_published: publish,
          recorded_by: user?.id || null,
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('results')
        .upsert(rows, { onConflict: 'student_id,subject_id,session_id,term_id' });

      if (error) throw error;

      await logAction(publish ? 'TEACHER_PUBLISH_GRADES' : 'TEACHER_SAVE_GRADES', 'results', selectedSubjectId, {
        class_id: selectedClassId,
        students_graded: rows.length,
      });

      setStatusMessage(
        publish
          ? 'Grades saved and published! Students can now view their updated results.'
          : 'Grades saved! Students can see their recorded scores on their portal.'
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Subject Gradebook</h1>
        <p className="text-sm text-slate-500">
          Select one of your assigned classes and subjects to grade students enrolled in the course.
        </p>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="w-full max-w-md">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              My Assigned Class & Subject
            </label>
            <select
              value={selectedAssignmentKey}
              onChange={(e) => {
                setSelectedAssignmentKey(e.target.value);
                const [cId, sId] = e.target.value.split(':');
                if (cId && sId) setSearchParams({ classId: cId, subjectId: sId });
              }}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Select Class & Subject</option>
              {availableAssignments.map((a) => (
                <option key={a.id} value={`${a.class_id}:${a.subject_id}`}>
                  {a.classes?.name} — {a.subjects?.name}
                </option>
              ))}
            </select>
          </div>

          {currentAssignment && (
            <div className="text-xs text-slate-600 bg-slate-50 px-4 py-2.5 rounded-lg border">
              Class: <strong>{currentAssignment.classes?.name}</strong> • Subject:{' '}
              <strong>{currentAssignment.subjects?.name}</strong> • Term:{' '}
              <strong>{activeTerm?.name || 'No Active Term'}</strong>
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {availableAssignments.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed">
            You have no subject assignments yet. Ask the Principal to assign your teaching subjects and classes.
          </div>
        ) : loadingStudents ? (
          <p className="text-sm text-slate-500">Loading enrolled students...</p>
        ) : students.length === 0 && selectedAssignmentKey ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              No students in this class are currently enrolled in <strong>{currentAssignment?.subjects?.name}</strong>.
              Ask the Principal to assign this course to students under <em>Student Courses</em>.
            </span>
          </div>
        ) : (
          students.length > 0 && (
            <div className="space-y-4 pt-2 border-t overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-slate-500 text-xs uppercase">
                    <th className="py-2.5">Student</th>
                    {components.map((comp) => (
                      <th key={comp.id} className="py-2.5">
                        {comp.name} ({comp.max_score})
                      </th>
                    ))}
                    <th className="py-2.5">Total (100)</th>
                    <th className="py-2.5">Grade</th>
                    <th className="py-2.5">Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {students.map((st) => {
                    const total = getStudentTotal(st.id);
                    const { grade, remark } = computeGrade(total);
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 font-medium text-slate-900">
                          {st.first_name} {st.middle_name || ''} {st.last_name}
                          <span className="block text-xs text-slate-400 font-mono">{st.admission_number}</span>
                        </td>
                        {components.map((comp) => (
                          <td key={comp.id} className="py-2.5">
                            <input
                              type="number"
                              min="0"
                              max={comp.max_score}
                              step="0.5"
                              value={scores[st.id]?.[comp.id] ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const val =
                                  raw === ''
                                    ? ''
                                    : Math.min(Number(comp.max_score), Math.max(0, Number(raw)));
                                setScores((prev) => ({
                                  ...prev,
                                  [st.id]: { ...prev[st.id], [comp.id]: val },
                                }));
                              }}
                              className="w-20 px-2 py-1.5 border rounded-lg text-sm"
                            />
                          </td>
                        ))}
                        <td className="py-2.5 font-bold text-slate-900">{total}</td>
                        <td className="py-2.5 font-bold text-primary">{grade}</td>
                        <td className="py-2.5 text-xs text-slate-600">{remark}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveScores(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg hover:opacity-90"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Scores'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveScores(true)}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Publishing...' : 'Save & Publish Official Results'}</span>
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
