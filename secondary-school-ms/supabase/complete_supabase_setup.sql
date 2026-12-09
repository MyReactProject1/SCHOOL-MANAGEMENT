-- ============================================================================
-- 00001_initial_schema.sql
-- Secondary School Management System (PostgreSQL / Supabase)
-- Project URL: https://xgtvwisixpwfyirxcoop.supabase.co
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.school_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  school_name TEXT NOT NULL DEFAULT 'Secondary School',
  motto TEXT,
  address TEXT,
  email TEXT,
  phone TEXT,
  phone_secondary TEXT,
  website TEXT,
  principal_name TEXT,
  registration_number TEXT,
  school_history TEXT,
  admission_prefix TEXT NOT NULL DEFAULT 'SCH',
  receipt_prefix TEXT NOT NULL DEFAULT 'RCT',
  next_term_resumption DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.school_branding (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  primary_color TEXT DEFAULT '#1e3a8a',
  secondary_color TEXT DEFAULT '#0f172a',
  accent_color TEXT DEFAULT '#d97706',
  logo_url TEXT,
  stamp_url TEXT,
  signature_url TEXT,
  report_card_template JSONB DEFAULT '{"heading":"TERMLY ACADEMIC REPORT SHEET","showAttendance":true,"showRemarks":true,"showStamp":true,"showSignature":true}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('principal', 'teacher', 'student_admin', 'finance_admin', 'student')),
  secondary_roles TEXT[] DEFAULT '{}',
  staff_id TEXT UNIQUE,
  designation TEXT,
  admission_number TEXT UNIQUE,
  is_active BOOLEAN DEFAULT TRUE,
  must_change_password BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Upgrade existing profiles table safely if migrating from an earlier version
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS secondary_roles TEXT[] DEFAULT '{}';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('principal', 'teacher', 'student_admin', 'finance_admin', 'student'));

CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE,
  start_date DATE,
  end_date DATE,
  is_active BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.academic_terms (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  is_active BOOLEAN DEFAULT FALSE,
  next_term_begins DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(session_id, name)
);

CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE,
  level_order INTEGER NOT NULL DEFAULT 1,
  category TEXT DEFAULT 'Junior' CHECK (category IN ('Junior', 'Senior')),
  arm TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE,
  code TEXT UNIQUE,
  category TEXT DEFAULT 'Both' CHECK (category IN ('Junior', 'Senior', 'Both')),
  is_core BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.class_subjects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  is_compulsory BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(class_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  admission_number TEXT NOT NULL UNIQUE,
  exam_number TEXT UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  middle_name TEXT,
  gender TEXT CHECK (gender IN ('Male', 'Female')),
  date_of_birth DATE,
  email TEXT,
  phone TEXT,
  photo_url TEXT,
  admission_date DATE DEFAULT CURRENT_DATE,
  current_class_id UUID REFERENCES public.classes(id),
  guardian_name TEXT,
  guardian_phone TEXT,
  guardian_email TEXT,
  address TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'graduated', 'transferred', 'withdrawn', 'suspended')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.enrolments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'promoted', 'repeated', 'transferred')),
  enrolled_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, session_id)
);

-- Principal assigns courses/subjects to each individual student per session
CREATE TABLE IF NOT EXISTS public.student_courses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, subject_id, session_id)
);

-- Principal assigns a Form Master to administer a class per session
CREATE TABLE IF NOT EXISTS public.form_master_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(class_id, session_id)
);

-- Principal assigns which teacher teaches which subject in which class per session
CREATE TABLE IF NOT EXISTS public.teacher_subject_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(class_id, subject_id, session_id)
);

CREATE TABLE IF NOT EXISTS public.grading_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  version_name TEXT NOT NULL,
  is_active BOOLEAN DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.grading_scales (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  version_id UUID REFERENCES public.grading_versions(id) ON DELETE CASCADE,
  grade TEXT NOT NULL,
  min_score NUMERIC(5,2) NOT NULL CHECK (min_score >= 0 AND min_score <= 100),
  max_score NUMERIC(5,2) NOT NULL CHECK (max_score >= 0 AND max_score <= 100),
  remark TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (max_score >= min_score)
);

