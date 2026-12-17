-- 00009: Harden account provisioning, role assignment, and profile access.
-- Apply after migrations 00001-00008. Take a database backup first.

BEGIN;

-- Secondary roles are authorization grants. Keep only the three ordinary staff
-- roles supported by the application; privileged roles must never be secondary.
UPDATE public.profiles p
SET secondary_roles = CASE WHEN p.role IN ('student', 'super_admin') THEN ARRAY[]::text[] ELSE COALESCE(
  (
    SELECT array_agg(DISTINCT r ORDER BY r)
    FROM unnest(COALESCE(p.secondary_roles, ARRAY[]::text[])) AS roles(r)
    WHERE r IN ('teacher', 'student_admin', 'finance_admin')
  ),
  ARRAY[]::text[]
) END;

ALTER TABLE public.profiles
  ALTER COLUMN secondary_roles SET DEFAULT ARRAY[]::text[],
  ALTER COLUMN secondary_roles SET NOT NULL;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_secondary_roles_allowed_check;
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_student_no_secondary_roles_check;
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_super_admin_no_secondary_roles_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_secondary_roles_allowed_check
  CHECK (secondary_roles <@ ARRAY['teacher', 'student_admin', 'finance_admin']::text[]),
  ADD CONSTRAINT profiles_student_no_secondary_roles_check
  CHECK (role <> 'student' OR cardinality(secondary_roles) = 0),
  ADD CONSTRAINT profiles_super_admin_no_secondary_roles_check
  CHECK (role <> 'super_admin' OR cardinality(secondary_roles) = 0);


CREATE OR REPLACE FUNCTION public.has_role(target_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = TRUE
      AND COALESCE(employment_status, 'active') = 'active'
      AND (role = target_role OR target_role = ANY(COALESCE(secondary_roles, ARRAY[]::text[])))
  );
$$;

-- Public metadata is untrusted. Only the first account is bootstrapped as the
-- Super Admin; every later auth.users insert starts with the least-privileged
-- student role and no secondary roles. The trusted Edge Function assigns the
-- actual role after checking the caller's authenticated role.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_role TEXT;
  v_is_first_account BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('school_first_super_admin_bootstrap'));
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles) INTO v_is_first_account;

  IF v_is_first_account THEN
    v_role := 'super_admin';
  ELSE
    v_role := 'student';
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'New user'
  );

  PERFORM set_config('app.governance_action', 'on', true);
  INSERT INTO public.profiles (
    id, full_name, email, role, is_active, employment_status,
    must_change_password, secondary_roles
  ) VALUES (
    NEW.id,
    v_full_name,
    NEW.email,
    v_role,
    TRUE,
    'active',
    NOT v_is_first_account,
    ARRAY[]::text[]
  )
  ON CONFLICT (id) DO NOTHING;

  -- Do not link a new auth user to an existing student record using public
  -- user metadata. Student linking is performed only by the authenticated,
  -- authorized account-provisioning workflow.
  RETURN NEW;
END;
$$;

-- Keep role and employment authority immutable to browser clients. The trusted
-- service-role Edge Function provisions accounts; Super Admin RPCs govern status.
CREATE OR REPLACE FUNCTION public.guard_profile_governance_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service-role requests originate only from trusted server-side code. Never
  -- expose the service-role key to the browser.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.governance_action', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.role IS DISTINCT FROM OLD.role OR
    NEW.secondary_roles IS DISTINCT FROM OLD.secondary_roles OR
    NEW.employment_status IS DISTINCT FROM OLD.employment_status OR
    NEW.is_active IS DISTINCT FROM OLD.is_active OR
    NEW.employment_status_reason IS DISTINCT FROM OLD.employment_status_reason OR
    NEW.status_changed_by IS DISTINCT FROM OLD.status_changed_by OR
    NEW.status_changed_at IS DISTINCT FROM OLD.status_changed_at OR
    NEW.staff_id IS DISTINCT FROM OLD.staff_id OR
    NEW.admission_number IS DISTINCT FROM OLD.admission_number
  ) THEN
    RAISE EXCEPTION 'Only trusted account provisioning or Super Admin governance can change protected profile fields.';
  END IF;

  IF TG_OP = 'INSERT' AND NEW.role IN ('super_admin', 'principal') THEN
    RAISE EXCEPTION 'Super Admin and Principal roles can only be assigned through the protected bootstrap or appointment process.';
  END IF;

  RETURN NEW;
END;
$$;

-- Remove broad profile visibility for ordinary teachers and student admins.
-- Operational staff directories remain available to the Principal, Finance
-- Admin, and Super Admin; every user can still read their own profile.
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Profile visibility" ON public.profiles;
CREATE POLICY "Profile visibility" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = id
    OR public.has_role('principal')
    OR public.has_role('finance_admin')
    OR public.has_role('super_admin')
  );

