import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Save,
  BookMarked,
  FileSpreadsheet,
  CalendarCheck,
  CreditCard,
  Download,
  Lock,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useSchool } from '../../contexts/SchoolContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { generateReportCardPDF } from '../../lib/pdfGenerator';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Badge from '../../components/common/Badge';
import ImageUploader from '../../components/common/ImageUploader';
import { formatDate, formatNaira, getStudentFullName } from '../../utils/formatters';

export default function StudentProfile() {
  const { id } = useParams();
  const { activeSession, activeTerm } = useAcademicContext();
  const { settings, branding } = useSchool();
  const { logAction } = useAuditLog();

  const [student, setStudent] = useState(null);
  const [classes, setClasses] = useState([]);
  const [enrolments, setEnrolments] = useState([]);
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [allResults, setAllResults] = useState([]);
  const [allRemarks, setAllRemarks] = useState([]);
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [caComponents, setCaComponents] = useState([]);

  const [selectedSessionFilter, setSelectedSessionFilter] = useState('all');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const loadStudentCompleteRecord = async () => {
    if (!supabase) return;
    const [
      { data: st },
      { data: cls },
      { data: enr },
      { data: sc },
      { data: res },
      { data: rem },
      { data: att },
      { data: inv },
      { data: pay },
      { data: comps },
    ] = await Promise.all([
      supabase.from('students').select('*, classes(name)').eq('id', id).single(),
      supabase.from('classes').select('*').order('level_order'),
      supabase
        .from('enrolments')
        .select('*, academic_sessions(name), classes(name)')
        .eq('student_id', id)
        .order('enrolled_at', { ascending: false }),
      supabase
        .from('student_courses')
        .select('*, subjects(name, code), academic_sessions(id, name)')
        .eq('student_id', id),
      supabase
        .from('results')
        .select('*, subjects(name, code), classes(name), academic_sessions(id, name), academic_terms(id, name)')
        .eq('student_id', id)
        .order('created_at', { ascending: false }),
      supabase
        .from('report_remarks')
        .select('*, academic_sessions(name), academic_terms(name)')
        .eq('student_id', id),
      supabase
        .from('attendance')
        .select('*, academic_sessions(name), academic_terms(name)')
        .eq('student_id', id)
        .order('attendance_date', { ascending: false }),
      supabase
        .from('invoices')
        .select('*, academic_sessions(name), academic_terms(name), classes(name)')
        .eq('student_id', id)
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select('*')
        .eq('student_id', id)
        .order('payment_date', { ascending: false }),
      supabase.from('ca_configurations').select('*').order('weight_order'),
    ]);

    setStudent(st);
    setForm(st || {});
    setClasses(cls || []);
    setEnrolments(enr || []);
    setAssignedCourses(sc || []);
    setAllResults(res || []);
    setAllRemarks(rem || []);
    setAttendanceRecords(att || []);
    setInvoices(inv || []);
    setPayments(pay || []);
    setCaComponents(
      comps && comps.length > 0
        ? comps
        : [
            { id: 'ca1', name: '1st CA', max_score: 10 },
            { id: 'ca2', name: '2nd CA', max_score: 10 },
            { id: 'exam', name: 'Examination', max_score: 80 },
          ]
    );
  };

  useEffect(() => {
    loadStudentCompleteRecord();
  }, [id]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase
        .from('students')
        .update({
          first_name: form.first_name,
          middle_name: form.middle_name,
          last_name: form.last_name,
          exam_number: form.exam_number,
          gender: form.gender,
          date_of_birth: form.date_of_birth || null,
          email: form.email,
          phone: form.phone,
          address: form.address,
          guardian_name: form.guardian_name,
          guardian_phone: form.guardian_phone,
          guardian_email: form.guardian_email,
          current_class_id: form.current_class_id || null,
          photo_url: form.photo_url,
          status: form.status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (error) throw error;
      await logAction('UPDATE_STUDENT_PROFILE', 'students', id, { status: form.status });
      setEditing(false);
      loadStudentCompleteRecord();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Group academic results by Session + Term so every term's full sheet displays cleanly
  const groupedResultsByTerm = useMemo(() => {
    const groups = new Map();
    for (const r of allResults) {
      if (selectedSessionFilter !== 'all' && r.session_id !== selectedSessionFilter) continue;
      const key = `${r.session_id}:${r.term_id}`;
      if (!groups.has(key)) {
        const rem = allRemarks.find(
          (rm) => rm.session_id === r.session_id && rm.term_id === r.term_id
        );
        groups.set(key, {
          key,
          sessionId: r.session_id,
          termId: r.term_id,
          sessionName: r.academic_sessions?.name || 'Session',
          termName: r.academic_terms?.name || 'Term',
          className: r.classes?.name || student?.classes?.name || '',
          items: [],
          remarks: {
            teacher_remark: rem?.teacher_remark || '',
            principal_remark: rem?.principal_remark || '',
          },
        });
      }
      groups.get(key).items.push({
        ...r,
        subject_name: r.subjects?.name || 'Subject',
        ca_total: r.ca_scores?.total_ca ?? 0,
      });
    }

    for (const grp of groups.values()) {
      grp.items.sort((a, b) => a.subject_name.localeCompare(b.subject_name));
    }
    return Array.from(groups.values());
  }, [allResults, allRemarks, selectedSessionFilter, student]);

  const availableSessionsInResults = useMemo(() => {
    const map = new Map();
    for (const r of allResults) {
      if (r.session_id && r.academic_sessions?.name) {
        map.set(r.session_id, r.academic_sessions.name);
      }
    }
    return Array.from(map.entries());
  }, [allResults]);

  const attendanceSummary = useMemo(() => {
    const total = attendanceRecords.length;
    const present = attendanceRecords.filter((a) => a.status === 'present').length;
    const absent = attendanceRecords.filter((a) => a.status === 'absent').length;
    const late = attendanceRecords.filter((a) => a.status === 'late').length;
    const excused = attendanceRecords.filter((a) => a.status === 'excused').length;
    const percentage = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { total, present, absent, late, excused, percentage };
  }, [attendanceRecords]);

  const financeSummary = useMemo(() => {
    const totalBilled = invoices.reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + Number(inv.amount_paid || 0), 0);
    const balance = Math.max(0, totalBilled - totalPaid);
    return { totalBilled, totalPaid, balance };
  }, [invoices]);

  if (!student) return <LoadingSpinner />;

  const fullName = getStudentFullName(student);

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/student-admin/students"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-primary font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Alphabetical Student Directory</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a href="#bio-section" className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700">
            Bio & Guardian
          </a>
          <a href="#courses-section" className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700">
            Courses ({assignedCourses.length})
          </a>
          <a href="#results-section" className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700">
            Academic Results ({allResults.length})
          </a>
          <a href="#attendance-section" className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700">
            Attendance ({attendanceSummary.percentage}%)
          </a>
          <a href="#finance-section" className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700">
            Fees & Receipts ({invoices.length})
          </a>
        </div>
      </div>

      {/* 1. Student Identity, Bio & Guardian Section */}
      <div id="bio-section" className="bg-white p-6 rounded-xl border border-slate-200 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-4">
            {student.photo_url ? (
              <img
                src={student.photo_url}
                alt={fullName}
                className="w-16 h-16 rounded-full object-cover border"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-lg">
                {student.first_name?.[0]}
                {student.last_name?.[0]}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">{fullName}</h1>
              <p className="text-xs text-slate-500 font-mono">
                Admission No: <strong>{student.admission_number}</strong> • Exam No:{' '}
                <strong>{student.exam_number || '—'}</strong> • Class:{' '}
                <strong>{student.classes?.name || 'Unassigned'}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge variant={student.status === 'active' ? 'success' : 'warning'}>{student.status}</Badge>
            <button
              type="button"
              onClick={() => setEditing((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-medium border rounded-lg hover:bg-slate-50"
            >
              {editing ? 'Cancel Edit' : 'Edit Profile'}
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={handleSave} className="space-y-4">
            <ImageUploader
              bucket="student-photos"
              folder="passports"
              label="Update Photograph"
              currentUrl={form.photo_url}
              onUploaded={(url) => setForm({ ...form, photo_url: url })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="First Name"
                value={form.first_name || ''}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                placeholder="Middle Name"
                value={form.middle_name || ''}
                onChange={(e) => setForm({ ...form, middle_name: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Surname"
                value={form.last_name || ''}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                placeholder="Exam Number"
                value={form.exam_number || ''}
                onChange={(e) => setForm({ ...form, exam_number: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <select
                value={form.current_class_id || ''}
                onChange={(e) => setForm({ ...form, current_class_id: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              >
                <option value="">Unassigned</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select
                value={form.status || 'active'}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              >
                <option value="active">Active</option>
                <option value="graduated">Graduated (Archive)</option>
                <option value="transferred">Transferred (Archive)</option>
                <option value="withdrawn">Withdrawn (Archive)</option>
                <option value="suspended">Suspended</option>
              </select>
              <input
                type="text"
                placeholder="Guardian Name"
                value={form.guardian_name || ''}
                onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                placeholder="Guardian Phone"
                value={form.guardian_phone || ''}
                onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="email"
                placeholder="Guardian Email"
                value={form.guardian_email || ''}
                onChange={(e) => setForm({ ...form, guardian_email: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
              />
              <input
                type="text"
                placeholder="Residential Address"
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg sm:col-span-3"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-slate-500 block text-xs">Current Class</span>
              <span className="font-semibold text-slate-900">{student.classes?.name || 'Unassigned'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Gender</span>
              <span className="font-medium">{student.gender || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Date of Birth</span>
              <span className="font-medium">{formatDate(student.date_of_birth)}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Admission Date</span>
              <span className="font-medium">{formatDate(student.admission_date)}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Student Email</span>
              <span className="font-medium">{student.email || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Student Phone</span>
              <span className="font-medium">{student.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Guardian Name</span>
              <span className="font-medium">{student.guardian_name || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Guardian Phone / Email</span>
              <span className="font-medium block">{student.guardian_phone || '—'}</span>
              {student.guardian_email && (
                <span className="text-xs text-slate-500 block">{student.guardian_email}</span>
              )}
            </div>
            <div className="col-span-2 sm:col-span-4">
              <span className="text-slate-500 block text-xs">Residential Address</span>
              <span className="font-medium">{student.address || '—'}</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Assigned Courses */}
      <div id="courses-section" className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-slate-900">
              Assigned Courses ({assignedCourses.length})
            </h2>
          </div>
          <Link to="/principal/student-courses" className="text-xs font-medium text-primary hover:underline">
            Manage Course Assignments
          </Link>
        </div>
        {assignedCourses.length === 0 ? (
          <p className="text-xs text-slate-500">No courses assigned to this student yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {assignedCourses
              .slice()
              .sort((a, b) => (a.subjects?.name || '').localeCompare(b.subjects?.name || ''))
              .map((ac) => (
                <span key={ac.id} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                  {ac.subjects?.name} {ac.subjects?.code ? `(${ac.subjects.code})` : ''}
                  {ac.academic_sessions?.name ? ` • ${ac.academic_sessions.name}` : ''}
                </span>
              ))}
          </div>
        )}
      </div>

      {/* 3. Complete Academic Results & Report Cards Across All Sessions/Terms */}
      <div id="results-section" className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-slate-900">
              Complete Academic Results & Report Cards ({allResults.length} subject records)
            </h2>
          </div>

          {availableSessionsInResults.length > 0 && (
            <select
              value={selectedSessionFilter}
              onChange={(e) => setSelectedSessionFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border rounded-lg bg-white"
            >
              <option value="all">Show All Sessions & Terms</option>
              {availableSessionsInResults.map(([sId, sName]) => (
                <option key={sId} value={sId}>{sName}</option>
              ))}
            </select>
          )}
        </div>

        {groupedResultsByTerm.length === 0 ? (
          <p className="text-xs text-slate-500">No examination or CA scores have been recorded for this student yet.</p>
        ) : (
          <div className="space-y-6">
            {groupedResultsByTerm.map((grp) => {
              const totalObtained = grp.items.reduce((sum, item) => sum + Number(item.total_score || 0), 0);
              const avgScore = grp.items.length > 0 ? (totalObtained / grp.items.length).toFixed(2) : '0.00';

              return (
                <div key={grp.key} className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-sm text-slate-900">
                        {grp.sessionName} — {grp.termName} ({grp.className})
                      </h3>
                      <p className="text-xs text-slate-600">
                        Subjects Graded: <strong>{grp.items.length}</strong> • Total Score:{' '}
                        <strong>{totalObtained}</strong> • Term Average:{' '}
                        <strong className="text-primary">{avgScore}%</strong>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        generateReportCardPDF({
                          school: settings,
                          branding,
                          student: { ...student, class_name: grp.className },
                          session: { name: grp.sessionName },
                          term: { name: grp.termName },
                          results: grp.items,
                          remarks: grp.remarks,
                          attendanceSummary,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Report Card PDF</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b text-xs uppercase text-slate-500 bg-white">
                          <th className="py-2.5 px-4">Subject</th>
                          {caComponents
                            .filter((c) => !c.name.toLowerCase().includes('exam'))
                            .map((comp) => (
                              <th key={comp.id} className="py-2.5 px-3 text-center">
                                {comp.name} ({comp.max_score})
                              </th>
                            ))}
                          <th className="py-2.5 px-3 text-center">Total CA</th>
                          <th className="py-2.5 px-3 text-center">Exam</th>
                          <th className="py-2.5 px-3 text-center">Total (100)</th>
                          <th className="py-2.5 px-3 text-center">Grade</th>
                          <th className="py-2.5 px-3">Remark</th>
                          <th className="py-2.5 px-4 text-right">Lock Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {grp.items.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              {item.subject_name}
                              {item.subjects?.code && (
                                <span className="ml-1.5 text-xs font-mono text-slate-400">
                                  ({item.subjects.code})
                                </span>
                              )}
                            </td>
                            {caComponents
                              .filter((c) => !c.name.toLowerCase().includes('exam'))
                              .map((comp) => (
                                <td key={comp.id} className="py-2.5 px-3 text-center text-slate-700">
                                  {item.ca_scores?.[comp.id] ?? '—'}
                                </td>
                              ))}
                            <td className="py-2.5 px-3 text-center font-medium text-slate-800">
                              {item.ca_scores?.total_ca ?? 0}
                            </td>
                            <td className="py-2.5 px-3 text-center font-medium text-slate-800">
                              {item.exam_score ?? 0}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-900">
                              {item.total_score ?? 0}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-primary">
                              {item.grade || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600">{item.remark || '—'}</td>
                            <td className="py-2.5 px-4 text-right">
                              {item.edit_unlocked ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-medium">
                                  <Unlock className="w-3 h-3" />
                                  Unlocked for Edit
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                                  <Lock className="w-3 h-3" />
                                  Locked
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {(grp.remarks.teacher_remark || grp.remarks.principal_remark) && (
                    <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 font-semibold">Form Master's Remark: </span>
                        <span className="text-slate-800">{grp.remarks.teacher_remark || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 font-semibold">Principal's Remark: </span>
                        <span className="text-slate-800">{grp.remarks.principal_remark || '—'}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Attendance Summary & Records */}
      <div id="attendance-section" className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-slate-900">Attendance Summary & Records</h2>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-700">
              Total Days: <strong>{attendanceSummary.total}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700">
              Present: <strong>{attendanceSummary.present}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-red-50 text-red-700">
              Absent: <strong>{attendanceSummary.absent}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-700">
              Late: <strong>{attendanceSummary.late}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-primary/10 text-primary font-semibold">
              Rate: {attendanceSummary.percentage}%
            </span>
          </div>
        </div>

        {attendanceRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No attendance entries recorded for this student yet.</p>
        ) : (
          <div className="max-h-60 overflow-y-auto border rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="py-2 px-4">Date</th>
                  <th className="py-2 px-4">Session / Term</th>
                  <th className="py-2 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {attendanceRecords.map((att) => (
                  <tr key={att.id}>
                    <td className="py-2 px-4 font-medium">{formatDate(att.attendance_date)}</td>
                    <td className="py-2 px-4 text-slate-600">
                      {att.academic_sessions?.name || '—'} • {att.academic_terms?.name || '—'}
                    </td>
                    <td className="py-2 px-4">
                      <Badge
                        variant={
                          att.status === 'present'
                            ? 'success'
                            : att.status === 'absent'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {att.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. Fees, Invoices & Payment Receipts */}
      <div id="finance-section" className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-slate-900">Fees, Invoices & Payment History</h2>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-700">
              Total Billed: <strong>{formatNaira(financeSummary.totalBilled)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700">
              Total Paid: <strong>{formatNaira(financeSummary.totalPaid)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-800">
              Balance: <strong>{formatNaira(financeSummary.balance)}</strong>
            </span>
          </div>
        </div>

        {invoices.length === 0 ? (
          <p className="text-xs text-slate-500">No invoices generated for this student yet.</p>
        ) : (
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="py-2.5 px-4">Invoice No</th>
                  <th className="py-2.5 px-4">Session / Term</th>
                  <th className="py-2.5 px-4">Total Amount</th>
                  <th className="py-2.5 px-4">Amount Paid</th>
                  <th className="py-2.5 px-4">Balance</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoices.map((inv) => {
                  const bal = Math.max(0, Number(inv.total_amount || 0) - Number(inv.amount_paid || 0));
                  return (
                    <tr key={inv.id}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{inv.invoice_number}</td>
                      <td className="py-2.5 px-4">
                        {inv.academic_sessions?.name || '—'} • {inv.academic_terms?.name || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-medium">{formatNaira(inv.total_amount)}</td>
                      <td className="py-2.5 px-4 text-emerald-700 font-medium">{formatNaira(inv.amount_paid)}</td>
                      <td className="py-2.5 px-4 font-semibold">{formatNaira(bal)}</td>
                      <td className="py-2.5 px-4">
                        <Badge
                          variant={
                            inv.status === 'paid'
                              ? 'success'
                              : inv.status === 'partial'
                              ? 'warning'
                              : 'danger'
                          }
                        >
                          {inv.status}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {payments.length > 0 && (
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-semibold uppercase text-slate-500">Payment Receipts ({payments.length})</h3>
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 px-4">Receipt No</th>
                    <th className="py-2 px-4">Date</th>
                    <th className="py-2 px-4">Method</th>
                    <th className="py-2 px-4">Amount Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-4 font-mono font-semibold">{p.receipt_number}</td>
                      <td className="py-2 px-4">{formatDate(p.payment_date)}</td>
                      <td className="py-2 px-4 capitalize">{String(p.payment_method || '').replace('_', ' ')}</td>
                      <td className="py-2 px-4 font-bold text-emerald-700">{formatNaira(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 6. Session Enrolment History */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-slate-900">Session Enrolment History ({enrolments.length})</h2>
        </div>
        {enrolments.length === 0 ? (
          <p className="text-xs text-slate-500">No session enrolment history recorded yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {enrolments.map((enr) => (
              <li key={enr.id} className="py-2 flex items-center justify-between">
                <span>
                  <strong>{enr.academic_sessions?.name}</strong> — {enr.classes?.name}
                </span>
                <Badge variant="neutral">{enr.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
