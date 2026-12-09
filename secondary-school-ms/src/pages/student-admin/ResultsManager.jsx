import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { getStudentFullName, sortStudentsAlphabetically } from '../../utils/formatters';
import Modal from '../../components/common/Modal';

export default function ResultsManager() {
  const { activeSession, activeTerm } = useAcademicContext();
  const { logAction } = useAuditLog();
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [components, setComponents] = useState([]);
  const [scales, setScales] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState(null);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [students, setStudents] = useState([]);
  const [scores, setScores] = useState({});
  const [confirmState, setConfirmState] = useState({ isOpen: false, publish: false });

  useEffect(() => {
    if (!supabase) return;
    async function init() {
      const [{ data: c }, { data: s }, { data: comps }, { data: ver }] = await Promise.all([
        supabase.from('classes').select('*').order('level_order'),
        supabase.from('subjects').select('*').order('name'),
        supabase.from('ca_configurations').select('*').order('weight_order'),
        supabase.from('grading_versions').select('*').eq('is_active', true).limit(1).maybeSingle(),
      ]);
      setClasses(c || []);
      setSubjects(s || []);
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
    init();
  }, []);

  useEffect(() => {
    if (!selectedClass || !supabase) return;
    supabase
      .from('students')
      .select('*')
      .eq('current_class_id', selectedClass)
      .eq('status', 'active')
      .order('first_name', { ascending: true })
      .order('last_name', { ascending: true })
      .then(({ data }) => setStudents(sortStudentsAlphabetically(data || [])));
  }, [selectedClass]);

  useEffect(() => {
    if (!supabase || !selectedClass || !selectedSubject || !activeSession?.id || !activeTerm?.id) {
      setScores({});
      return;
    }
    supabase
      .from('results')
      .select('student_id, ca_scores')
      .eq('class_id', selectedClass)
      .eq('subject_id', selectedSubject)
      .eq('session_id', activeSession.id)
      .eq('term_id', activeTerm.id)
      .then(({ data }) => {
        const map = {};
        for (const r of data || []) {
          map[r.student_id] = { ...(r.ca_scores || {}) };
        }
        setScores(map);
      });
  }, [selectedClass, selectedSubject, activeSession, activeTerm]);

  const computeGrade = (total) => {
    const match = scales.find((g) => total >= Number(g.min_score) && total <= Number(g.max_score));
    return match ? { grade: match.grade, remark: match.remark } : { grade: 'F', remark: 'Fail' };
  };

  const getStudentTotal = (studentId) => {
    const entry = scores[studentId] || {};
    return components.reduce((sum, comp) => sum + Number(entry[comp.id] || 0), 0);
  };

  const classAverage =
    students.length > 0
      ? (students.reduce((sum, st) => sum + getStudentTotal(st.id), 0) / students.length).toFixed(2)
      : '0.00';

  const requestConfirmSave = (publish = false) => {
    if (!activeSession || !activeTerm || !selectedSubject || !supabase) {
      alert('Ensure an active session, term, class, and subject are selected.');
      return;
    }
    setConfirmState({ isOpen: true, publish });
  };

  const handleSave = async () => {
    const publish = confirmState.publish;
    setConfirmState({ isOpen: false, publish: false });
    if (!activeSession || !activeTerm || !selectedSubject || !supabase) return;

    const examComp = components.find((c) => c.name.toLowerCase().includes('exam'));
    const rows = students.map((st) => {
      const entry = scores[st.id] || {};
      const total = getStudentTotal(st.id);
      const examScore = examComp ? Number(entry[examComp.id] || 0) : 0;
      const caTotal = total - examScore;
      const { grade, remark } = computeGrade(total);

      return {
        student_id: st.id,
        class_id: selectedClass,
        subject_id: selectedSubject,
        session_id: activeSession.id,
        term_id: activeTerm.id,
        grading_version_id: activeVersionId,
        ca_scores: { ...entry, total_ca: caTotal },
        exam_score: examScore,
        total_score: total,
        grade,
        remark,
        is_published: publish,
        is_locked: true,
        edit_unlocked: false,
      };
    });

    const { error } = await supabase
      .from('results')
      .upsert(rows, { onConflict: 'student_id,subject_id,session_id,term_id' });

    if (error) {
      alert(error.message);
      return;
    }

    await logAction(publish ? 'PUBLISH_RESULTS' : 'SAVE_DRAFT_RESULTS', 'results', selectedSubject, {
      class_id: selectedClass,
      count: rows.length,
    });
    alert(publish ? 'Results saved and published!' : 'Scores saved.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Results Manager</h1>
        <p className="text-sm text-slate-500">
          Enter continuous assessment and examination scores with automatic grade calculation.
        </p>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg"
          >
            <option value="">Select Subject</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>{sub.name}</option>
            ))}
          </select>
        </div>

        {students.length > 0 && selectedSubject && (
          <div className="space-y-4 pt-4 border-t overflow-x-auto">
            <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-4 py-2 rounded-lg">
              <span>Students in Class (A–Z): <strong>{students.length}</strong></span>
              <span>Class Subject Average: <strong>{classAverage}%</strong></span>
            </div>

            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-slate-500">
                  <th className="py-2">Student (A–Z)</th>
                  {components.map((comp) => (
                    <th key={comp.id} className="py-2">
                      {comp.name} ({comp.max_score})
                    </th>
                  ))}
                  <th className="py-2">Total</th>
                  <th className="py-2">Grade</th>
                  <th className="py-2">Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {students.map((st) => {
                  const total = getStudentTotal(st.id);
                  const { grade, remark } = computeGrade(total);
                  return (
                    <tr key={st.id}>
                      <td className="py-2 font-medium">
                        {getStudentFullName(st)}
                        <span className="block text-xs text-slate-400">{st.admission_number}</span>
                      </td>
                      {components.map((comp) => (
                        <td key={comp.id} className="py-2">
                          <input
                            type="number"
                            min="0"
                            max={comp.max_score}
                            step="0.5"
                            value={scores[st.id]?.[comp.id] ?? ''}
                            onChange={(e) => {
                              const val = Math.min(Number(comp.max_score), Math.max(0, Number(e.target.value)));
                              setScores({
                                ...scores,
                                [st.id]: { ...scores[st.id], [comp.id]: e.target.value === '' ? '' : val },
                              });
                            }}
                            className="w-20 px-2 py-1 border rounded"
                          />
                        </td>
                      ))}
                      <td className="py-2 font-bold">{total}</td>
                      <td className="py-2 font-bold text-primary">{grade}</td>
                      <td className="py-2 text-xs text-slate-600">{remark}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => requestConfirmSave(false)}
                className="px-4 py-2 bg-slate-800 text-white text-sm rounded-lg"
              >
                Save Scores
              </button>
              <button
                type="button"
                onClick={() => requestConfirmSave(true)}
                className="px-4 py-2 bg-primary text-white text-sm rounded-lg"
              >
                Save & Publish
              </button>
            </div>
          </div>
        )}
      </div>

      <Modal
        isOpen={confirmState.isOpen}
        onClose={() => setConfirmState({ isOpen: false, publish: false })}
        title="Are You Sure You Want to Submit These Scores?"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p>
              Please double-check all entered scores for <strong>{students.length}</strong> student(s) before confirming submission.
            </p>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setConfirmState({ isOpen: false, publish: false })}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
            >
              No, Go Back & Review
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg"
            >
              Yes, I'm Sure — Submit Scores
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