-- Do not let a browser client clear the forced-password-change flag directly.
-- The flag is cleared only by a database trigger after Supabase Auth actually
-- changes auth.users.encrypted_password.
DROP POLICY IF EXISTS "Users update own password flag" ON public.profiles;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_first_login_password_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
    UPDATE public.profiles
    SET must_change_password = FALSE,
        updated_at = now()
    WHERE id = NEW.id
      AND must_change_password = TRUE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_password_changed ON auth.users;
CREATE TRIGGER on_auth_user_password_changed
AFTER UPDATE OF encrypted_password ON auth.users
FOR EACH ROW
WHEN (OLD.encrypted_password IS DISTINCT FROM NEW.encrypted_password)
EXECUTE FUNCTION public.clear_first_login_password_flag();

-- Restrict teacher access to student records and academic rosters to classes
-- actually assigned to that teacher in the relevant active/current session.
DROP POLICY IF EXISTS "Staff read all students" ON public.students;
CREATE POLICY "Staff read assigned students" ON public.students
  FOR SELECT TO authenticated
  USING (
    public.has_role('principal')
    OR public.has_role('student_admin')
    OR public.has_role('finance_admin')
    OR profile_id = auth.uid()
    OR (
      public.has_role('teacher')
      AND (
        EXISTS (
          SELECT 1
          FROM public.form_master_assignments fma
          JOIN public.academic_sessions sess ON sess.id = fma.session_id
          WHERE fma.teacher_id = auth.uid()
            AND fma.class_id = students.current_class_id
            AND sess.is_active = TRUE
        )
        OR EXISTS (
          SELECT 1
          FROM public.teacher_subject_assignments tsa
          JOIN public.academic_sessions sess ON sess.id = tsa.session_id
          WHERE tsa.teacher_id = auth.uid()
            AND tsa.class_id = students.current_class_id
            AND sess.is_active = TRUE
        )
      )
    )
  );

DROP POLICY IF EXISTS "Read enrolments" ON public.enrolments;
CREATE POLICY "Read assigned enrolments" ON public.enrolments
  FOR SELECT TO authenticated
  USING (
    public.has_role('principal')
    OR public.has_role('student_admin')
    OR public.has_role('finance_admin')
    OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.form_master_assignments fma
      WHERE fma.teacher_id = auth.uid()
        AND fma.class_id = enrolments.class_id
        AND fma.session_id = enrolments.session_id
    )
    OR EXISTS (
      SELECT 1 FROM public.teacher_subject_assignments tsa
      WHERE tsa.teacher_id = auth.uid()
        AND tsa.class_id = enrolments.class_id
        AND tsa.session_id = enrolments.session_id
    )
  );

DROP POLICY IF EXISTS "Read student courses" ON public.student_courses;
CREATE POLICY "Read assigned student courses" ON public.student_courses
  FOR SELECT TO authenticated
  USING (
    public.has_role('principal')
    OR public.has_role('student_admin')
    OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.students s
      JOIN public.form_master_assignments fma
        ON fma.class_id = s.current_class_id
       AND fma.session_id = student_courses.session_id
      WHERE s.id = student_courses.student_id
        AND fma.teacher_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.students s
      JOIN public.teacher_subject_assignments tsa
        ON tsa.class_id = s.current_class_id
       AND tsa.session_id = student_courses.session_id
       AND tsa.subject_id = student_courses.subject_id
      WHERE s.id = student_courses.student_id
        AND tsa.teacher_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated read form master assignments" ON public.form_master_assignments;
CREATE POLICY "Read own or managed form master assignments" ON public.form_master_assignments
  FOR SELECT TO authenticated
  USING (teacher_id = auth.uid() OR public.has_role('principal') OR public.has_role('super_admin'));

DROP POLICY IF EXISTS "Authenticated read teacher subject assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Read own or managed subject assignments" ON public.teacher_subject_assignments
  FOR SELECT TO authenticated
  USING (teacher_id = auth.uid() OR public.has_role('principal') OR public.has_role('super_admin'));

DROP POLICY IF EXISTS "Read attendance" ON public.attendance;
CREATE POLICY "Read assigned attendance" ON public.attendance
  FOR SELECT TO authenticated
  USING (
    public.has_role('principal')
    OR public.has_role('student_admin')
    OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.form_master_assignments fma
      WHERE fma.teacher_id = auth.uid()
        AND fma.class_id = attendance.class_id
        AND fma.session_id = attendance.session_id
    )
    OR EXISTS (
      SELECT 1 FROM public.teacher_subject_assignments tsa
      WHERE tsa.teacher_id = auth.uid()
        AND tsa.class_id = attendance.class_id
        AND tsa.session_id = attendance.session_id
    )
  );

