import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Sparkles } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useSchool } from '../../contexts/SchoolContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { parseStudentSpreadsheet, downloadCSVTemplate } from '../../utils/csvParser';
import { validateStudentCSVRow } from '../../lib/validators';
import ImageUploader from '../../components/common/ImageUploader';

export default function StudentRegistration() {
  const { roles } = useAuth();
  const studentBase = roles.includes('student_admin') ? '/student-admin/students' : '/principal/students';
  const { settings } = useSchool();
  const { activeSession } = useAcademicContext();
  const { logAction } = useAuditLog();
  const [classes, setClasses] = useState([]);
  const [form, setForm] = useState({
    admission_number: '',
    exam_number: '',
    first_name: '',
    middle_name: '',
    last_name: '',
    gender: 'Male',
    date_of_birth: '',
    email: '',
    portal_password: '',
    phone: '',
    address: '',
    guardian_name: '',
    guardian_phone: '',
    admission_date: new Date().toISOString().split('T')[0],
    current_class_id: '',
    photo_url: '',
    status: 'active',
  });
  const [saving, setSaving] = useState(false);
  const [bulkReport, setBulkReport] = useState(null);
  const [bulkFile, setBulkFile] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!supabase) return;
    supabase.from('classes').select('*').order('level_order').then(({ data }) => setClasses(data || []));
  }, []);

  const generateNumbers = () => {
    // Permanent student ID is assigned by the database when the student is created.
    setForm((prev) => ({ ...prev, exam_number: prev.exam_number || '' }));
  };

  const autoAssignClassCourses = async (studentId, classId) => {
    if (!activeSession?.id || !classId || !supabase) return;
    const { data: csRows } = await supabase
      .from('class_subjects')
      .select('subject_id')
      .eq('class_id', classId);
    if (csRows && csRows.length > 0) {
      const courseRows = csRows.map((cs) => ({
        student_id: studentId,
        subject_id: cs.subject_id,
        session_id: activeSession.id,
      }));
      await supabase
        .from('student_courses')
        .upsert(courseRows, { onConflict: 'student_id,subject_id,session_id' });
    }
  };

  const handleSingleSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    try {
      const { data: existing } = await supabase
        .from('students')
        .select('id')
        .eq('admission_number', form.admission_number.trim())
        .maybeSingle();

      if (form.admission_number.trim() && existing) {
        alert(`Admission number ${form.admission_number} already exists.`);
        setSaving(false);
        return;
      }

      let linkedProfileId = null;

      // Every admitted student receives an institutional login identity.
      {
        const fullName = `${form.first_name.trim()} ${form.last_name.trim()}`;
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('create-user-account', {
          body: {
            password: form.portal_password.trim() || '12345678',
            full_name: fullName,
            role: 'student',
            admission_number: '',
          },
        });

        if (fnErr) throw new Error(`Student portal account could not be created: ${fnErr.message}`);
        if (!fnData?.user?.id) throw new Error('Student portal account creation returned no user ID.');
        linkedProfileId = fnData.user.id;
      }

      const { data: createdStudent, error: stErr } = await supabase
        .from('students')
        .insert({
          profile_id: linkedProfileId,
          admission_number: '',
          exam_number: form.exam_number.trim() || null,
          first_name: form.first_name.trim(),
          middle_name: form.middle_name.trim() || null,
          last_name: form.last_name.trim(),
          gender: form.gender,
          date_of_birth: form.date_of_birth || null,
          email: null,
          phone: form.phone.trim() || null,
          address: form.address.trim(),
          guardian_name: form.guardian_name.trim(),
          guardian_phone: form.guardian_phone.trim(),
          admission_date: form.admission_date || null,
          current_class_id: form.current_class_id || null,
          photo_url: form.photo_url || null,
          status: form.status,
        })
        .select()
        .single();

      if (stErr) throw stErr;

      if (activeSession && form.current_class_id && createdStudent) {
        await supabase.from('enrolments').upsert(
          {
            student_id: createdStudent.id,
            session_id: activeSession.id,
            class_id: form.current_class_id,
            status: 'active',
          },
          { onConflict: 'student_id,session_id' }
        );
        await autoAssignClassCourses(createdStudent.id, form.current_class_id);
      }

      if (linkedProfileId && createdStudent?.student_id) {
        const { error: profileIdError } = await supabase.from('profiles').update({ student_id: createdStudent.student_id, admission_number: createdStudent.student_id }).eq('id', linkedProfileId);
        if (profileIdError) throw profileIdError;
      }
      await logAction('REGISTER_STUDENT', 'students', createdStudent?.id, {
        student_id: createdStudent?.student_id || createdStudent?.admission_number,
      });
      navigate(studentBase);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkUpload = async () => {
    const file = bulkFile;
    if (!file || !supabase || saving) return;
    setBulkReport(null);
    setSaving(true);

    try {
      if (!activeSession?.id) {
        throw new Error('There is no active academic session. Set the active session before importing students.');
      }

      const rows = await parseStudentSpreadsheet(file);
      if (!rows.length) throw new Error('The selected file contains no student rows.');

      const [classResult, subjectResult, existingResult] = await Promise.all([
        supabase.from('classes').select('id,name'),
        supabase.from('subjects').select('id,name,code'),
        supabase.from('students').select('exam_number'),
      ]);
      for (const result of [classResult, subjectResult, existingResult]) {
        if (result.error) throw result.error;
      }

      const classMap = new Map((classResult.data || []).map((c) => [String(c.name).toLowerCase().trim(), c.id]));
      const subjectMap = new Map();
      (subjectResult.data || []).forEach((subject) => {
        subjectMap.set(String(subject.name).toLowerCase().trim(), subject.id);
        if (subject.code) subjectMap.set(String(subject.code).toLowerCase().trim(), subject.id);
      });
      const existingExamNumbers = new Set((existingResult.data || [])
        .map((row) => String(row.exam_number || '').trim().toLowerCase()).filter(Boolean));
      const uploadedExamNumbers = new Set();
      const validRows = [];
      const skipped = [];

      rows.forEach((raw, idx) => {
        const rowNumber = idx + 2;
        const r = { ...raw };
        const fullName = String(r.student_name || r.full_name || r.name || '').trim();
        if (fullName && !r.first_name && !r.last_name) {
          const parts = fullName.split(/\s+/).filter(Boolean);
          r.first_name = parts.shift() || '';
          r.last_name = parts.pop() || '';
          r.middle_name = parts.join(' ') || '';
        }

        const check = validateStudentCSVRow(r);
        if (!check.valid) {
          skipped.push(`Row ${rowNumber}: ${check.errors.join(', ')}`);
          return;
        }

        const className = String(r.class_name || r.class || r.student_class || '').trim();
        const classId = classMap.get(className.toLowerCase());
        if (!classId) {
          skipped.push(`Row ${rowNumber}: Class "${className || '(blank)'}" was not found.`);
          return;
        }

        const subjectText = String(r.subjects || r.subject || r.subject_names || '').trim();
        const subjectNames = subjectText.split(/[;|]/).map((v) => v.trim()).filter(Boolean);
        if (!subjectNames.length) {
          skipped.push(`Row ${rowNumber}: At least one subject is required.`);
          return;
        }

        const subjectIds = [];
        const unknownSubjects = [];
        subjectNames.forEach((name) => {
          const subjectId = subjectMap.get(name.toLowerCase());
          if (!subjectId) unknownSubjects.push(name);
          else if (!subjectIds.includes(subjectId)) subjectIds.push(subjectId);
        });
        if (unknownSubjects.length) {
          skipped.push(`Row ${rowNumber}: Subject(s) not found: ${unknownSubjects.join(', ')}.`);
          return;
        }

        const examNumber = String(r.exam_number || '').trim();
        const examKey = examNumber.toLowerCase();
        if (examKey && (existingExamNumbers.has(examKey) || uploadedExamNumbers.has(examKey))) {
          skipped.push(`Row ${rowNumber}: Examination number "${examNumber}" already exists or is repeated in this file.`);
          return;
        }
        if (examKey) uploadedExamNumbers.add(examKey);

        validRows.push({
          rowNumber,
          student: {
            exam_number: examNumber || null,
            first_name: String(r.first_name).trim(),
            middle_name: String(r.middle_name || '').trim() || null,
            last_name: String(r.last_name).trim(),
            gender: String(r.gender || 'Male').trim(),
            date_of_birth: r.date_of_birth || null,
            email: String(r.email || '').trim() || null,
            phone: String(r.phone || '').trim() || null,
            address: String(r.address || '').trim() || null,
            guardian_name: String(r.guardian_name || '').trim() || null,
            guardian_phone: String(r.guardian_phone || '').trim() || null,
            current_class_id: classId,
            admission_date: new Date().toISOString().slice(0, 10),
            status: 'active',
          },
          subjectIds,
        });
      });

      const imported = [];
      for (const item of validRows) {
        let studentId = null;
        try {
          const { data: student, error: studentError } = await supabase
            .from('students')
            .insert(item.student)
            .select('id,admission_number,current_class_id,first_name,last_name')
            .single();
          if (studentError) throw studentError;
          studentId = student.id;

          const { error: enrolmentError } = await supabase.from('enrolments').upsert({
            student_id: student.id,
            session_id: activeSession.id,
            class_id: student.current_class_id,
            status: 'active',
          }, { onConflict: 'student_id,session_id' });
          if (enrolmentError) throw new Error(`Class enrolment failed: ${enrolmentError.message}`);

          const courseRows = item.subjectIds.map((subjectId) => ({
            student_id: student.id,
            subject_id: subjectId,
            session_id: activeSession.id,
          }));
          const { error: courseError } = await supabase.from('student_courses').upsert(courseRows, {
            onConflict: 'student_id,subject_id,session_id',
          });
          if (courseError) throw new Error(`Subject assignment failed: ${courseError.message}`);

          imported.push(student);
        } catch (rowError) {
          // Do not leave an incomplete student record if enrolment or subject assignment fails.
          if (studentId) {
            await supabase.from('students').delete().eq('id', studentId);
          }
          skipped.push(`Row ${item.rowNumber} (${item.student.first_name} ${item.student.last_name}): ${rowError.message}`);
        }
      }

      await logAction('BULK_IMPORT_STUDENTS', 'students', `${imported.length} records`, {
        admission_numbers: imported.map((student) => student.admission_number),
        source_file: file.name,
        academic_session: activeSession.name,
        skipped_count: skipped.length,
      });
      const report = {
        imported: imported.length,
        skipped,
        generatedIds: imported.map((student) => student.admission_number),
      };
      setBulkReport(report);
      setBulkFile(null);
      if (report.imported > 0) {
        window.alert(`Upload complete. ${report.imported} student(s) successfully imported.${report.skipped.length ? ` ${report.skipped.length} row(s) were skipped; see the report for details.` : ''}`);
      } else {
        window.alert('Upload finished, but no students were imported. Check the report for errors.');
      }
    } catch (err) {
      const message = err.message || 'The file could not be imported.';
      setBulkReport({ imported: 0, skipped: [message], generatedIds: [] });
      window.alert(`Upload failed: ${message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student Registration</h1>
          <p className="text-sm text-slate-500">Register an individual student or bulk import via CSV / Excel.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={generateNumbers}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Automatic ID assignment</span>
          </button>
          <button
            type="button"
            onClick={downloadCSVTemplate}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
          >
            Download CSV Template
          </button>
        </div>
      </div>

      <form onSubmit={handleSingleSubmit} className="bg-white p-6 rounded-xl border border-slate-200 space-y-5">
        <ImageUploader
          bucket="student-photos"
          folder="passports"
          label="Student Passport Photograph"
          currentUrl={form.photo_url}
          onUploaded={(url) => setForm({ ...form, photo_url: url })}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">Student ID and admission number are generated automatically after registration (for example, PMC/student/0001). They are permanent, cannot be edited and are never reused.</div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Examination Number</label>
            <input
              type="text"
              placeholder="e.g. EXM/2026/1001"
              value={form.exam_number}
              onChange={(e) => setForm({ ...form, exam_number: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Assigned Class *</label>
            <select
              required
              value={form.current_class_id}
              onChange={(e) => setForm({ ...form, current_class_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Select Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">First Name *</label>
            <input
              type="text"
              required
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Middle Name</label>
            <input
              type="text"
              value={form.middle_name}
              onChange={(e) => setForm({ ...form, middle_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Surname *</label>
            <input
              type="text"
              required
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Gender *</label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Date of Birth *</label>
            <input
              type="date"
              required
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Admission Date</label>
            <input
              type="date"
              value={form.admission_date}
              onChange={(e) => setForm({ ...form, admission_date: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Institutional Student Email</label>
            <div className="rounded-lg border bg-slate-50 px-3 py-2 text-xs text-slate-600">Generated automatically from the student's name after the Super Admin configures the school domain.</div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Temporary Portal Password</label>
            <input
              type="password"
              minLength={8}
              placeholder="Default: 12345678"
              value={form.portal_password}
              onChange={(e) => setForm({ ...form, portal_password: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Student Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Parent / Guardian Name *</label>
            <input
              type="text"
              required
              value={form.guardian_name}
              onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Parent / Guardian Phone *</label>
            <input
              type="text"
              required
              value={form.guardian_phone}
              onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Residential Address *</label>
          <input
            type="text"
            required
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-lg"
        >
          {saving ? 'Registering Student...' : 'Complete Student Registration'}
        </button>
      </form>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-3">
        <h2 className="font-semibold text-slate-800">Bulk CSV / Excel Registration</h2>
        <p className="text-xs text-slate-500">
          Upload a CSV or Excel file with student_name, class_name and subjects columns. Separate multiple subjects with semicolons (for example: Mathematics; English; Basic Science). Student IDs are generated automatically by the database. The class and subject names must already exist in the school setup, and an active academic session must be selected.
        </p>
        <div className="space-y-3">
          <input
            key={bulkFile?.name || 'bulk-file-empty'}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              setBulkFile(e.target.files?.[0] || null);
              setBulkReport(null);
            }}
            disabled={saving}
            className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:font-medium file:text-slate-700"
          />
          {bulkFile && <p className="text-xs text-slate-600">Selected file: <strong>{bulkFile.name}</strong></p>}
          <button
            type="button"
            onClick={handleBulkUpload}
            disabled={!bulkFile || saving}
            className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Uploading and registering students…' : 'Upload and Register Students'}
          </button>
        </div>
        {saving && <p role="status" aria-live="polite" className="text-sm text-primary">Uploading file, validating records, saving students and assigning subjects. Please wait…</p>}
        {bulkReport && (
          <div className="p-3 rounded-lg bg-slate-50 border text-xs space-y-1">
            <p role="status" aria-live="polite" className="font-semibold text-emerald-700">{bulkReport.imported > 0 ? `Upload successful: ${bulkReport.imported} student(s) imported.` : 'Upload completed: no students were imported.'}</p>
            {bulkReport.generatedIds?.length > 0 && <div className="pt-2"><p className="font-semibold text-slate-700">Generated student IDs</p><p className="text-slate-600 break-words">{bulkReport.generatedIds.join(', ')}</p></div>}
            {bulkReport.skipped.length > 0 && (
              <ul className="list-disc pl-4 text-red-600">
                {bulkReport.skipped.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
