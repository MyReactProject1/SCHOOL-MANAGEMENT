import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Save,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  Clock,
  Send,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { getStudentFullName, sortStudentsAlphabetically } from '../../utils/formatters';
import Modal from '../../components/common/Modal';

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
  const [existingResultsMap, setExistingResultsMap] = useState({}); // student_id -> result row
  const [editRequestsMap, setEditRequestsMap] = useState({}); // student_id -> latest score_edit_request row

  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // Confirmation alert modal state before submitting scores
  const [confirmSubmitState, setConfirmSubmitState] = useState({
    isOpen: false,
    publish: false,
    studentsToSubmit: [],
  });

  // Request Principal Approval modal state
  const [requestModalStudent, setRequestModalStudent] = useState(null);
  const [requestReason, setRequestReason] = useState('');
  const [proposedScores, setProposedScores] = useState({});
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const availableAssignments = React.useMemo(() => (
    activeSession?.id
      ? teachingAssignments.filter((tsa) => tsa.session_id === activeSession.id)
      : teachingAssignments
  ), [teachingAssignments, activeSession?.id]);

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

  const loadEnrolledStudentsAndScores = useCallback(async () => {
    if (!supabase || !selectedClassId || !selectedSubjectId || !activeSession?.id) {
      setStudents([]);
      setScores({});
      setExistingResultsMap({});
      setEditRequestsMap({});
      return;
    }

    setLoadingStudents(true);
    try {
      // 1. Active students in the class (sorted alphabetically A -> Z)
      const { data: classStudents } = await supabase
        .from('students')
        .select('id, admission_number, first_name, middle_name, last_name')
        .eq('current_class_id', selectedClassId)
        .eq('status', 'active')
        .order('first_name', { ascending: true })
        .order('last_name', { ascending: true });

      const activeList = sortStudentsAlphabetically(classStudents || []);
      if (activeList.length === 0) {
        setStudents([]);
        setScores({});
        setExistingResultsMap({});
        setEditRequestsMap({});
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
      const filteredStudents = sortStudentsAlphabetically(
        activeList.filter((s) => enrolledIdSet.has(s.id))
      );
      setStudents(filteredStudents);

      // 3. Load existing scores & edit approval requests for the active term
      if (activeTerm?.id && filteredStudents.length > 0) {
        const [{ data: existingResults }, { data: reqRows }] = await Promise.all([
          supabase
            .from('results')
            .select('*')
            .eq('class_id', selectedClassId)
            .eq('subject_id', selectedSubjectId)
            .eq('session_id', activeSession.id)
            .eq('term_id', activeTerm.id),
          supabase
            .from('score_edit_requests')
            .select('*')
            .eq('class_id', selectedClassId)
            .eq('subject_id', selectedSubjectId)
            .eq('session_id', activeSession.id)
            .eq('term_id', activeTerm.id)
            .order('created_at', { ascending: false }),
        ]);

        const initialScores = {};
        const resMap = {};
        for (const res of existingResults || []) {
          initialScores[res.student_id] = { ...(res.ca_scores || {}) };
          resMap[res.student_id] = res;
        }
        setScores(initialScores);
        setExistingResultsMap(resMap);

        const reqMap = {};
        for (const req of reqRows || []) {
          if (!reqMap[req.student_id]) {
            reqMap[req.student_id] = req;
          }
        }
        setEditRequestsMap(reqMap);
      } else {
        setScores({});
        setExistingResultsMap({});
        setEditRequestsMap({});
      }
    } finally {
      setLoadingStudents(false);
    }
  }, [selectedClassId, selectedSubjectId, activeSession, activeTerm]);

  useEffect(() => {
    setStatusMessage('');
    loadEnrolledStudentsAndScores();
  }, [loadEnrolledStudentsAndScores]);

  const computeGrade = (total) => {
    const match = scales.find((g) => total >= Number(g.min_score) && total <= Number(g.max_score));
    return match ? { grade: match.grade, remark: match.remark } : { grade: 'F', remark: 'Fail' };
  };

  const getStudentTotal = (studentId, sourceScores = scores) => {
    const entry = sourceScores[studentId] || {};
    return components.reduce((sum, comp) => sum + Number(entry[comp.id] || 0), 0);
  };

  // Determine whether a student's row is locked (already inputted & not approved for edit)
  const isStudentRowLocked = (studentId) => {
    const existing = existingResultsMap[studentId];
    if (!existing) return false; // Never inputted yet -> open for entry
    if (existing.edit_unlocked === true) return false; // Principal approved edit -> unlocked!
    return existing.is_locked !== false; // Default locked once saved
  };

  // Check if teacher entered at least one score component for an unlocked student
  const hasAnyScoreEntered = (studentId) => {
    const entry = scores[studentId] || {};
    return components.some((comp) => entry[comp.id] !== '' && entry[comp.id] !== undefined && entry[comp.id] !== null);
  };

  // Step 1: Trigger Confirmation Alert asking teacher to be sure before submitting any score
  const initiateSubmitWithConfirmation = (publish = false) => {
    if (!activeSession?.id || !activeTerm?.id || !selectedClassId || !selectedSubjectId) {
      alert('Ensure an active session, active term, class, and subject are selected.');
      return;
    }

    // Gather all unlocked students who have scores entered (or were unlocked for editing)
    const eligibleStudents = students.filter((st) => {
      if (isStudentRowLocked(st.id)) return false;
      const existing = existingResultsMap[st.id];
      return Boolean(existing?.edit_unlocked) || hasAnyScoreEntered(st.id);
    });

    if (eligibleStudents.length === 0) {
      alert(
        `No new or unlocked scores to submit. If you need to edit an already-submitted score, click "Request Edit Approval" on that student's row.`
      );
      return;
    }

    setConfirmSubmitState({
      isOpen: true,
      publish,
      studentsToSubmit: eligibleStudents,
    });
  };

  // Step 2: Execute submission after teacher confirms they are sure
  const executeConfirmedScoreSubmission = async () => {
    const { publish, studentsToSubmit } = confirmSubmitState;
    setConfirmSubmitState({ isOpen: false, publish: false, studentsToSubmit: [] });

    if (!activeSession?.id || !activeTerm?.id || !selectedClassId || !selectedSubjectId || studentsToSubmit.length === 0) {
      return;
    }

    setSaving(true);
    setStatusMessage('');
    try {
      const examComp = components.find((c) => c.name.toLowerCase().includes('exam'));
      const unlockedApprovedRequestIds = [];

      const rows = studentsToSubmit.map((st) => {
        const entry = scores[st.id] || {};
        const total = getStudentTotal(st.id);
        const examScore = examComp ? Number(entry[examComp.id] || 0) : 0;
        const caTotal = total - examScore;
        const { grade, remark } = computeGrade(total);

        const existing = existingResultsMap[st.id];
        if (existing?.edit_unlocked) {
          const latestReq = editRequestsMap[st.id];
          if (latestReq && latestReq.status === 'approved') {
            unlockedApprovedRequestIds.push(latestReq.id);
          }
        }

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
          is_published: publish || Boolean(existing?.is_published),
          is_locked: true,
          edit_unlocked: false,
          unlocked_by: null,
          unlocked_at: null,
          recorded_by: user?.id || null,
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('results')
        .upsert(rows, { onConflict: 'student_id,subject_id,session_id,term_id' });

      if (error) throw error;

      // Mark any used Principal edit approvals as completed
      if (unlockedApprovedRequestIds.length > 0) {
        await supabase
          .from('score_edit_requests')
          .update({ status: 'completed' })
          .in('id', unlockedApprovedRequestIds);
      }

      await logAction(
        publish ? 'TEACHER_PUBLISH_GRADES' : 'TEACHER_SAVE_GRADES',
        'results',
        selectedSubjectId,
        {
          class_id: selectedClassId,
          students_graded: rows.length,
        }
      );

      await loadEnrolledStudentsAndScores();
      setStatusMessage(
        publish
          ? `Submitted & published scores for ${rows.length} student(s). Scores are now locked and require Principal approval to edit.`
          : `Submitted & saved scores for ${rows.length} student(s). Scores are now locked and require Principal approval to edit.`
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Open Request Edit Approval Modal for a locked student row
  const openEditRequestModal = (student) => {
    const existing = existingResultsMap[student.id];
    setRequestModalStudent(student);
    setRequestReason('');
    setProposedScores({ ...(existing?.ca_scores || {}) });
  };

  const handleSendEditRequest = async (e) => {
    e.preventDefault();
    if (!requestModalStudent || !user?.id || !activeSession?.id || !activeTerm?.id) return;
    const existing = existingResultsMap[requestModalStudent.id];
    if (!existing) return;

    if (!requestReason.trim()) {
      alert('Please explain why you need to edit this already-submitted score.');
      return;
    }

    setSubmittingRequest(true);
    try {
      const examComp = components.find((c) => c.name.toLowerCase().includes('exam'));
      const propTotal = components.reduce((sum, comp) => sum + Number(proposedScores[comp.id] || 0), 0);
      const propExam = examComp ? Number(proposedScores[examComp.id] || 0) : 0;
      const propCaTotal = propTotal - propExam;

      const { error } = await supabase.from('score_edit_requests').insert({
        result_id: existing.id,
        teacher_id: user.id,
        student_id: requestModalStudent.id,
        class_id: selectedClassId,
        subject_id: selectedSubjectId,
        session_id: activeSession.id,
        term_id: activeTerm.id,
        current_ca_scores: existing.ca_scores || {},
        current_exam_score: existing.exam_score || 0,
        current_total_score: existing.total_score || 0,
        proposed_ca_scores: { ...proposedScores, total_ca: propCaTotal },
        proposed_exam_score: propExam,
        proposed_total_score: propTotal,
        reason: requestReason.trim(),
        status: 'pending',
      });

      if (error) throw error;

      await logAction('TEACHER_REQUEST_SCORE_EDIT', 'score_edit_requests', existing.id, {
        student_id: requestModalStudent.id,
        subject_id: selectedSubjectId,
        reason: requestReason.trim(),
      });

      setRequestModalStudent(null);
      setRequestReason('');
      await loadEnrolledStudentsAndScores();
      setStatusMessage(
        `Edit approval request sent to the Principal for ${getStudentFullName(requestModalStudent)}. You will be able to edit once approved.`
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmittingRequest(false);
    }
  };

  const editableCount = students.filter(
    (st) => !isStudentRowLocked(st.id) && (Boolean(existingResultsMap[st.id]?.edit_unlocked) || hasAnyScoreEntered(st.id))
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Subject Gradebook</h1>
        <p className="text-sm text-slate-500">
          Enter student scores carefully. Once submitted, scores are locked and cannot be edited without Principal approval.
        </p>
      </div>

      <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
        <strong>Class record continuity:</strong> Existing student records and scores entered by previous teachers remain available for this assigned class and subject. Submitted scores stay protected by the school's approval and locking rules; a new teacher does not overwrite another teacher's history.
      </div>

      {/* Policy Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong>Score Integrity Rule:</strong> Once you submit a student's score, it becomes <strong>locked</strong> immediately. To change an already-inputted score, click <strong>Request Edit Approval</strong> on that student's row and wait for the Principal's approval.
        </div>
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
                    <th className="py-2.5 w-10">#</th>
                    <th className="py-2.5">Student (A–Z)</th>
                    {components.map((comp) => (
                      <th key={comp.id} className="py-2.5">
                        {comp.name} ({comp.max_score})
                      </th>
                    ))}
                    <th className="py-2.5">Total (100)</th>
                    <th className="py-2.5">Grade</th>
                    <th className="py-2.5">Score Status & Edit Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {students.map((st, idx) => {
                    const total = getStudentTotal(st.id);
                    const { grade, remark } = computeGrade(total);
                    const locked = isStudentRowLocked(st.id);
                    const existing = existingResultsMap[st.id];
                    const latestReq = editRequestsMap[st.id];

                    return (
                      <tr
                        key={st.id}
                        className={locked ? 'bg-slate-50/70' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-2.5 text-xs font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 font-medium text-slate-900">
                          {getStudentFullName(st)}
                          <span className="block text-xs text-slate-400 font-mono">
                            {st.admission_number}
                          </span>
                        </td>
                        {components.map((comp) => (
                          <td key={comp.id} className="py-2.5">
                            <input
                              type="number"
                              min="0"
                              max={comp.max_score}
                              step="0.5"
                              disabled={locked}
                              value={scores[st.id]?.[comp.id] ?? ''}
                              onChange={(e) => {
                                if (locked) return;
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
                              className={`w-20 px-2 py-1.5 border rounded-lg text-sm ${
                                locked
                                  ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed'
                                  : 'bg-white border-slate-300 focus:ring-2 focus:ring-primary'
                              }`}
                            />
                          </td>
                        ))}
                        <td className="py-2.5 font-bold text-slate-900">{total}</td>
                        <td className="py-2.5">
                          <span className="font-bold text-primary">{grade}</span>
                          <span className="block text-[11px] text-slate-500">{remark}</span>
                        </td>
                        <td className="py-2.5">
                          {existing?.edit_unlocked ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                                <Unlock className="w-3 h-3" />
                                Approved to Edit
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                Enter corrected score & submit
                              </span>
                            </div>
                          ) : locked ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-xs font-medium">
                                <Lock className="w-3 h-3" />
                                Locked
                              </span>

                              {latestReq?.status === 'pending' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                                  <Clock className="w-3 h-3" />
                                  Pending Principal Approval
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openEditRequestModal(st)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-primary/40 text-primary hover:bg-primary/5 text-xs font-semibold"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Request Edit Approval</span>
                                </button>
                              )}

                              {latestReq?.status === 'rejected' && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-red-600">
                                  <XCircle className="w-3 h-3" />
                                  Rejected{latestReq.review_note ? `: ${latestReq.review_note}` : ''}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">Ready to input & submit</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t">
                <span className="text-xs text-slate-500">
                  <strong>{editableCount}</strong> unlocked student score(s) ready to submit
                </span>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => initiateSubmitWithConfirmation(false)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'Submitting...' : 'Submit & Lock Scores'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => initiateSubmitWithConfirmation(true)}
                    className="inline-flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{saving ? 'Publishing...' : 'Submit & Publish Official Results'}</span>
                  </button>
                </div>
              </div>
            </div>
          )
        )}
      </div>

      {/* Confirmation Alert Modal Asking Teacher to Be Sure Before Submitting Any Score */}
      <Modal
        isOpen={confirmSubmitState.isOpen}
        onClose={() =>
          setConfirmSubmitState({ isOpen: false, publish: false, studentsToSubmit: [] })
        }
        title="Are You Sure You Want to Submit These Scores?"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-sm text-amber-900">
                Please double-check all scores before submitting!
              </p>
              <p>
                Once you submit these scores, they will be <strong>locked immediately</strong>. You will{' '}
                <strong>NOT</strong> be able to edit any submitted score unless the Principal approves an edit request.
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border space-y-1">
            <div>
              Class & Subject:{' '}
              <strong>
                {currentAssignment?.classes?.name} — {currentAssignment?.subjects?.name}
              </strong>
            </div>
            <div>
              Session & Term:{' '}
              <strong>
                {activeSession?.name} — {activeTerm?.name}
              </strong>
            </div>
            <div>
              Students Being Submitted:{' '}
              <strong>{confirmSubmitState.studentsToSubmit.length} student(s)</strong>
            </div>
          </div>

          {confirmSubmitState.studentsToSubmit.length > 0 && (
            <div className="max-h-44 overflow-y-auto border rounded-lg divide-y text-xs">
              {confirmSubmitState.studentsToSubmit.map((st) => {
                const total = getStudentTotal(st.id);
                const { grade } = computeGrade(total);
                return (
                  <div key={st.id} className="px-3 py-2 flex items-center justify-between">
                    <span className="font-medium text-slate-800">
                      {getStudentFullName(st)}{' '}
                      <span className="text-slate-400 font-mono">({st.admission_number})</span>
                    </span>
                    <span className="font-bold text-slate-900">
                      Total: {total} ({grade})
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                setConfirmSubmitState({ isOpen: false, publish: false, studentsToSubmit: [] })
              }
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              No, Go Back & Review
            </button>
            <button
              type="button"
              onClick={executeConfirmedScoreSubmission}
              className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:opacity-90"
            >
              Yes, I'm Sure — Submit Scores
            </button>
          </div>
        </div>
      </Modal>

      {/* Request Principal Approval Modal */}
      <Modal
        isOpen={Boolean(requestModalStudent)}
        onClose={() => setRequestModalStudent(null)}
        title={
          requestModalStudent
            ? `Request Score Edit Approval — ${getStudentFullName(requestModalStudent)}`
            : 'Request Score Edit Approval'
        }
      >
        {requestModalStudent && (
          <form onSubmit={handleSendEditRequest} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border text-xs space-y-1">
              <p className="font-semibold text-slate-700">Current Locked Scores:</p>
              <p className="font-mono text-slate-900">
                {components
                  .map((c) => `${c.name}: ${existingResultsMap[requestModalStudent.id]?.ca_scores?.[c.id] ?? 0}`)
                  .join(' | ')}{' '}
                → Total: <strong>{existingResultsMap[requestModalStudent.id]?.total_score ?? 0}</strong>
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Proposed Corrected Scores (Optional preview for Principal)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {components.map((comp) => (
                  <div key={comp.id}>
                    <span className="block text-[11px] text-slate-500 mb-1">
                      {comp.name} (Max {comp.max_score})
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={comp.max_score}
                      step="0.5"
                      value={proposedScores[comp.id] ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const val =
                          raw === ''
                            ? ''
                            : Math.min(Number(comp.max_score), Math.max(0, Number(raw)));
                        setProposedScores((prev) => ({ ...prev, [comp.id]: val }));
                      }}
                      className="w-full px-2.5 py-1.5 text-sm border rounded-lg"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Editing Score <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                placeholder="Explain clearly why this score needs to be changed (e.g., script re-mark or entry correction)..."
                className="w-full px-3 py-2 text-sm border rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRequestModalStudent(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingRequest}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingRequest ? 'Sending Request...' : 'Send Request to Principal'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