-- Public pages need the school's colours and logo, not report-card signatures
-- or stamps. Expose a deliberately limited public view instead of the full table.
CREATE OR REPLACE VIEW public.public_school_branding AS
  SELECT id, primary_color, secondary_color, accent_color, logo_url, updated_at
  FROM public.school_branding;
REVOKE SELECT ON TABLE public.school_branding FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.school_branding TO authenticated;
GRANT SELECT ON public.public_school_branding TO anon, authenticated;

-- Client-created audit entries must be attributed to the authenticated actor.
DROP POLICY IF EXISTS "Authenticated insert audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated insert own audit logs" ON public.audit_logs;
CREATE POLICY "Authenticated insert own audit logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Principal read audit logs" ON public.audit_logs;
CREATE POLICY "Principal and Super Admin read audit logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.has_role('principal') OR public.has_role('super_admin'));

-- A staff member may acknowledge or dispute their own pending payslip, but may
-- not change its amount, payee, reference, or payroll metadata.
CREATE OR REPLACE FUNCTION public.guard_staff_salary_acceptance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role'
     OR public.has_role('principal')
     OR public.has_role('finance_admin') THEN
    RETURN NEW;
  END IF;

  IF OLD.staff_id <> auth.uid() THEN
    RAISE EXCEPTION 'You may only update your own salary acknowledgement.';
  END IF;

  IF OLD.status <> 'pending_acceptance' OR NEW.status NOT IN ('accepted', 'disputed') THEN
    RAISE EXCEPTION 'Only a pending salary payment can be accepted or disputed.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.reference_number IS DISTINCT FROM OLD.reference_number
     OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.term_id IS DISTINCT FROM OLD.term_id
     OR NEW.pay_month IS DISTINCT FROM OLD.pay_month
     OR NEW.basic_salary IS DISTINCT FROM OLD.basic_salary
     OR NEW.allowances IS DISTINCT FROM OLD.allowances
     OR NEW.deductions IS DISTINCT FROM OLD.deductions
     OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
     OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
     OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.notification_status IS DISTINCT FROM OLD.notification_status
     OR NEW.initiated_by IS DISTINCT FROM OLD.initiated_by
     OR NEW.initiated_at IS DISTINCT FROM OLD.initiated_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Salary details are read-only for staff. Only acknowledgement status can be changed.';
  END IF;

  NEW.accepted_at := CASE WHEN NEW.status = 'accepted' THEN now() ELSE NULL END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_staff_salary_acceptance ON public.staff_salaries;
CREATE TRIGGER trg_guard_staff_salary_acceptance
BEFORE UPDATE ON public.staff_salaries
FOR EACH ROW
EXECUTE FUNCTION public.guard_staff_salary_acceptance();

-- A teacher may only mark an approved score-edit request as completed. The
-- teacher cannot rewrite the request, its proposed scores, or Principal review.
CREATE OR REPLACE FUNCTION public.guard_score_edit_request_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' OR public.has_role('principal') THEN
    RETURN NEW;
  END IF;

  IF OLD.teacher_id <> auth.uid()
     OR OLD.status <> 'approved'
     OR NEW.status <> 'completed' THEN
    RAISE EXCEPTION 'Teachers may only complete their own Principal-approved score-edit request.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.result_id IS DISTINCT FROM OLD.result_id
     OR NEW.teacher_id IS DISTINCT FROM OLD.teacher_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.class_id IS DISTINCT FROM OLD.class_id
     OR NEW.subject_id IS DISTINCT FROM OLD.subject_id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.term_id IS DISTINCT FROM OLD.term_id
     OR NEW.current_ca_scores IS DISTINCT FROM OLD.current_ca_scores
     OR NEW.current_exam_score IS DISTINCT FROM OLD.current_exam_score
     OR NEW.current_total_score IS DISTINCT FROM OLD.current_total_score
     OR NEW.proposed_ca_scores IS DISTINCT FROM OLD.proposed_ca_scores
     OR NEW.proposed_exam_score IS DISTINCT FROM OLD.proposed_exam_score
     OR NEW.proposed_total_score IS DISTINCT FROM OLD.proposed_total_score
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.review_note IS DISTINCT FROM OLD.review_note
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'The approved score-edit request details cannot be changed by the teacher.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_score_edit_request_completion ON public.score_edit_requests;
CREATE TRIGGER trg_guard_score_edit_request_completion
BEFORE UPDATE ON public.score_edit_requests
FOR EACH ROW
EXECUTE FUNCTION public.guard_score_edit_request_completion();

COMMIT;
