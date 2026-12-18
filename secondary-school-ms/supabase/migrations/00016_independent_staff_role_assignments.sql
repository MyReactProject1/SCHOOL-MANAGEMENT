-- 00016: Independent role assignments.
-- A staff member keeps their base identity (staff/teacher) while receiving
-- additional dashboards such as principal, finance_admin or student_admin.
BEGIN;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_secondary_roles_allowed_check;

-- Convert any legacy Principal primary roles back to their employee identity,
-- while preserving Principal authority as an additional assignment.
UPDATE public.profiles p
SET role = CASE
      WHEN p.role = 'teacher' OR p.staff_category = 'teacher'
        OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments tsa WHERE tsa.teacher_id = p.id)
        OR EXISTS (SELECT 1 FROM public.form_master_assignments fma WHERE fma.teacher_id = p.id)
      THEN 'teacher' ELSE 'staff' END,
    secondary_roles = ARRAY(
      SELECT DISTINCT role_name
      FROM unnest(COALESCE(p.secondary_roles, ARRAY[]::text[]) ||
        CASE WHEN p.role IN ('principal','student_admin','finance_admin') THEN ARRAY[p.role]::text[] ELSE ARRAY[]::text[] END) AS roles(role_name)
      WHERE role_name IN ('principal','student_admin','finance_admin','teacher')
      ORDER BY role_name
    ),
    updated_at = now()
WHERE p.role IN ('principal','student_admin','finance_admin');

ALTER TABLE public.profiles ADD CONSTRAINT profiles_secondary_roles_allowed_check
  CHECK (secondary_roles <@ ARRAY['principal','teacher','student_admin','finance_admin']::text[]);

