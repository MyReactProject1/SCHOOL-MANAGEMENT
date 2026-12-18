-- 00017: Assignment-scoped staff workspaces and permissions.
-- Employees keep a staff identity. A Teacher workspace is granted only while
-- the employee has an active-session teaching or form-master assignment.
BEGIN;

UPDATE public.profiles
SET role = 'staff',
    secondary_roles = array_remove(COALESCE(secondary_roles, ARRAY[]::text[]), 'teacher'),
    updated_at = now()
WHERE role = 'teacher';

UPDATE public.profiles
SET secondary_roles = array_remove(COALESCE(secondary_roles, ARRAY[]::text[]), 'teacher'),
    updated_at = now()
WHERE 'teacher' = ANY(COALESCE(secondary_roles, ARRAY[]::text[]));

CREATE OR REPLACE FUNCTION public.is_form_master_of(p_class_id UUID, p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.form_master_assignments fma
    JOIN public.profiles p ON p.id = fma.teacher_id
    JOIN public.academic_sessions sess ON sess.id = fma.session_id
    WHERE fma.teacher_id = auth.uid()
      AND fma.class_id = p_class_id
      AND fma.session_id = p_session_id
      AND sess.is_active = TRUE
      AND p.is_active = TRUE
      AND COALESCE(p.employment_status, 'active') = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.teaches_class_subject(p_class_id UUID, p_subject_id UUID, p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    JOIN public.profiles p ON p.id = tsa.teacher_id
    JOIN public.academic_sessions sess ON sess.id = tsa.session_id
    WHERE tsa.teacher_id = auth.uid()
      AND tsa.class_id = p_class_id
      AND tsa.subject_id = p_subject_id
      AND tsa.session_id = p_session_id
      AND sess.is_active = TRUE
      AND p.is_active = TRUE
      AND COALESCE(p.employment_status, 'active') = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_role(target_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN target_role = 'teacher' THEN EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.is_active = TRUE
        AND COALESCE(p.employment_status, 'active') = 'active'
        AND (
          EXISTS (
            SELECT 1 FROM public.teacher_subject_assignments tsa
            JOIN public.academic_sessions sess ON sess.id = tsa.session_id
            WHERE tsa.teacher_id = p.id AND sess.is_active = TRUE
          )
          OR EXISTS (
            SELECT 1 FROM public.form_master_assignments fma
            JOIN public.academic_sessions sess ON sess.id = fma.session_id
            WHERE fma.teacher_id = p.id AND sess.is_active = TRUE
          )
        )
    )
    ELSE EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_active = TRUE
        AND (p.role = target_role OR target_role = ANY(COALESCE(p.secondary_roles, ARRAY[]::text[])))
    )
  END;
$$;

-- An assigned subject teacher can update only resources for the exact active
-- class/subject/session assignment. Being the author alone is not sufficient.
DROP POLICY IF EXISTS "principal or author updates resources" ON public.weekly_learning_resources;
CREATE POLICY "principal or assigned teacher updates resources"
ON public.weekly_learning_resources FOR UPDATE TO authenticated
USING (
  public.has_role('principal') OR (
    teacher_id = auth.uid()
    AND public.teaches_class_subject(class_id, subject_id, session_id)
  )
)
WITH CHECK (
  public.has_role('principal') OR (
    teacher_id = auth.uid()
    AND public.teaches_class_subject(class_id, subject_id, session_id)
  )
);

-- A staff member who is merely employed receives no teaching access. Existing
-- subject-grade writes continue to require teaches_class_subject(); form-master
-- remarks continue to require is_form_master_of().

COMMIT;
