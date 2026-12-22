-- 00026_secure_atomic_bulk_student_registration.sql
-- Adds Super Admin to the existing school-record write permissions and provides
-- one RLS-respecting transaction per imported student.

-- Ensure the existing automatic admission-number mechanism is present.
CREATE SEQUENCE IF NOT EXISTS public.student_admission_number_seq;

DO $$
DECLARE
  v_max bigint;
BEGIN
  SELECT COALESCE(MAX((regexp_match(admission_number, '^PMC/student/([0-9]+)$'))[1]::bigint), 0)
    INTO v_max
  FROM public.students;
  PERFORM setval('public.student_admission_number_seq', GREATEST(v_max, 1), v_max > 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_student_admission_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.admission_number IS NULL OR btrim(NEW.admission_number) = '' THEN
    NEW.admission_number := 'PMC/student/' ||
      lpad(nextval('public.student_admission_number_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_student_admission_number ON public.students;
CREATE TRIGGER trg_assign_student_admission_number
BEFORE INSERT ON public.students
FOR EACH ROW EXECUTE FUNCTION public.assign_student_admission_number();

-- Replace the original write policies. RLS remains enabled and permissions are
-- limited to the existing school-management roles plus Super Admin.
DROP POLICY IF EXISTS "Admin manage students" ON public.students;
CREATE POLICY "Admin manage students"
ON public.students FOR ALL TO authenticated
USING (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
)
WITH CHECK (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
);

DROP POLICY IF EXISTS "Admin manage enrolments" ON public.enrolments;
CREATE POLICY "Admin manage enrolments"
ON public.enrolments FOR ALL TO authenticated
USING (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
)
WITH CHECK (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
);

DROP POLICY IF EXISTS "Principal and admin manage student courses" ON public.student_courses;
CREATE POLICY "Principal and admin manage student courses"
ON public.student_courses FOR ALL TO authenticated
USING (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
)
WITH CHECK (
  public.has_role('super_admin')
  OR public.has_role('principal')
  OR public.has_role('student_admin')
);

-- Each RPC call is a single PostgreSQL transaction: if any insert fails, the
-- student, enrolment and subject rows all roll back together. SECURITY INVOKER
-- is deliberate so normal RLS checks are still applied.
CREATE OR REPLACE FUNCTION public.register_student_with_enrolment(
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_class_id uuid,
  p_session_id uuid,
  p_subject_ids uuid[]
)
RETURNS TABLE(student_uuid uuid, admission_number text)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_student_id uuid;
  v_admission_number text;
  v_class_category text;
  v_subject_count integer;
BEGIN
  IF NOT (
    public.has_role('super_admin')
    OR public.has_role('principal')
    OR public.has_role('student_admin')
  ) THEN
    RAISE EXCEPTION 'You are not authorized to register students.';
  END IF;

  IF NULLIF(btrim(p_first_name), '') IS NULL OR NULLIF(btrim(p_last_name), '') IS NULL THEN
    RAISE EXCEPTION 'Student first name and surname are required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.academic_sessions s
    WHERE s.id = p_session_id AND s.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'The selected academic session is not active.';
  END IF;

  SELECT c.category INTO v_class_category
  FROM public.classes c WHERE c.id = p_class_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected class does not exist.';
  END IF;

  v_subject_count := COALESCE(array_length(p_subject_ids, 1), 0);
  SELECT count(*) INTO v_subject_count
  FROM unnest(COALESCE(p_subject_ids, ARRAY[]::uuid[])) AS x;
  IF COALESCE(v_subject_count, 0) = 0 THEN
    RAISE EXCEPTION 'At least one subject is required.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_subject_ids, ARRAY[]::uuid[])) AS chosen(subject_id)
    LEFT JOIN public.subjects sub ON sub.id = chosen.subject_id
    WHERE sub.id IS NULL
       OR (sub.category <> 'Both' AND sub.category <> v_class_category)
  ) THEN
    RAISE EXCEPTION 'One or more subjects are missing or are not configured for this class category.';
  END IF;

  INSERT INTO public.students (
    first_name, middle_name, last_name, current_class_id,
    admission_date, status
  ) VALUES (
    btrim(p_first_name), NULLIF(btrim(COALESCE(p_middle_name, '')), ''),
    btrim(p_last_name), p_class_id, CURRENT_DATE, 'active'
  )
  RETURNING id, students.admission_number
  INTO v_student_id, v_admission_number;

  INSERT INTO public.enrolments (student_id, session_id, class_id, status)
  VALUES (v_student_id, p_session_id, p_class_id, 'active');

  INSERT INTO public.student_courses (student_id, subject_id, session_id)
  SELECT v_student_id, chosen.subject_id, p_session_id
  FROM (
    SELECT DISTINCT unnest(COALESCE(p_subject_ids, ARRAY[]::uuid[])) AS subject_id
  ) chosen;

  RETURN QUERY SELECT v_student_id, v_admission_number;
END;
$$;

REVOKE ALL ON FUNCTION public.register_student_with_enrolment(text,text,text,uuid,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_student_with_enrolment(text,text,text,uuid,uuid,uuid[]) TO authenticated;
