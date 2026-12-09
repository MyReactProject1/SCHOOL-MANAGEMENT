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