CREATE TABLE IF NOT EXISTS public.ca_configurations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  max_score NUMERIC(5,2) NOT NULL CHECK (max_score > 0),
  weight_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.results (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id),
  subject_id UUID REFERENCES public.subjects(id),
  session_id UUID REFERENCES public.academic_sessions(id),
  term_id UUID REFERENCES public.academic_terms(id),
  grading_version_id UUID REFERENCES public.grading_versions(id),
  ca_scores JSONB DEFAULT '{}'::jsonb,
  exam_score NUMERIC(5,2) DEFAULT 0,
  total_score NUMERIC(5,2) DEFAULT 0,
  grade TEXT,
  remark TEXT,
  is_published BOOLEAN DEFAULT FALSE,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, subject_id, session_id, term_id)
);

CREATE TABLE IF NOT EXISTS public.report_remarks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.academic_sessions(id),
  term_id UUID REFERENCES public.academic_terms(id),
  teacher_remark TEXT,
  principal_remark TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, session_id, term_id)
);

CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id),
  session_id UUID REFERENCES public.academic_sessions(id),
  term_id UUID REFERENCES public.academic_terms(id),
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  marked_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.fee_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_levy BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fee_structures (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.academic_sessions(id),
  term_id UUID REFERENCES public.academic_terms(id),
  category_id UUID REFERENCES public.fee_categories(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(class_id, session_id, term_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_number TEXT NOT NULL UNIQUE,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id),
  session_id UUID REFERENCES public.academic_sessions(id),
  term_id UUID REFERENCES public.academic_terms(id),
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid')),
  line_items JSONB DEFAULT '[]'::jsonb,
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(student_id, session_id, term_id)
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  receipt_number TEXT NOT NULL UNIQUE,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  student_id UUID REFERENCES public.students(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  reference TEXT,
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id),
  payment_date TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  receipt_number TEXT NOT NULL UNIQUE,
  issued_at TIMESTAMPTZ DEFAULT NOW(),
  issued_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  target_audience TEXT DEFAULT 'all',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_class ON public.students(current_class_id);
CREATE INDEX IF NOT EXISTS idx_enrolments_student ON public.enrolments(student_id);
CREATE INDEX IF NOT EXISTS idx_student_courses_lookup ON public.student_courses(student_id, session_id);
CREATE INDEX IF NOT EXISTS idx_student_courses_subject ON public.student_courses(subject_id, session_id);
CREATE INDEX IF NOT EXISTS idx_form_master_teacher ON public.form_master_assignments(teacher_id, session_id);
CREATE INDEX IF NOT EXISTS idx_teacher_subject_teacher ON public.teacher_subject_assignments(teacher_id, session_id);
CREATE INDEX IF NOT EXISTS idx_results_lookup ON public.results(student_id, session_id, term_id);
CREATE INDEX IF NOT EXISTS idx_results_class_subject ON public.results(class_id, subject_id, session_id, term_id);
CREATE INDEX IF NOT EXISTS idx_attendance_lookup ON public.attendance(student_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_invoices_student ON public.invoices(student_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- ============================================================================
-- 00002_rls_policies.sql
-- Role-Based Access Control & Form Master vs. Subject Teacher Enforcement
-- ============================================================================

ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrolments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_master_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_subject_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_scales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ca_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_remarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper functions (SECURITY DEFINER to avoid recursive RLS lookups)
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_role(target_role TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
      AND (role = target_role OR target_role = ANY(COALESCE(secondary_roles, '{}')))
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_form_master_of(p_class_id UUID, p_session_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.form_master_assignments fma
    JOIN public.profiles p ON p.id = fma.teacher_id
    WHERE fma.teacher_id = auth.uid()
      AND fma.class_id = p_class_id
      AND fma.session_id = p_session_id
      AND p.is_active = TRUE
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.teaches_class_subject(p_class_id UUID, p_subject_id UUID, p_session_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    JOIN public.profiles p ON p.id = tsa.teacher_id
    WHERE tsa.teacher_id = auth.uid()
      AND tsa.class_id = p_class_id
      AND tsa.subject_id = p_subject_id
      AND tsa.session_id = p_session_id
      AND p.is_active = TRUE
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- School Settings & Branding
DROP POLICY IF EXISTS "Public read school settings" ON public.school_settings;
CREATE POLICY "Public read school settings" ON public.school_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Principal manage school settings" ON public.school_settings;
CREATE POLICY "Principal manage school settings" ON public.school_settings FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Public read school branding" ON public.school_branding;
CREATE POLICY "Public read school branding" ON public.school_branding FOR SELECT USING (true);
DROP POLICY IF EXISTS "Principal manage school branding" ON public.school_branding;
CREATE POLICY "Principal manage school branding" ON public.school_branding FOR ALL USING (public.has_role('principal'));

-- Profiles
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT USING (
  auth.uid() = id OR public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('finance_admin') OR public.has_role('teacher')
);
DROP POLICY IF EXISTS "Principal manage profiles" ON public.profiles;
CREATE POLICY "Principal manage profiles" ON public.profiles FOR ALL USING (public.has_role('principal'));
DROP POLICY IF EXISTS "Bootstrap first principal profile" ON public.profiles;
CREATE POLICY "Bootstrap first principal profile" ON public.profiles FOR INSERT WITH CHECK (
  auth.uid() = id
  AND role = 'principal'
  AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'principal')
);
DROP POLICY IF EXISTS "Users update own password flag" ON public.profiles;
CREATE POLICY "Users update own password flag" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- Academic Sessions, Terms, Classes, Subjects
DROP POLICY IF EXISTS "Authenticated read academic setup" ON public.academic_sessions;
CREATE POLICY "Authenticated read academic setup" ON public.academic_sessions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage sessions" ON public.academic_sessions;
CREATE POLICY "Principal manage sessions" ON public.academic_sessions FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read terms" ON public.academic_terms;
CREATE POLICY "Authenticated read terms" ON public.academic_terms FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage terms" ON public.academic_terms;
CREATE POLICY "Principal manage terms" ON public.academic_terms FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read classes" ON public.classes;
CREATE POLICY "Authenticated read classes" ON public.classes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage classes" ON public.classes;
CREATE POLICY "Principal manage classes" ON public.classes FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read subjects" ON public.subjects;
CREATE POLICY "Authenticated read subjects" ON public.subjects FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage subjects" ON public.subjects;
CREATE POLICY "Principal manage subjects" ON public.subjects FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read class subjects" ON public.class_subjects;
CREATE POLICY "Authenticated read class subjects" ON public.class_subjects FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage class subjects" ON public.class_subjects;
CREATE POLICY "Principal manage class subjects" ON public.class_subjects FOR ALL USING (public.has_role('principal'));

-- Students & Enrolments
DROP POLICY IF EXISTS "Staff read all students" ON public.students;
CREATE POLICY "Staff read all students" ON public.students FOR SELECT USING (
  public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('finance_admin') OR public.has_role('teacher')
  OR profile_id = auth.uid()
);
DROP POLICY IF EXISTS "Admin manage students" ON public.students;
CREATE POLICY "Admin manage students" ON public.students FOR ALL USING (public.has_role('principal') OR public.has_role('student_admin'));

DROP POLICY IF EXISTS "Read enrolments" ON public.enrolments;
CREATE POLICY "Read enrolments" ON public.enrolments FOR SELECT USING (
  public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('finance_admin') OR public.has_role('teacher')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Admin manage enrolments" ON public.enrolments;
CREATE POLICY "Admin manage enrolments" ON public.enrolments FOR ALL USING (public.has_role('principal') OR public.has_role('student_admin'));

-- Student Course Assignments (Principal assigns courses to each student)
DROP POLICY IF EXISTS "Read student courses" ON public.student_courses;
CREATE POLICY "Read student courses" ON public.student_courses FOR SELECT USING (
  public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('teacher')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Principal and admin manage student courses" ON public.student_courses;
CREATE POLICY "Principal and admin manage student courses" ON public.student_courses FOR ALL USING (
  public.has_role('principal') OR public.has_role('student_admin')
);

-- Form Master & Teacher Subject Assignments (Principal assigns classes & subjects to teachers)
DROP POLICY IF EXISTS "Authenticated read form master assignments" ON public.form_master_assignments;
CREATE POLICY "Authenticated read form master assignments" ON public.form_master_assignments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage form master assignments" ON public.form_master_assignments;
CREATE POLICY "Principal manage form master assignments" ON public.form_master_assignments FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read teacher subject assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Authenticated read teacher subject assignments" ON public.teacher_subject_assignments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage teacher subject assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Principal manage teacher subject assignments" ON public.teacher_subject_assignments FOR ALL USING (public.has_role('principal'));

-- Grading & CA Configurations
DROP POLICY IF EXISTS "Authenticated read grading versions" ON public.grading_versions;
CREATE POLICY "Authenticated read grading versions" ON public.grading_versions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage grading versions" ON public.grading_versions;
CREATE POLICY "Principal manage grading versions" ON public.grading_versions FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read grading" ON public.grading_scales;
CREATE POLICY "Authenticated read grading" ON public.grading_scales FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage grading" ON public.grading_scales;
CREATE POLICY "Principal manage grading" ON public.grading_scales FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Authenticated read ca config" ON public.ca_configurations;
CREATE POLICY "Authenticated read ca config" ON public.ca_configurations FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Principal manage ca config" ON public.ca_configurations;
CREATE POLICY "Principal manage ca config" ON public.ca_configurations FOR ALL USING (public.has_role('principal'));

-- RESULTS: Strict Subject-Teacher Write vs. Form Master Read-Only vs. Student View
DROP POLICY IF EXISTS "Read results policy" ON public.results;
CREATE POLICY "Read results policy" ON public.results FOR SELECT USING (
  public.has_role('principal')
  OR public.has_role('student_admin')
  OR public.teaches_class_subject(class_id, subject_id, session_id)
  OR public.is_form_master_of(class_id, session_id)
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);

DROP POLICY IF EXISTS "Principal manage all results" ON public.results;
CREATE POLICY "Principal manage all results" ON public.results FOR ALL USING (public.has_role('principal'));

DROP POLICY IF EXISTS "Subject teacher insert assigned results" ON public.results;
CREATE POLICY "Subject teacher insert assigned results" ON public.results FOR INSERT WITH CHECK (
  public.teaches_class_subject(class_id, subject_id, session_id)
);

DROP POLICY IF EXISTS "Subject teacher update assigned results" ON public.results;
CREATE POLICY "Subject teacher update assigned results" ON public.results FOR UPDATE USING (
  public.teaches_class_subject(class_id, subject_id, session_id)
);

DROP POLICY IF EXISTS "Student admin insert results" ON public.results;
CREATE POLICY "Student admin insert results" ON public.results FOR INSERT WITH CHECK (public.has_role('student_admin'));

DROP POLICY IF EXISTS "Student admin update unpublished results" ON public.results;
CREATE POLICY "Student admin update unpublished results" ON public.results FOR UPDATE USING (
  public.has_role('student_admin') AND is_published = false
);

-- REPORT REMARKS: Form Masters can read & write remarks for students in their assigned form class
DROP POLICY IF EXISTS "Read report remarks" ON public.report_remarks;
CREATE POLICY "Read report remarks" ON public.report_remarks FOR SELECT USING (
  public.has_role('principal')
  OR public.has_role('student_admin')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = report_remarks.student_id
      AND public.is_form_master_of(s.current_class_id, report_remarks.session_id)
  )
);

DROP POLICY IF EXISTS "Admin manage remarks" ON public.report_remarks;
CREATE POLICY "Admin manage remarks" ON public.report_remarks FOR ALL USING (
  public.has_role('principal') OR public.has_role('student_admin')
);

DROP POLICY IF EXISTS "Form master insert remarks for class" ON public.report_remarks;
CREATE POLICY "Form master insert remarks for class" ON public.report_remarks FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = report_remarks.student_id
      AND public.is_form_master_of(s.current_class_id, report_remarks.session_id)
  )
);

DROP POLICY IF EXISTS "Form master update remarks for class" ON public.report_remarks;
CREATE POLICY "Form master update remarks for class" ON public.report_remarks FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = report_remarks.student_id
      AND public.is_form_master_of(s.current_class_id, report_remarks.session_id)
  )
);

-- Attendance
DROP POLICY IF EXISTS "Read attendance" ON public.attendance;
CREATE POLICY "Read attendance" ON public.attendance FOR SELECT USING (
  public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('teacher')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Admin manage attendance" ON public.attendance;
CREATE POLICY "Admin manage attendance" ON public.attendance FOR ALL USING (public.has_role('principal') OR public.has_role('student_admin'));

-- Finance & Fees
DROP POLICY IF EXISTS "Authenticated read fee categories" ON public.fee_categories;
CREATE POLICY "Authenticated read fee categories" ON public.fee_categories FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Finance manage fee categories" ON public.fee_categories;
CREATE POLICY "Finance manage fee categories" ON public.fee_categories FOR ALL USING (public.has_role('principal') OR public.has_role('finance_admin'));

DROP POLICY IF EXISTS "Authenticated read fee structures" ON public.fee_structures;
CREATE POLICY "Authenticated read fee structures" ON public.fee_structures FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Finance manage fee structures" ON public.fee_structures;
CREATE POLICY "Finance manage fee structures" ON public.fee_structures FOR ALL USING (public.has_role('principal') OR public.has_role('finance_admin'));

DROP POLICY IF EXISTS "Read invoices" ON public.invoices;
CREATE POLICY "Read invoices" ON public.invoices FOR SELECT USING (
  public.has_role('principal') OR public.has_role('finance_admin')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Finance manage invoices" ON public.invoices;
CREATE POLICY "Finance manage invoices" ON public.invoices FOR ALL USING (public.has_role('principal') OR public.has_role('finance_admin'));

DROP POLICY IF EXISTS "Read payments" ON public.payments;
CREATE POLICY "Read payments" ON public.payments FOR SELECT USING (
  public.has_role('principal') OR public.has_role('finance_admin')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Finance insert payments" ON public.payments;
CREATE POLICY "Finance insert payments" ON public.payments FOR INSERT WITH CHECK (public.has_role('principal') OR public.has_role('finance_admin'));

DROP POLICY IF EXISTS "Read receipts" ON public.receipts;
CREATE POLICY "Read receipts" ON public.receipts FOR SELECT USING (
  public.has_role('principal') OR public.has_role('finance_admin')
  OR payment_id IN (
    SELECT p.id FROM public.payments p
    JOIN public.students s ON s.id = p.student_id
    WHERE s.profile_id = auth.uid()
  )
);
DROP POLICY IF EXISTS "Finance insert receipts" ON public.receipts;
CREATE POLICY "Finance insert receipts" ON public.receipts FOR INSERT WITH CHECK (public.has_role('principal') OR public.has_role('finance_admin'));

-- Announcements & Audit Logs
DROP POLICY IF EXISTS "Authenticated read announcements" ON public.announcements;
CREATE POLICY "Authenticated read announcements" ON public.announcements FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Staff manage announcements" ON public.announcements;
CREATE POLICY "Staff manage announcements" ON public.announcements FOR ALL USING (
  public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Principal read audit logs" ON public.audit_logs;
CREATE POLICY "Principal read audit logs" ON public.audit_logs FOR SELECT USING (public.has_role('principal'));
DROP POLICY IF EXISTS "Authenticated insert audit logs" ON public.audit_logs;
CREATE POLICY "Authenticated insert audit logs" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (true);

-- ============================================================================
-- 00003_triggers_and_functions.sql
-- Business Logic Triggers, Safeguards & Auth Profile Sync
-- ============================================================================

-- 1. Automatic Invoice & Receipt Update on Payment
CREATE OR REPLACE FUNCTION public.update_invoice_on_payment()
RETURNS TRIGGER AS $$
DECLARE
  v_total_paid NUMERIC(12,2);
  v_total_amount NUMERIC(12,2);
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.payments
  WHERE invoice_id = NEW.invoice_id;

  SELECT total_amount INTO v_total_amount
  FROM public.invoices
  WHERE id = NEW.invoice_id;

  IF v_total_paid > v_total_amount THEN
    RAISE EXCEPTION 'Payment exceeds remaining invoice balance';
  END IF;

  UPDATE public.invoices
  SET
    amount_paid = v_total_paid,
    status = CASE
      WHEN v_total_paid >= v_total_amount THEN 'paid'
      WHEN v_total_paid > 0 THEN 'partial'
      ELSE 'unpaid'
    END
  WHERE id = NEW.invoice_id;

  INSERT INTO public.receipts (payment_id, receipt_number, issued_by)
  VALUES (NEW.id, NEW.receipt_number, NEW.recorded_by)
  ON CONFLICT (payment_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_update_invoice_on_payment ON public.payments;
CREATE TRIGGER trg_update_invoice_on_payment
AFTER INSERT ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.update_invoice_on_payment();

-- 2. Immutable Payment Audit Trail
CREATE OR REPLACE FUNCTION public.prevent_payment_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Historical payment transactions cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_payment_mutation ON public.payments;
CREATE TRIGGER trg_prevent_payment_mutation
BEFORE UPDATE OR DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.prevent_payment_mutation();

-- 3. Single Active Session & Single Active Term Enforcement
CREATE OR REPLACE FUNCTION public.ensure_single_active_session()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_active = TRUE THEN
    UPDATE public.academic_sessions SET is_active = FALSE WHERE id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_single_active_session ON public.academic_sessions;
CREATE TRIGGER trg_single_active_session
BEFORE INSERT OR UPDATE ON public.academic_sessions
FOR EACH ROW
EXECUTE FUNCTION public.ensure_single_active_session();

CREATE OR REPLACE FUNCTION public.ensure_single_active_term()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_active = TRUE THEN
    UPDATE public.academic_terms SET is_active = FALSE WHERE id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_single_active_term ON public.academic_terms;
CREATE TRIGGER trg_single_active_term
BEFORE INSERT OR UPDATE ON public.academic_terms
FOR EACH ROW
EXECUTE FUNCTION public.ensure_single_active_term();

-- 4. Prevent Principal Self-Suspension or Self-Demotion
CREATE OR REPLACE FUNCTION public.prevent_principal_self_lockout()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.id = auth.uid() AND OLD.role = 'principal' THEN
    RAISE EXCEPTION 'Principal cannot delete their own active account.';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.id = auth.uid() AND OLD.role = 'principal' THEN
    IF NEW.is_active = FALSE THEN
      RAISE EXCEPTION 'Principal cannot suspend their own active account.';
    END IF;
    IF NEW.role <> 'principal' THEN
      RAISE EXCEPTION 'Principal cannot demote their own role.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_principal_self_lockout ON public.profiles;
CREATE TRIGGER trg_prevent_principal_self_lockout
BEFORE UPDATE OR DELETE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_principal_self_lockout();

-- 5. Automatically Sync New Supabase Auth Users into public.profiles
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
  v_full_name TEXT;
  v_staff_id TEXT;
  v_admission_no TEXT;
  v_must_change BOOLEAN;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'teacher');
  IF v_role NOT IN ('principal', 'teacher', 'student_admin', 'finance_admin', 'student') THEN
    v_role := 'teacher';
  END IF;

  -- If no principal exists yet in profiles, allow first account to be principal if requested
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'principal') AND (NEW.raw_user_meta_data->>'role') = 'principal' THEN
    v_role := 'principal';
  END IF;

  v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
  v_staff_id := NULLIF(NEW.raw_user_meta_data->>'staff_id', '');
  v_admission_no := NULLIF(NEW.raw_user_meta_data->>'admission_number', '');
  v_must_change := COALESCE((NEW.raw_user_meta_data->>'must_change_password')::boolean, FALSE);

  INSERT INTO public.profiles (
    id, full_name, email, role, staff_id, admission_number, is_active, must_change_password
  )
  VALUES (
    NEW.id, v_full_name, NEW.email, v_role, v_staff_id, v_admission_no, TRUE, v_must_change
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email;

  -- Link student record if admission_number matches
  IF v_admission_no IS NOT NULL THEN
    UPDATE public.students
    SET profile_id = NEW.id
    WHERE admission_number = v_admission_no AND profile_id IS NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 00004_seed_defaults.sql
-- Default School Settings, Grading Scale, CA Weights, Classes, Subjects & Session
-- ============================================================================

INSERT INTO public.school_settings (
  school_name, motto, address, email, phone, principal_name, registration_number, admission_prefix, receipt_prefix
)
SELECT
  'Heritage Model Secondary School',
  'Excellence, Integrity & Service',
  '12 Academic Avenue, Lekki Phase 1, Lagos, Nigeria',
  'info@heritageschool.edu.ng',
  '+234 800 000 0000',
  'Dr. Adebayo Ogunleye',
  'LAG/SEC/2026/001',
  'HMS',
  'RCT'
WHERE NOT EXISTS (SELECT 1 FROM public.school_settings);

INSERT INTO public.school_branding (primary_color, secondary_color, accent_color)
SELECT '#1e3a8a', '#0f172a', '#d97706'
WHERE NOT EXISTS (SELECT 1 FROM public.school_branding);

WITH v AS (
  INSERT INTO public.grading_versions (version_name, is_active)
  SELECT 'Default Nigerian Grading Scale (2026)', true
  WHERE NOT EXISTS (SELECT 1 FROM public.grading_versions WHERE is_active = true)
  RETURNING id
)
INSERT INTO public.grading_scales (version_id, grade, min_score, max_score, remark)
SELECT id, 'A', 70, 100, 'Excellent' FROM v
UNION ALL SELECT id, 'B', 60, 69.99, 'Very Good' FROM v
UNION ALL SELECT id, 'C', 50, 59.99, 'Good' FROM v
UNION ALL SELECT id, 'D', 45, 49.99, 'Fair' FROM v
UNION ALL SELECT id, 'E', 40, 44.99, 'Pass' FROM v
UNION ALL SELECT id, 'F', 0, 39.99, 'Fail' FROM v;

INSERT INTO public.ca_configurations (name, max_score, weight_order)
SELECT name, max_score, weight_order FROM (
  VALUES
    ('1st CA', 10::numeric, 1),
    ('2nd CA', 10::numeric, 2),
    ('Examination', 80::numeric, 3)
) AS defaults(name, max_score, weight_order)
WHERE NOT EXISTS (SELECT 1 FROM public.ca_configurations);

INSERT INTO public.classes (name, level_order, category) VALUES
('JSS 1', 1, 'Junior'),
('JSS 2', 2, 'Junior'),
('JSS 3', 3, 'Junior'),
('SSS 1', 4, 'Senior'),
('SSS 2', 5, 'Senior'),
('SSS 3', 6, 'Senior')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.subjects (name, code, category, is_core) VALUES
('English Studies', 'ENG-JSS', 'Junior', true),
('Mathematics', 'MTH-JSS', 'Junior', true),
('Basic Science', 'BSC', 'Junior', true),
('Basic Technology', 'BTC', 'Junior', true),
('Social and Citizenship Studies', 'SCS', 'Junior', true),
('Business Studies', 'BUS', 'Junior', false),
('Cultural and Creative Arts', 'CCA', 'Junior', false),
('Physical and Health Education', 'PHE', 'Junior', false),
('Nigerian Languages', 'NGL', 'Junior', false),
('English Language', 'ENG-SSS', 'Senior', true),
('General Mathematics', 'MTH-SSS', 'Senior', true),
('Biology', 'BIO', 'Senior', false),
('Chemistry', 'CHM', 'Senior', false),
('Physics', 'PHY', 'Senior', false),
('Economics', 'ECO', 'Senior', false),
('Government', 'GOV', 'Senior', false),
('Geography', 'GEO', 'Senior', false),
('Literature in English', 'LIT', 'Senior', false),
('Financial Accounting', 'ACC', 'Senior', false),
('Commerce', 'COM', 'Senior', false),
('Further Mathematics', 'FMTH', 'Senior', false),
('Agricultural Science', 'AGR', 'Both', false),
('Computer Studies', 'CMP', 'Both', false),
('Christian Religious Studies', 'CRS', 'Both', false),
('Islamic Studies', 'IRS', 'Both', false),
('French', 'FRN', 'Both', false)
ON CONFLICT (name) DO NOTHING;

-- Seed default active 2026/2027 Session and First Term if none exist
DO $$
DECLARE
  v_session_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.academic_sessions) THEN
    INSERT INTO public.academic_sessions (name, is_active)
    VALUES ('2026/2027', TRUE)
    RETURNING id INTO v_session_id;

    INSERT INTO public.academic_terms (session_id, name, is_active)
    VALUES (v_session_id, 'First Term', TRUE);
  END IF;
END $$;


-- ============================================================================
-- 00005_staff_salaries_and_suspension.sql
-- Staff Suspension Metadata & Salary Disbursement / Staff Acceptance Workflow
-- ============================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

CREATE TABLE IF NOT EXISTS public.staff_salaries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number TEXT NOT NULL UNIQUE,
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  session_id UUID REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  term_id UUID REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  pay_month TEXT NOT NULL,
  basic_salary NUMERIC(12,2) NOT NULL CHECK (basic_salary >= 0),
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (allowances >= 0),
  deductions NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  net_amount NUMERIC(12,2) NOT NULL CHECK (net_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  payment_reference TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending_acceptance' CHECK (status IN ('pending_acceptance', 'accepted', 'disputed')),
  notification_status TEXT NOT NULL DEFAULT 'queued_for_resend',
  initiated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  initiated_at TIMESTAMPTZ DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_salaries_staff ON public.staff_salaries(staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_salaries_status ON public.staff_salaries(status);

ALTER TABLE public.staff_salaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff and finance read salaries" ON public.staff_salaries;
CREATE POLICY "Staff and finance read salaries" ON public.staff_salaries FOR SELECT USING (
  staff_id = auth.uid()
  OR public.has_role('principal')
  OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Finance and principal initiate salaries" ON public.staff_salaries;
CREATE POLICY "Finance and principal initiate salaries" ON public.staff_salaries FOR INSERT WITH CHECK (
  public.has_role('principal') OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Finance and principal update salaries" ON public.staff_salaries;
CREATE POLICY "Finance and principal update salaries" ON public.staff_salaries FOR UPDATE USING (
  public.has_role('principal') OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Staff accept own salary payment" ON public.staff_salaries;
CREATE POLICY "Staff accept own salary payment" ON public.staff_salaries FOR UPDATE USING (
  staff_id = auth.uid()
) WITH CHECK (
  staff_id = auth.uid()
);


-- ============================================================================
-- 00006_score_locking_and_approvals.sql
-- Score Locking After Submission & Principal Approval Workflow for Score Edits
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Add locking and principal-unlock columns to public.results
ALTER TABLE public.results ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.results ADD COLUMN IF NOT EXISTS edit_unlocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.results ADD COLUMN IF NOT EXISTS unlocked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.results ADD COLUMN IF NOT EXISTS unlocked_at TIMESTAMPTZ;

-- Ensure all pre-existing recorded scores are locked unless explicitly unlocked
UPDATE public.results
SET is_locked = TRUE, edit_unlocked = COALESCE(edit_unlocked, FALSE)
WHERE is_locked IS NULL;

-- 2. Create score_edit_requests table for teacher requests & principal approvals
CREATE TABLE IF NOT EXISTS public.score_edit_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  result_id UUID NOT NULL REFERENCES public.results(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  term_id UUID NOT NULL REFERENCES public.academic_terms(id) ON DELETE CASCADE,
  current_ca_scores JSONB DEFAULT '{}'::jsonb,
  current_exam_score NUMERIC(5,2) DEFAULT 0,
  current_total_score NUMERIC(5,2) DEFAULT 0,
  proposed_ca_scores JSONB,
  proposed_exam_score NUMERIC(5,2),
  proposed_total_score NUMERIC(5,2),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
  review_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_score_edit_requests_status ON public.score_edit_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_score_edit_requests_teacher ON public.score_edit_requests(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_score_edit_requests_result ON public.score_edit_requests(result_id);

ALTER TABLE public.score_edit_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read score edit requests" ON public.score_edit_requests;
CREATE POLICY "Read score edit requests" ON public.score_edit_requests FOR SELECT USING (
  teacher_id = auth.uid()
  OR public.has_role('principal')
  OR public.has_role('student_admin')
);

DROP POLICY IF EXISTS "Teacher create own score edit request" ON public.score_edit_requests;
CREATE POLICY "Teacher create own score edit request" ON public.score_edit_requests FOR INSERT WITH CHECK (
  teacher_id = auth.uid()
  AND public.teaches_class_subject(class_id, subject_id, session_id)
);

DROP POLICY IF EXISTS "Principal review score edit requests" ON public.score_edit_requests;
CREATE POLICY "Principal review score edit requests" ON public.score_edit_requests FOR UPDATE USING (
  public.has_role('principal')
);

DROP POLICY IF EXISTS "Teacher mark approved request completed" ON public.score_edit_requests;
CREATE POLICY "Teacher mark approved request completed" ON public.score_edit_requests FOR UPDATE USING (
  teacher_id = auth.uid() AND status = 'approved'
) WITH CHECK (
  teacher_id = auth.uid() AND status = 'completed'
);

-- 3. Tighten RLS on public.results so teachers can only update unlocked/approved rows
DROP POLICY IF EXISTS "Subject teacher update assigned results" ON public.results;
CREATE POLICY "Subject teacher update assigned results" ON public.results FOR UPDATE USING (
  public.teaches_class_subject(class_id, subject_id, session_id)
  AND (is_locked = FALSE OR edit_unlocked = TRUE)
) WITH CHECK (
  public.teaches_class_subject(class_id, subject_id, session_id)
);

-- 4. Database Trigger: Enforce score lock & auto-relock after Principal-approved edit
CREATE OR REPLACE FUNCTION public.enforce_result_score_lock()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.is_locked := TRUE;
    NEW.edit_unlocked := FALSE;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Principal can always manage or unlock results
    IF public.has_role('principal') THEN
      RETURN NEW;
    END IF;

    -- Student admin can update unpublished results
    IF public.has_role('student_admin') AND OLD.is_published = FALSE THEN
      RETURN NEW;
    END IF;

    -- Course teacher must have principal unlock approval before editing an existing locked score
    IF OLD.is_locked = TRUE AND COALESCE(OLD.edit_unlocked, FALSE) = FALSE THEN
      RAISE EXCEPTION 'This score has already been submitted and is locked. Request Principal approval before editing.';
    END IF;

    -- Re-lock immediately after the approved edit is submitted
    IF COALESCE(OLD.edit_unlocked, FALSE) = TRUE THEN
      NEW.is_locked := TRUE;
      NEW.edit_unlocked := FALSE;
      NEW.unlocked_by := NULL;
      NEW.unlocked_at := NULL;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_result_score_lock ON public.results;
CREATE TRIGGER trg_enforce_result_score_lock
BEFORE INSERT OR UPDATE ON public.results
FOR EACH ROW
EXECUTE FUNCTION public.enforce_result_score_lock();
