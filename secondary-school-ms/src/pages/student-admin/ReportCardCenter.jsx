import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { generateReportCardPDF } from '../../lib/pdfGenerator';
import { sortStudentsAlphabetically, getStudentFullName } from '../../utils/formatters';
import ReportCardPreview from '../../components/documents/ReportCardPreview';

export default function ReportCardCenter() {
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const [students, setStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [results, setResults] = useState([]);
  const [remarks, setRemarks] = useState({ teacher_remark: '', principal_remark: '' });
  const [attendanceSummary, setAttendanceSummary] = useState(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.from('students').select('*, classes(name)').order('first_name').then(({ data }) => setStudents(sortStudentsAlphabetically(data || [])));
  }, []);

  useEffect(() => {
    if (!selectedStudentId || !activeSession || !activeTerm || !supabase) return;
    Promise.all([
      supabase
        .from('results')
        .select('*, subjects(name)')
        .eq('student_id', selectedStudentId)
        .eq('session_id', activeSession.id)
        .eq('term_id', activeTerm.id),
      supabase
        .from('report_remarks')
        .select('*')
        .eq('student_id', selectedStudentId)
        .eq('session_id', activeSession.id)
        .eq('term_id', activeTerm.id)
        .maybeSingle(),
      supabase
        .from('attendance')
        .select('status')
        .eq('student_id', selectedStudentId)
        .eq('session_id', activeSession.id)
        .eq('term_id', activeTerm.id),
    ]).then(([{ data: res }, { data: rem }, { data: att }]) => {
      setResults(
        (res || []).map((r) => ({
          ...r,
          subject_name: r.subjects?.name,
          ca_total: r.ca_scores?.total_ca || 0,
        }))
      );
      setRemarks({
        teacher_remark: rem?.teacher_remark || '',
        principal_remark: rem?.principal_remark || '',
      });
      const attList = att || [];
      const present = attList.filter((a) => a.status === 'present').length;
      const absent = attList.filter((a) => a.status === 'absent').length;
      const late = attList.filter((a) => a.status === 'late').length;
      const percentage = attList.length > 0 ? Math.round(((present + late) / attList.length) * 100) : 0;
      setAttendanceSummary({ present, absent, late, percentage });
    });
  }, [selectedStudentId, activeSession, activeTerm]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId);

  const handleSaveRemarks = async () => {
    if (!selectedStudentId || !activeSession || !activeTerm || !supabase) return;
    await supabase.from('report_remarks').upsert(
      {
        student_id: selectedStudentId,
        session_id: activeSession.id,
        term_id: activeTerm.id,
        teacher_remark: remarks.teacher_remark,
        principal_remark: remarks.principal_remark,
      },
      { onConflict: 'student_id,session_id,term_id' }
    );
    alert('Remarks saved to student report.');
  };

  const handleDownload = () => {
    if (!selectedStudent) return;
    generateReportCardPDF({
      school: settings,
      branding,
      student: { ...selectedStudent, class_name: selectedStudent.classes?.name },
      session: activeSession,
      term: activeTerm,
      results,
      remarks,
      attendanceSummary,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Report Card Center</h1>
        <p className="text-sm text-slate-500">Add remarks, preview report sheets, and export PDFs.</p>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <select
          value={selectedStudentId}
          onChange={(e) => setSelectedStudentId(e.target.value)}
          className="w-full max-w-md px-3 py-2 text-sm border rounded-lg"
        >
          <option value="">Select Student</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {getStudentFullName(s)} ({s.admission_number})
            </option>
          ))}
        </select>

        {selectedStudent && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                placeholder="Class Teacher's Remark"
                value={remarks.teacher_remark}
                onChange={(e) => setRemarks({ ...remarks, teacher_remark: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                placeholder="Principal's Remark"
                value={remarks.principal_remark}
                onChange={(e) => setRemarks({ ...remarks, principal_remark: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleSaveRemarks}
                className="px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg"
              >
                Save Remarks
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg"
              >
                Download PDF Report Card
              </button>
            </div>

            <div className="pt-4">
              <ReportCardPreview
                student={selectedStudent}
                session={activeSession}
                term={activeTerm}
                results={results}
                remarks={remarks}
                attendanceSummary={attendanceSummary}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
