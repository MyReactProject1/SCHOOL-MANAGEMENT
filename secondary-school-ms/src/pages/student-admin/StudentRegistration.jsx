import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../lib/supabaseClient';
import { useSchool } from '../../contexts/SchoolContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { parseStudentSpreadsheet, downloadCSVTemplate } from '../../utils/csvParser';
import { validateStudentCSVRow } from '../../lib/validators';
import ImageUploader from '../../components/common/ImageUploader';

export default function StudentRegistration() {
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
  const navigate = useNavigate();

  useEffect(() => {
    if (!supabase) return;
    supabase.from('classes').select('*').order('level_order').then(({ data }) => setClasses(data || []));
  }, []);

  const generateNumbers = () => {
    const prefix = settings?.admission_prefix || 'SCH';
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    setForm((prev) => ({
      ...prev,
      admission_number: `${prefix}/${year}/${rand}`,
      exam_number: `EXM/${year}/${rand}`,
    }));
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

      if (existing) {
        alert(`Admission number ${form.admission_number} already exists.`);
        setSaving(false);
        return;
      }

      let linkedProfileId = null;

      // Provision Student Portal account if email and portal password are provided
      if (form.email.trim() && form.portal_password.trim()) {
        const fullName = `${form.first_name.trim()} ${form.last_name.trim()}`;
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('create-user-account', {
          body: {
            email: form.email.trim(),
            password: form.portal_password.trim(),
            full_name: fullName,
            role: 'student',
            admission_number: form.admission_number.trim(),
          },
        });

        if (!fnErr && fnData?.user?.id) {
          linkedProfileId = fnData.user.id;
        } else {
          const isolatedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: signUpData, error: signUpErr } = await isolatedClient.auth.signUp({
            email: form.email.trim(),
            password: form.portal_password.trim(),
            options: {
              data: {
                full_name: fullName,
                role: 'student',
                admission_number: form.admission_number.trim(),
                must_change_password: true,
              },
            },
          });
          if (signUpErr) throw signUpErr;
          linkedProfileId = signUpData?.user?.id || null;
          if (linkedProfileId) {
            await supabase.from('profiles').upsert({
              id: linkedProfileId,
              full_name: fullName,
              email: form.email.trim(),
              role: 'student',
              admission_number: form.admission_number.trim(),
              is_active: true,
              must_change_password: true,
            });
          }
        }
      }

      const { data: createdStudent, error: stErr } = await supabase
        .from('students')
        .insert({
          profile_id: linkedProfileId,
          admission_number: form.admission_number.trim(),
          exam_number: form.exam_number.trim() || null,
          first_name: form.first_name.trim(),
          middle_name: form.middle_name.trim() || null,
          last_name: form.last_name.trim(),
          gender: form.gender,
          date_of_birth: form.date_of_birth || null,
          email: form.email.trim() || null,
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

      await logAction('REGISTER_STUDENT', 'students', createdStudent?.id, {
        admission_number: form.admission_number,
      });
      navigate('/student-admin/students');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setBulkReport(null);

    const rows = await parseStudentSpreadsheet(file);
    const { data: existingStudents } = await supabase.from('students').select('admission_number');
    const existingSet = new Set(
      (existingStudents || []).map((s) => String(s.admission_number).toLowerCase())
    );

    const classMap = new Map(classes.map((c) => [c.name.toLowerCase().trim(), c.id]));
    const validRows = [];
    const skipped = [];

    rows.forEach((r, idx) => {
      const check = validateStudentCSVRow(r, existingSet);
      if (!check.valid) {
        skipped.push(`Row ${idx + 2}: ${check.errors.join(', ')}`);
        return;
      }
      const adm = String(r.admission_number).trim();
      existingSet.add(adm.toLowerCase());
      const matchedClassId = classMap.get(String(r.class_name || '').toLowerCase().trim()) || null;

      validRows.push({
        admission_number: adm,
        exam_number: String(r.exam_number || '').trim() || null,
        first_name: String(r.first_name).trim(),
        middle_name: String(r.middle_name || '').trim() || null,
        last_name: String(r.last_name).trim(),
        gender: String(r.gender || 'Male').trim(),
        date_of_birth: r.date_of_birth || null,
        email: String(r.email || '').trim() || null,
        phone: String(r.phone || '').trim() || null,
        address: String(r.address || '').trim(),
        guardian_name: String(r.guardian_name || '').trim(),
        guardian_phone: String(r.guardian_phone || '').trim(),
        current_class_id: matchedClassId,
        status: 'active',
      });
    });

    if (validRows.length > 0) {
      const { data: inserted, error } = await supabase.from('students').insert(validRows).select();
      if (error) {
        alert(error.message);
        return;
      }
      if (activeSession && inserted?.length) {
        const enrolments = inserted
          .filter((st) => st.current_class_id)
          .map((st) => ({
            student_id: st.id,
            session_id: activeSession.id,
            class_id: st.current_class_id,
            status: 'active',
          }));
        if (enrolments.length > 0) {
          await supabase.from('enrolments').upsert(enrolments, { onConflict: 'student_id,session_id' });
        }
        for (const st of inserted) {
          if (st.current_class_id) {
            await autoAssignClassCourses(st.id, st.current_class_id);
          }
        }
      }
      await logAction('BULK_IMPORT_STUDENTS', 'students', `${validRows.length} records`);
    }

    setBulkReport({ imported: validRows.length, skipped });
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
            <span>Auto-Generate IDs</span>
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
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Admission Number *</label>
            <input
              type="text"
              required
              placeholder="e.g. HMS/2026/1001"
              value={form.admission_number}
              onChange={(e) => setForm({ ...form, admission_number: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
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
            <label className="block text-xs font-medium text-slate-600 mb-1">Student Portal Email</label>
            <input
              type="email"
              placeholder="student@school.edu.ng"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Portal Login Password (Optional)</label>
            <input
              type="password"
              minLength={8}
              placeholder="Min 8 chars to enable login"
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
          Upload a .csv, .xlsx, or .xls file using the template columns. Duplicate admission numbers are automatically skipped.
        </p>
        <input type="file" accept=".csv,.xlsx,.xls" onChange={handleBulkUpload} className="text-sm" />
        {bulkReport && (
          <div className="p-3 rounded-lg bg-slate-50 border text-xs space-y-1">
            <p className="font-semibold text-emerald-700">Successfully imported {bulkReport.imported} student(s).</p>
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
