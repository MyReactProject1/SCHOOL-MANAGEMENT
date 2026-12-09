import React from 'react';
import { useSchool } from '../../contexts/SchoolContext';
import { formatDate } from '../../utils/formatters';

export default function ReportCardPreview({
  student,
  session,
  term,
  results = [],
  remarks = {},
  attendanceSummary = null,
}) {
  const { settings, branding } = useSchool();
  const template = branding?.report_card_template || {};

  const totalObtained = results.reduce((sum, r) => sum + Number(r.total_score || 0), 0);
  const average = results.length > 0 ? (totalObtained / results.length).toFixed(2) : '0.00';

  return (
    <div className="bg-white border border-slate-300 rounded-lg p-6 max-w-3xl mx-auto shadow-sm">
      <div className="text-center border-b-2 pb-4 mb-4" style={{ borderColor: branding?.primary_color }}>
        {branding?.logo_url && (
          <img src={branding.logo_url} alt="School Logo" className="h-14 w-14 mx-auto mb-2 object-contain" />
        )}
        <h2 className="text-xl font-bold uppercase" style={{ color: branding?.primary_color }}>
          {settings?.school_name}
        </h2>
        <p className="text-xs italic text-slate-600">{settings?.motto}</p>
        <p className="text-xs text-slate-500 mt-1">
          {settings?.address} • {settings?.phone}
        </p>
        <div className="mt-3 inline-block px-3 py-1 rounded bg-slate-100 text-xs font-semibold">
          {template.heading || 'TERMLY ACADEMIC REPORT SHEET'}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mb-6 bg-slate-50 p-4 rounded-lg">
        <div className="space-y-1">
          <p>
            <span className="font-semibold">Student:</span> {student?.first_name} {student?.middle_name || ''}{' '}
            {student?.last_name}
          </p>
          <p>
            <span className="font-semibold">Admission No:</span> {student?.admission_number}
          </p>
          <p>
            <span className="font-semibold">Class:</span> {student?.classes?.name || student?.class_name || '—'}
          </p>
        </div>
        <div className="space-y-1">
          <p>
            <span className="font-semibold">Session:</span> {session?.name}
          </p>
          <p>
            <span className="font-semibold">Term:</span> {term?.name}
          </p>
          <p>
            <span className="font-semibold">Next Term Begins:</span>{' '}
            {settings?.next_term_resumption ? formatDate(settings.next_term_resumption) : 'TBA'}
          </p>
        </div>
      </div>

      <table className="w-full text-sm border-collapse border border-slate-300 mb-4">
        <thead>
          <tr className="bg-slate-100">
            <th className="border border-slate-300 p-2 text-left">Subject</th>
            <th className="border border-slate-300 p-2 text-center">CA</th>
            <th className="border border-slate-300 p-2 text-center">Exam</th>
            <th className="border border-slate-300 p-2 text-center">Total</th>
            <th className="border border-slate-300 p-2 text-center">Grade</th>
            <th className="border border-slate-300 p-2 text-left">Remark</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r, idx) => (
            <tr key={idx}>
              <td className="border border-slate-300 p-2">{r.subject_name}</td>
              <td className="border border-slate-300 p-2 text-center">{r.ca_total ?? 0}</td>
              <td className="border border-slate-300 p-2 text-center">{r.exam_score ?? 0}</td>
              <td className="border border-slate-300 p-2 text-center font-semibold">{r.total_score ?? 0}</td>
              <td className="border border-slate-300 p-2 text-center font-bold">{r.grade}</td>
              <td className="border border-slate-300 p-2">{r.remark}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap gap-6 text-xs font-semibold bg-slate-50 px-4 py-2.5 rounded-lg mb-4">
        <span>Total Score: {totalObtained.toFixed(1)}</span>
        <span>Average: {average}%</span>
        <span>Subjects: {results.length}</span>
        {template.showAttendance !== false && attendanceSummary && (
          <span>
            Attendance: {attendanceSummary.present} Present / {attendanceSummary.absent} Absent (
            {attendanceSummary.percentage}%)
          </span>
        )}
      </div>

      {template.showRemarks !== false && (
        <div className="space-y-2 text-sm border-t pt-4">
          <p>
            <span className="font-semibold">Teacher's Remark:</span> {remarks?.teacher_remark || '—'}
          </p>
          <p>
            <span className="font-semibold">Principal's Remark:</span> {remarks?.principal_remark || '—'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-6 pt-8 text-xs text-slate-600">
        {template.showSignature !== false && (
          <div>
            {branding?.signature_url && (
              <img src={branding.signature_url} alt="Signature" className="h-10 object-contain mb-1" />
            )}
            <div className="border-t border-slate-400 pt-1">
              Principal: {settings?.principal_name || 'Authorized Signatory'}
            </div>
          </div>
        )}
        {template.showStamp !== false && (
          <div className="text-right">
            {branding?.stamp_url && (
              <img src={branding.stamp_url} alt="Official Stamp" className="h-12 object-contain ml-auto mb-1" />
            )}
            <div className="border-t border-slate-400 pt-1 inline-block">Official School Stamp</div>
          </div>
        )}
      </div>
    </div>
  );
}
