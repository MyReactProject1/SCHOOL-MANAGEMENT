import React, { useEffect, useState } from 'react';
import { BookOpen, Download } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import ReportCardPreview from '../../components/documents/ReportCardPreview';
import { generateReportCardPDF } from '../../lib/pdfGenerator';
import Badge from '../../components/common/Badge';

export default function StudentResults() {
  const { user } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const [student, setStudent] = useState(null);
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [results, setResults] = useState([]);
  const [remarks, setRemarks] = useState({ teacher_remark: '', principal_remark: '' });

  useEffect(() => {
    if (!user || !activeSession || !activeTerm || !supabase) return;
    supabase
      .from('students')
      .select('*, classes(name)')
      .eq('profile_id', user.id)
      .maybeSingle()
      .then(async ({ data: st }) => {
        setStudent(st);
        if (!st) return;

        const [{ data: courses }, { data: res }, { data: rem }] = await Promise.all([
          supabase
            .from('student_courses')
            .select('subject_id, subjects(id, name, code)')
            .eq('student_id', st.id)
            .eq('session_id', activeSession.id),
          supabase
            .from('results')
            .select('*, subjects(name, code)')
            .eq('student_id', st.id)
            .eq('session_id', activeSession.id)
            .eq('term_id', activeTerm.id),
          supabase
            .from('report_remarks')
            .select('*')
            .eq('student_id', st.id)
            .eq('session_id', activeSession.id)
            .eq('term_id', activeTerm.id)
            .maybeSingle(),
        ]);

        setAssignedCourses(courses || []);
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
      });
  }, [user, activeSession, activeTerm]);

  const resultBySubjectId = new Map(results.map((r) => [r.subject_id, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Courses & Academic Gradings</h1>
          <p className="text-sm text-slate-500">
            View your assigned courses, live teacher gradings, Form Master remarks, and termly report card.
          </p>
        </div>
        {results.length > 0 && student && (
          <button
            onClick={() =>
              generateReportCardPDF({
                school: settings,
                branding,
                student: { ...student, class_name: student.classes?.name },
                session: activeSession,
                term: activeTerm,
                results,
                remarks,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg"
          >
            <Download className="w-4 h-4" />
            <span>Download Report Card PDF</span>
          </button>
        )}
      </div>

      {/* Live Course Gradings Overview */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-primary" />
          <h2 className="font-bold text-slate-900">
            My Assigned Courses & Gradings ({activeTerm?.name || 'Active Term'})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-slate-500">
                <th className="py-2.5">Subject</th>
                <th className="py-2.5 text-center">CA Total</th>
                <th className="py-2.5 text-center">Exam</th>
                <th className="py-2.5 text-center">Total (100)</th>
                <th className="py-2.5 text-center">Grade</th>
                <th className="py-2.5">Remark</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {assignedCourses.length === 0 && results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                    No courses or gradings recorded for this term yet.
                  </td>
                </tr>
              ) : (
                (assignedCourses.length > 0
                  ? assignedCourses.map((ac) => ({
                      subject_id: ac.subject_id,
                      subject_name: ac.subjects?.name || 'Subject',
                      rec: resultBySubjectId.get(ac.subject_id),
                    }))
                  : results.map((r) => ({
                      subject_id: r.subject_id,
                      subject_name: r.subject_name,
                      rec: r,
                    }))
                ).map((item) => (
                  <tr key={item.subject_id}>
                    <td className="py-2.5 font-medium text-slate-900">{item.subject_name}</td>
                    <td className="py-2.5 text-center">{item.rec ? item.rec.ca_total : '—'}</td>
                    <td className="py-2.5 text-center">{item.rec ? item.rec.exam_score : '—'}</td>
                    <td className="py-2.5 text-center font-bold">{item.rec ? item.rec.total_score : '—'}</td>
                    <td className="py-2.5 text-center font-bold text-primary">
                      {item.rec ? item.rec.grade : '—'}
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{item.rec ? item.rec.remark : 'Awaiting grade'}</td>
                    <td className="py-2.5 text-right">
                      {item.rec ? (
                        <Badge variant={item.rec.is_published ? 'success' : 'neutral'}>
                          {item.rec.is_published ? 'Published' : 'Graded'}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Pending</Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {student && (
        <ReportCardPreview
          student={student}
          session={activeSession}
          term={activeTerm}
          results={results}
          remarks={remarks}
        />
      )}
    </div>
  );
}