-- Appointment is a grant, not a replacement of the staff member's base role.
CREATE OR REPLACE FUNCTION public.super_admin_appoint_principal(
  p_staff_id UUID, p_notes TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_target public.profiles%ROWTYPE;
  v_old_id UUID;
BEGIN
  IF NOT public.has_role('super_admin') THEN RAISE EXCEPTION 'Super Admin permission required.'; END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff account not found.'; END IF;
  IF v_target.role IN ('student','super_admin') THEN RAISE EXCEPTION 'Select an eligible staff account.'; END IF;
  IF v_target.employment_status <> 'active' OR NOT v_target.is_active THEN RAISE EXCEPTION 'Only active staff can be appointed Principal.'; END IF;
  IF 'principal' = ANY(COALESCE(v_target.secondary_roles, ARRAY[]::text[])) THEN RAISE EXCEPTION 'This staff member is already assigned Principal access.'; END IF;

  SELECT principal_id INTO v_old_id FROM public.principal_appointments WHERE ended_at IS NULL FOR UPDATE;
  IF v_old_id IS NULL THEN
    SELECT id INTO v_old_id FROM public.profiles WHERE id<>p_staff_id AND 'principal'=ANY(COALESCE(secondary_roles,ARRAY[]::text[])) LIMIT 1 FOR UPDATE;
  END IF;
  PERFORM set_config('app.governance_action','on',true);
  IF v_old_id IS NOT NULL THEN
    UPDATE public.principal_appointments SET ended_at=now(), ended_by=v_actor,
      end_reason='Replaced by a new appointment' WHERE principal_id=v_old_id AND ended_at IS NULL;
    UPDATE public.profiles SET secondary_roles = array_remove(COALESCE(secondary_roles, ARRAY[]::text[]), 'principal'), updated_at=now()
      WHERE id=v_old_id;
  END IF;

  UPDATE public.profiles
  SET secondary_roles = ARRAY(SELECT DISTINCT r FROM unnest(COALESCE(secondary_roles, ARRAY[]::text[]) || ARRAY['principal']) r ORDER BY r),
      updated_at=now()
  WHERE id=p_staff_id;
  INSERT INTO public.principal_appointments(principal_id,appointed_by,notes)
  VALUES(p_staff_id,v_actor,p_notes);
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(v_actor,'principal_appointed','profiles',p_staff_id::text,
    jsonb_build_object('previous_principal_id',v_old_id,'notes',p_notes,'base_role_preserved',v_target.role));
END;
$$;

CREATE OR REPLACE FUNCTION public.super_admin_remove_principal(
  p_staff_id UUID, p_reason TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor UUID := auth.uid();
BEGIN
  IF NOT public.has_role('super_admin') THEN RAISE EXCEPTION 'Super Admin permission required.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_staff_id AND 'principal'=ANY(COALESCE(secondary_roles,ARRAY[]::text[]))) THEN
    RAISE EXCEPTION 'This account does not currently have Principal access.';
  END IF;
  PERFORM set_config('app.governance_action','on',true);
  UPDATE public.profiles SET secondary_roles=array_remove(COALESCE(secondary_roles,ARRAY[]::text[]),'principal'), updated_at=now()
    WHERE id=p_staff_id;
  UPDATE public.principal_appointments SET ended_at=now(), ended_by=v_actor,
    end_reason=COALESCE(NULLIF(trim(p_reason),''),'Principal assignment removed')
    WHERE principal_id=p_staff_id AND ended_at IS NULL;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(v_actor,'principal_role_removed','profiles',p_staff_id::text,jsonb_build_object('reason',p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_appoint_principal(UUID,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.super_admin_remove_principal(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.super_admin_appoint_principal(UUID,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_remove_principal(UUID,TEXT) TO authenticated;

-- Job-category assignment updates an additional dashboard grant; it never
-- overwrites the employee's base role or clears other assigned dashboards.
CREATE OR REPLACE FUNCTION public.principal_assign_staff_category(p_staff_id UUID, p_category TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_target public.profiles%ROWTYPE; v_roles TEXT[];
BEGIN
  IF NOT public.has_role('principal') THEN RAISE EXCEPTION 'Principal permission required.'; END IF;
  IF p_category NOT IN ('teacher','cleaner','driver','librarian','laboratory_attendant','security','accountant','bursar','administrative_officer','student_admin','finance_admin') THEN
    RAISE EXCEPTION 'Select a valid staff category.';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id=p_staff_id FOR UPDATE;
  IF NOT FOUND OR v_target.role IN ('student','super_admin') THEN RAISE EXCEPTION 'Select an eligible employee.'; END IF;
  IF v_target.employment_status <> 'active' OR NOT v_target.is_active THEN RAISE EXCEPTION 'Only active employees can be assigned a job category.'; END IF;
  v_roles := array_remove(array_remove(array_remove(COALESCE(v_target.secondary_roles,ARRAY[]::text[]),'teacher'),'student_admin'),'finance_admin');
  IF p_category IN ('teacher','student_admin','finance_admin') THEN v_roles := array_append(v_roles,p_category); END IF;
  PERFORM set_config('app.governance_action','on',true);
  UPDATE public.profiles SET staff_category=p_category, secondary_roles=ARRAY(SELECT DISTINCT x FROM unnest(v_roles) x ORDER BY x), updated_at=now() WHERE id=p_staff_id;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'staff_category_assigned','profiles',p_staff_id::text,jsonb_build_object('staff_category',p_category,'additional_roles',v_roles));
END;
$$;
REVOKE ALL ON FUNCTION public.principal_assign_staff_category(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.principal_assign_staff_category(UUID,TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_get_management_contacts()
RETURNS TABLE(id UUID, full_name TEXT, role TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name,
    CASE WHEN p.role='super_admin' THEN 'super_admin'
         WHEN p.role='principal' OR 'principal'=ANY(COALESCE(p.secondary_roles,ARRAY[]::text[])) THEN 'principal'
         WHEN p.role='finance_admin' OR 'finance_admin'=ANY(COALESCE(p.secondary_roles,ARRAY[]::text[])) THEN 'finance_admin'
         ELSE p.role END AS role
  FROM public.profiles p
  WHERE (p.role IN ('principal','finance_admin','super_admin') OR 'principal'=ANY(COALESCE(p.secondary_roles,ARRAY[]::text[])) OR 'finance_admin'=ANY(COALESCE(p.secondary_roles,ARRAY[]::text[])))
    AND p.is_active=TRUE AND COALESCE(p.employment_status,'active')='active'
    AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id=auth.uid() AND actor.role<>'student' AND actor.is_active=TRUE AND COALESCE(actor.employment_status,'active')='active')
  ORDER BY CASE WHEN p.role='super_admin' THEN 3 WHEN p.role='finance_admin' OR 'finance_admin'=ANY(COALESCE(p.secondary_roles,ARRAY[]::text[])) THEN 2 ELSE 1 END, p.full_name;
$$;
REVOKE ALL ON FUNCTION public.staff_get_management_contacts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_get_management_contacts() TO authenticated;

-- Older learning/archive policies checked profiles.role directly. Switch them
-- to has_role() so additional Principal assignments are honored immediately.
DROP POLICY IF EXISTS "learning resources visible to assigned audience" ON public.weekly_learning_resources;
CREATE POLICY "learning resources visible to assigned audience" ON public.weekly_learning_resources FOR SELECT TO authenticated USING (
  public.has_role('principal') OR public.has_role('super_admin') OR public.has_role('student_admin')
  OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments a WHERE a.teacher_id=auth.uid() AND a.class_id=weekly_learning_resources.class_id AND a.subject_id=weekly_learning_resources.subject_id AND a.session_id=weekly_learning_resources.session_id)
  OR EXISTS (SELECT 1 FROM public.students st JOIN public.student_courses sc ON sc.student_id=st.id WHERE st.profile_id=auth.uid() AND st.current_class_id=weekly_learning_resources.class_id AND sc.subject_id=weekly_learning_resources.subject_id AND sc.session_id=weekly_learning_resources.session_id)
  OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.staff_category='librarian')
);
DROP POLICY IF EXISTS "assigned teachers and principal publish resources" ON public.weekly_learning_resources;
CREATE POLICY "assigned teachers and principal publish resources" ON public.weekly_learning_resources FOR INSERT TO authenticated WITH CHECK (
  teacher_id=auth.uid() AND (public.has_role('principal') OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments a WHERE a.teacher_id=auth.uid() AND a.class_id=weekly_learning_resources.class_id AND a.subject_id=weekly_learning_resources.subject_id AND a.session_id=weekly_learning_resources.session_id))
);
DROP POLICY IF EXISTS "principal or author updates resources" ON public.weekly_learning_resources;
CREATE POLICY "principal or author updates resources" ON public.weekly_learning_resources FOR UPDATE TO authenticated USING (
  teacher_id=auth.uid() OR public.has_role('principal')
) WITH CHECK (teacher_id=auth.uid() OR public.has_role('principal'));
DROP POLICY IF EXISTS "students and staff read submissions" ON public.student_work_submissions;
CREATE POLICY "students and staff read submissions" ON public.student_work_submissions FOR SELECT TO authenticated USING (
  student_id IN (SELECT s.id FROM public.students s WHERE s.profile_id=auth.uid())
  OR public.has_role('principal') OR public.has_role('student_admin') OR public.has_role('super_admin')
  OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.staff_category='librarian')
  OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments a WHERE a.teacher_id=auth.uid() AND a.class_id=student_work_submissions.class_id AND a.subject_id=student_work_submissions.subject_id AND a.session_id=student_work_submissions.session_id)
);
DROP POLICY IF EXISTS "assigned staff review submissions" ON public.student_work_submissions;
CREATE POLICY "assigned staff review submissions" ON public.student_work_submissions FOR UPDATE TO authenticated USING (
  public.has_role('principal') OR public.has_role('student_admin')
  OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments a WHERE a.teacher_id=auth.uid() AND a.class_id=student_work_submissions.class_id AND a.subject_id=student_work_submissions.subject_id AND a.session_id=student_work_submissions.session_id)
) WITH CHECK (true);
DROP POLICY IF EXISTS "principal or librarian soft removes archive entries" ON public.student_work_submissions;
CREATE POLICY "principal or librarian soft removes archive entries" ON public.student_work_submissions FOR UPDATE TO authenticated USING (
  public.has_role('principal') OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.staff_category='librarian')
) WITH CHECK (removed_at IS NOT NULL AND removed_by=auth.uid());
DROP POLICY IF EXISTS "published articles visible to students and staff" ON public.library_articles;
CREATE POLICY "published articles visible to students and staff" ON public.library_articles FOR SELECT TO authenticated USING (
  status='published' OR author_student_id IN (SELECT s.id FROM public.students s WHERE s.profile_id=auth.uid())
  OR public.has_role('principal') OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.staff_category='librarian') OR public.has_role('super_admin')
);
DROP POLICY IF EXISTS "librarian principal moderate articles" ON public.library_articles;
CREATE POLICY "librarian principal moderate articles" ON public.library_articles FOR UPDATE TO authenticated USING (
  public.has_role('principal') OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.staff_category='librarian')
) WITH CHECK (true);
DROP POLICY IF EXISTS "principal manages timetable" ON public.school_timetable;
CREATE POLICY "principal manages timetable" ON public.school_timetable FOR ALL TO authenticated USING (public.has_role('principal')) WITH CHECK (public.has_role('principal'));

COMMIT;
