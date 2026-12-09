import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, Save, FileText, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generateReportCardPDF } from '../../lib/pdfGenerator';
import { sortStudentsAlphabetically, getStudentFullName } from '../../utils/formatters';
import Modal from '../../components/common/Modal';
import ReportCardPreview from '../../components/documents/ReportCardPreview';

const REMARK_PRESETS = [
  'An outstanding academic performance. Keep up the excellent spirit!',
  'A very good result. Keep working hard to stay at the top.',
  'Good performance, though there is room for even greater improvement.',
  'Fair result. Put in more effort and focus in the coming term.',
  'Needs serious academic attention and closer supervision next term.',
];

export default function PrincipalRemarks() {
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();

  const [sessions, setSessions] = useState([]);
  const [terms, setTerms] = useState([]);
  const [classes, setClasses] = useState([]);

  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedTermId, setSelectedTermId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [students, setStudents] = useState([]);
  const [resultsByStudent, setResultsByStudent] = useState({});
  const [teacherRemarks, setTeacherRemarks] = useState({});
  const [principalRemarks, setPrincipalRemarks] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [savingAll, setSavingAll] = useState(false);
  const [previewStudent, setPreviewStudent] = useState(null);

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('academic_sessions').select('*').order('created_at', { ascending: false }),
      supabase.from('academic_terms').select('*').order('created_at', { ascending: true }),
      supabase.from('classes').select('*').order('level_order', { ascending: true }),
    ]).then(([{ data: sess }, { data: trm }, { data: cls }]) => {
      setSessions(sess || []);
      setTerms(trm || []);
      setClasses(cls || []);
      if (cls && cls.length > 0) setSelectedClassId(cls[0].id);
    });
  }, []);

  useEffect(() => {
    if (activeSession?.id && !selectedSessionId) setSelectedSessionId(activeSession.id);
    if (activeTerm?.id && !selectedTermId) setSelectedTermId(activeTerm.id);
  }, [activeSession, activeTerm, selectedSessionId, selectedTermId]);

  useEffect(() => {
    if (!supabase || !selectedClassId || !selectedSessionId || !selectedTermId) return;

    async function loadClassRemarks() {
      const [{ data: stList }, { data: resList }, { data: remList }] = await Promise.all([
        supabase
          .from('students')
          .select('*, classes(name)')
          .eq('current_class_id', selectedClassId)
          .eq('status', 'active')
          .order('first_name'),
        supabase
          .from('results')
          .select('*, subjects(name)')
          .eq('class_id', selectedClassId)
          .eq('session_id', selectedSessionId)
          .eq('term_id', selectedTermId),
        supabase
          .from('report_remarks')
          .select('*')
          .eq('session_id', selectedSessionId)
          .eq('term_id', selectedTermId),
      ]);

      setStudents(sortStudentsAlphabetically(stList || []));

      const rMap = {};
      for (const r of resList || []) {
        if (!rMap[r.student_id]) rMap[r.student_id] = [];
        rMap[r.student_id].push({
          ...r,
          subject_name: r.subjects?.name,
          ca_total: r.ca_scores?.total_ca || 0,
        });
      }
      setResultsByStudent(rMap);

      const tMap = {};
      const pMap = {};
      for (const rem of remList || []) {
        tMap[rem.student_id] = rem.teacher_remark || '';
        pMap[rem.student_id] = rem.principal_remark || '';
      }
      setTeacherRemarks(tMap);
      setPrincipalRemarks(pMap);
    }

    loadClassRemarks();
  }, [selectedClassId, selectedSessionId, selectedTermId]);

  const handleSaveSingle = async (studentId) => {
    if (!selectedSessionId || !selectedTermId) return;
    setSavingId(studentId);
    try {
      const { error } = await supabase.from('report_remarks').upsert(
        {
          student_id: studentId,
          session_id: selectedSessionId,
          term_id: selectedTermId,
          teacher_remark: teacherRemarks[studentId] || '',
          principal_remark: principalRemarks[studentId] || '',
        },
        { onConflict: 'student_id,session_id,term_id' }
      );
      if (error) throw error;
      await logAction('PRINCIPAL_SAVE_REMARK', 'report_remarks', studentId, {
        class_id: selectedClassId,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveAll = async () => {
    if (!selectedSessionId || !selectedTermId || students.length === 0) return;
    setSavingAll(true);
    try {
      const rows = students.map((st) => ({
        student_id: st.id,
        session_id: selectedSessionId,
        term_id: selectedTermId,
        teacher_remark: teacherRemarks[st.id] || '',
        principal_remark: principalRemarks[st.id] || '',
      }));
      const { error } = await supabase
        .from('report_remarks')
        .upsert(rows, { onConflict: 'student_id,session_id,term_id' });
      if (error) throw error;
      await logAction('PRINCIPAL_BULK_SAVE_REMARKS', 'report_remarks', selectedClassId, {
        count: rows.length,
      });
      alert(`Saved Principal's remarks for ${rows.length} student(s).`);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingAll(false);
    }
  };

  const filteredStudents = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        getStudentFullName(s).toLowerCase().includes(q) ||
        String(s.admission_number || '').toLowerCase().includes(q)
    );
  }, [students, searchQuery]);

  const currentSessionObj = sessions.find((s) => s.id === selectedSessionId) || activeSession;
  const currentTermObj = terms.find((t) => t.id === selectedTermId) || activeTerm;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Principal's Report Card Remarks</h1>
          <p className="text-sm text-slate-500">
            Review student averages and Form Master comments, then enter official Principal's remarks on report cards.
          </p>
        </div>

        {students.length > 0 && (
          <button
            type="button"
            disabled={savingAll}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{savingAll ? 'Saving All...' : 'Save All Class Remarks'}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <select
          value={selectedSessionId}
          onChange={(e) => setSelectedSessionId(e.target.value)}
          className="px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Session</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>

        <select
          value={selectedTermId}
          onChange={(e) => setSelectedTermId(e.target.value)}
          className="px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Term</option>
          {terms
            .filter((t) => !selectedSessionId || t.session_id === selectedSessionId)
            .map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
        </select>

        <select
          value={selectedClassId}
          onChange={(e) => setSelectedClassId(e.target.value)}
          className="px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Class</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Search student or admission no..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="px-3 py-2 text-sm border rounded-lg"
        />
      </div>

      {filteredStudents.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          No active students found for the selected class.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStudents.map((st) => {
            const stRes = resultsByStudent[st.id] || [];
            const totalScore = stRes.reduce((s, r) => s + Number(r.total_score || 0), 0);
            const avg = stRes.length > 0 ? (totalScore / stRes.length).toFixed(1) : '—';

            return (
              <div
                key={st.id}
                className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-[220px]">
                  <p className="font-bold text-slate-900">
                    {st.first_name} {st.last_name}
                  </p>
                  <p className="text-xs font-mono text-slate-500">{st.admission_number}</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Subjects Graded: <strong>{stRes.length}</strong> • Term Average:{' '}
                    <strong className="text-primary">{avg}%</strong>
                  </p>
                  {teacherRemarks[st.id] && (
                    <p className="text-[11px] text-slate-500 mt-1 italic">
                      Form Master: "{teacherRemarks[st.id]}"
                    </p>
                  )}
                </div>

                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {REMARK_PRESETS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setPrincipalRemarks((prev) => ({ ...prev, [st.id]: preset }))
                        }
                        className="px-2 py-0.5 text-[11px] rounded bg-slate-100 hover:bg-primary/10 hover:text-primary text-slate-600"
                      >
                        + Preset {idx + 1}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <MessageSquarePlus className="w-4 h-4 text-primary shrink-0" />
                    <input
                      type="text"
                      placeholder="Enter Principal's official remark for report card..."
                      value={principalRemarks[st.id] ?? ''}
                      onChange={(e) =>
                        setPrincipalRemarks((prev) => ({ ...prev, [st.id]: e.target.value }))
                      }
                      className="flex-1 px-3 py-2 text-xs border rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={savingId === st.id}
                      onClick={() => handleSaveSingle(st.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:opacity-90 shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingId === st.id ? 'Saving...' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewStudent(st)}
                      className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 text-xs font-medium rounded-lg hover:bg-slate-50 shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      <span>Report</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={Boolean(previewStudent)}
        onClose={() => setPreviewStudent(null)}
        title={previewStudent ? `Report Card — ${previewStudent.first_name} ${previewStudent.last_name}` : 'Report Card'}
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
                    session: currentSessionObj,
                    term: currentTermObj,
                    results: resultsByStudent[previewStudent.id] || [],
                    remarks: {
                      teacher_remark: teacherRemarks[previewStudent.id] || '',
                      principal_remark: principalRemarks[previewStudent.id] || '',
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
              session={currentSessionObj}
              term={currentTermObj}
              results={resultsByStudent[previewStudent.id] || []}
              remarks={{
                teacher_remark: teacherRemarks[previewStudent.id] || '',
                principal_remark: principalRemarks[previewStudent.id] || '',
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
