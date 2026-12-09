import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, BookMarked } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Badge from '../../components/common/Badge';
import ImageUploader from '../../components/common/ImageUploader';
import { formatDate } from '../../utils/formatters';

export default function StudentProfile() {
  const { id } = useParams();
  const { activeSession } = useAcademicContext();
  const { logAction } = useAuditLog();
  const [student, setStudent] = useState(null);
  const [classes, setClasses] = useState([]);
  const [enrolments, setEnrolments] = useState([]);
  const [assignedCourses, setAssignedCourses] = useState([]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const loadStudent = async () => {
    if (!supabase) return;
    const [{ data: st }, { data: cls }, { data: enr }] = await Promise.all([
      supabase.from('students').select('*, classes(name)').eq('id', id).single(),
      supabase.from('classes').select('*').order('level_order'),
      supabase
        .from('enrolments')
        .select('*, academic_sessions(name), classes(name)')
        .eq('student_id', id)
        .order('enrolled_at', { ascending: false }),
    ]);
    setStudent(st);
    setForm(st || {});
    setClasses(cls || []);
    setEnrolments(enr || []);

    if (activeSession?.id) {
      const { data: sc } = await supabase
        .from('student_courses')
        .select('*, subjects(name, code)')
        .eq('student_id', id)
        .eq('session_id', activeSession.id);
      setAssignedCourses(sc || []);
    }
  };

  useEffect(() => {
    loadStudent();
  }, [id, activeSession]);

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
          current_class_id: form.current_class_id || null,
          photo_url: form.photo_url,
          status: form.status,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (error) throw error;
      await logAction('UPDATE_STUDENT_PROFILE', 'students', id, { status: form.status });
      setEditing(false);
      loadStudent();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!student) return <LoadingSpinner />;

  return (
    <div className="space-y-6 max-w-3xl">
      <Link
        to="/student-admin/students"
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Student Directory</span>
      </Link>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-4">
            {student.photo_url ? (
              <img
                src={student.photo_url}
                alt={student.first_name}
                className="w-16 h-16 rounded-full object-cover border"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-lg">
                {student.first_name?.[0]}
                {student.last_name?.[0]}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {student.first_name} {student.middle_name || ''} {student.last_name}
              </h1>
              <p className="text-xs text-slate-500">
                Admission No: {student.admission_number} • Exam No: {student.exam_number || '—'}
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
                type="text"
                placeholder="Residential Address"
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="px-3 py-2 text-sm border rounded-lg"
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <span className="text-slate-500 block text-xs">Current Class</span>
              <span className="font-medium">{student.classes?.name || 'Unassigned'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Gender</span>
              <span className="font-medium">{student.gender}</span>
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
              <span className="text-slate-500 block text-xs">Email</span>
              <span className="font-medium">{student.email || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Phone</span>
              <span className="font-medium">{student.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Guardian Name</span>
              <span className="font-medium">{student.guardian_name || '—'}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-xs">Guardian Phone</span>
              <span className="font-medium">{student.guardian_phone || '—'}</span>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <span className="text-slate-500 block text-xs">Residential Address</span>
              <span className="font-medium">{student.address || '—'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Assigned Courses for Active Session */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-slate-800">
              Assigned Courses ({activeSession?.name || 'Current Session'})
            </h2>
          </div>
          <Link to="/principal/student-courses" className="text-xs font-medium text-primary hover:underline">
            Manage Courses
          </Link>
        </div>
        {assignedCourses.length === 0 ? (
          <p className="text-xs text-slate-500">No courses assigned to this student for the active session yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {assignedCourses.map((ac) => (
              <span key={ac.id} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                {ac.subjects?.name} {ac.subjects?.code ? `(${ac.subjects.code})` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <h2 className="font-semibold text-slate-800">Session Enrolment History</h2>
        {enrolments.length === 0 ? (
          <p className="text-xs text-slate-500">No session history recorded yet.</p>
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
