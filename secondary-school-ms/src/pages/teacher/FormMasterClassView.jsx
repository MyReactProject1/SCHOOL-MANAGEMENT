import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, Edit3, Save, FileText, Shield } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generateReportCardPDF } from '../../lib/pdfGenerator';
import { sortStudentsAlphabetically } from '../../utils/formatters';
import Modal from '../../components/common/Modal';
import ReportCardPreview from '../../components/documents/ReportCardPreview';

export default function FormMasterClassView() {
  const { formMasterClasses, teachingAssignments } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedClassId, setSelectedClassId] = useState('');
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [resultsMap, setResultsMap] = useState({}); // `${student_id}:${subject_id}` -> result row
  const [remarksMap, setRemarksMap] = useState({}); // student_id -> remark string
  const [principalRemarksMap, setPrincipalRemarksMap] = useState({});
  const [savingStudentId, setSavingStudentId] = useState(null);
  const [previewStudent, setPreviewStudent] = useState(null);

  const availableFmClasses = React.useMemo(() => {
    if (!activeSession?.id) return formMasterClasses;
    const filtered = formMasterClasses.filter((fm) => fm.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : formMasterClasses;
  }, [formMasterClasses, activeSession]);

  // Set of subject_ids that this Form Master ALSO teaches in the selected class
  const taughtSubjectIdsInThisClass = React.useMemo(() => {
    const set = new Set();
    for (const tsa of teachingAssignments) {
      if (tsa.class_id === selectedClassId && (!activeSession?.id || tsa.session_id === activeSession.id)) {
        set.add(tsa.subject_id);
      }
    }
    return set;
  }, [teachingAssignments, selectedClassId, activeSession]);

  useEffect(() => {
    const qClass = searchParams.get('classId');
    if (qClass) {
      setSelectedClassId(qClass);
    } else if (availableFmClasses.length > 0 && !selectedClassId) {
      setSelectedClassId(availableFmClasses[0].class_id);
    }
  }, [searchParams, availableFmClasses, selectedClassId]);

  useEffect(() => {
    if (!supabase || !selectedClassId || !activeSession?.id || !activeTerm?.id) return;

    async function loadFormClassData() {
      const [{ data: stList }, { data: resList }, { data: remList }] = await Promise.all([
        supabase
          .from('students')
          .select('*, classes(name)')
          .eq('current_class_id', selectedClassId)
          .eq('status', 'active')
          .order('first_name'),
        supabase
          .from('results')
          .select('*, subjects(id, name, code)')
          .eq('class_id', selectedClassId)
          .eq('session_id', activeSession.id)
          .eq('term_id', activeTerm.id),
        supabase
          .from('report_remarks')
          .select('*')
          .eq('session_id', activeSession.id)
          .eq('term_id', activeTerm.id),
      ]);

      const activeSt = sortStudentsAlphabetically(stList || []);
      setStudents(activeSt);

      // Collect unique subjects present in results or assigned to students in this class
      const subMap = new Map();
      const rMap = {};
      for (const r of resList || []) {
        if (r.subjects) subMap.set(r.subject_id, r.subjects);
        rMap[`${r.student_id}:${r.subject_id}`] = r;
      }

      if (activeSt.length > 0) {
        const { data: scRows } = await supabase
          .from('student_courses')
          .select('subject_id, subjects(id, name, code)')
          .eq('session_id', activeSession.id)
          .in(
            'student_id',
            activeSt.map((s) => s.id)
          );
        for (const sc of scRows || []) {
          if (sc.subjects) subMap.set(sc.subject_id, sc.subjects);
        }
      }

      setSubjects(Array.from(subMap.values()).sort((a, b) => a.name.localeCompare(b.name)));
      setResultsMap(rMap);

      const tRem = {};
      const pRem = {};
      for (const rem of remList || []) {
        tRem[rem.student_id] = rem.teacher_remark || '';
        pRem[rem.student_id] = rem.principal_remark || '';
      }
      setRemarksMap(tRem);
      setPrincipalRemarksMap(pRem);
    }

    loadFormClassData();
  }, [selectedClassId, activeSession, activeTerm]);

  const handleSaveRemark = async (studentId) => {
    if (!activeSession?.id || !activeTerm?.id) return;
    setSavingStudentId(studentId);
    try {
      const { error } = await supabase.from('report_remarks').upsert(
        {
          student_id: studentId,
          session_id: activeSession.id,
          term_id: activeTerm.id,
          teacher_remark: remarksMap[studentId] || '',
        },
        { onConflict: 'student_id,session_id,term_id' }
      );
      if (error) throw error;
      await logAction('FORM_MASTER_SAVE_REMARK', 'report_remarks', studentId, {
        class_id: selectedClassId,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingStudentId(null);
    }
  };

  const getStudentResultsList = (studentId) => {
    return subjects
      .map((sub) => resultsMap[`${studentId}:${sub.id}`])
      .filter(Boolean)
      .map((r) => ({
        ...r,
        subject_name: r.subjects?.name,
        ca_total: r.ca_scores?.total_ca || 0,
      }));
  };

  const currentClassObj = availableFmClasses.find((fm) => fm.class_id === selectedClassId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Form Master Class Administration</h1>
          <p className="text-sm text-slate-500">
            Review live student scores (read-only) and add Form Master remarks for report cards.
          </p>
        </div>

        {availableFmClasses.length > 0 && (
          <select
            value={selectedClassId}
            onChange={(e) => {
              setSelectedClassId(e.target.value);
              setSearchParams({ classId: e.target.value });
            }}
            className="px-3 py-2 text-sm border rounded-lg bg-white"
          >
            {availableFmClasses.map((fm) => (
              <option key={fm.id} value={fm.class_id}>
                Form Class: {fm.classes?.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Read-only enforcement banner */}
      <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>Form Master Policy:</strong> Exam and CA scores are strictly <strong>Read-Only</strong> on this sheet. You can edit scores <em>only</em> for subjects you are assigned to teach.
          </span>
        </div>
        <span className="text-slate-400">
          {currentClassObj?.classes?.name || ''} • {activeTerm?.name || ''}
        </span>
      </div>

      {availableFmClasses.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          You are not assigned as a Form Master for any class in the active session.
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          No active students found in this form class.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10">Student</th>
                  {subjects.map((sub) => {
                    const isMySubject = taughtSubjectIdsInThisClass.has(sub.id);
                    return (
                      <th key={sub.id} className="py-3 px-3 text-center min-w-[110px]">
                        <div className="font-semibold text-slate-700">{sub.code || sub.name}</div>
                        {isMySubject ? (
                          <Link
                            to={`/teacher/gradebook?classId=${selectedClassId}&subjectId=${sub.id}`}
                            className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline font-semibold mt-0.5"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Grade My Subject</span>
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                            <Lock className="w-2.5 h-2.5" />
                            <span>Read-Only</span>
                          </span>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-3 px-3 text-center">Avg %</th>
                  <th className="py-3 px-4 min-w-[260px]">Form Master's Remark (Editable)</th>
                  <th className="py-3 px-4 text-right">Report Card</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {students.map((st) => {
                  const stResults = getStudentResultsList(st.id);
                  const totalObtained = stResults.reduce((s, r) => s + Number(r.total_score || 0), 0);
                  const avg = stResults.length > 0 ? (totalObtained / stResults.length).toFixed(1) : '—';

                  return (
                    <tr key={st.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900 sticky left-0 bg-white">
                        {st.first_name} {st.last_name}
                        <span className="block text-[11px] font-mono text-slate-400">{st.admission_number}</span>
                      </td>

                      {subjects.map((sub) => {
                        const rec = resultsMap[`${st.id}:${sub.id}`];
                        return (
                          <td key={sub.id} className="py-3 px-3 text-center">
                            {rec ? (
                              <div>
                                <span className="font-semibold text-slate-800">{rec.total_score}</span>
                                <span className="ml-1 text-xs font-bold text-primary">({rec.grade})</span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 text-center font-bold text-slate-900">{avg}</td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Enter Form Master remark..."
                            value={remarksMap[st.id] ?? ''}
                            onChange={(e) =>
                              setRemarksMap((prev) => ({ ...prev, [st.id]: e.target.value }))
                            }
                            className="flex-1 px-2.5 py-1.5 text-xs border rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={savingStudentId === st.id}
                            onClick={() => handleSaveRemark(st.id)}
                            title="Save Remark"
                            className="p-1.5 bg-primary text-white rounded-lg hover:opacity-90 shrink-0"
                          >
                            <Save className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewStudent(st)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg hover:bg-slate-50"
                        >
                          <FileText className="w-3.5 h-3.5 text-primary" />
                          <span>Preview</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report Card Preview Modal */}
      <Modal
        isOpen={Boolean(previewStudent)}
        onClose={() => setPreviewStudent(null)}
        title={previewStudent ? `Report Card Preview — ${previewStudent.first_name} ${previewStudent.last_name}` : 'Report Card'}
      >
        {previewStudent && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  generateReportCardPDF({
                    school: settings,
                    branding,
                    student: { ...previewStudent, class_name: previewStudent.classes?.name },
                    session: activeSession,
                    term: activeTerm,
                    results: getStudentResultsList(previewStudent.id),
                    remarks: {
                      teacher_remark: remarksMap[previewStudent.id] || '',
                      principal_remark: principalRemarksMap[previewStudent.id] || '',
                    },
                  })
                }
                className="px-4 py-2 bg-primary text-white text-xs font-semibold rounded-lg"
              >
                Download PDF Report Card
              </button>
            </div>
            <ReportCardPreview
              student={previewStudent}
              session={activeSession}
              term={activeTerm}
              results={getStudentResultsList(previewStudent.id)}
              remarks={{
                teacher_remark: remarksMap[previewStudent.id] || '',
                principal_remark: principalRemarksMap[previewStudent.id] || '',
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
