-- School timetable, duty roster metadata and reporting indexes.
CREATE TABLE IF NOT EXISTS public.school_timetable (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  term_id UUID REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  venue TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
-- Migration 00011 introduced an earlier timetable shape; extend it in place.
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS start_time TIME;
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS end_time TIME;
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS venue TEXT;
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS teacher_name TEXT;
UPDATE public.school_timetable SET start_time=COALESCE(start_time,starts_at), end_time=COALESCE(end_time,ends_at), venue=COALESCE(venue,room);
ALTER TABLE public.school_timetable ALTER COLUMN start_time SET NOT NULL;
ALTER TABLE public.school_timetable ALTER COLUMN end_time SET NOT NULL;
ALTER TABLE public.school_timetable ALTER COLUMN period_label SET DEFAULT 'Lesson';
ALTER TABLE public.school_timetable DROP CONSTRAINT IF EXISTS school_timetable_time_order_check;
ALTER TABLE public.school_timetable ADD CONSTRAINT school_timetable_time_order_check CHECK (end_time > start_time);
CREATE INDEX IF NOT EXISTS idx_school_timetable_session_class_day ON public.school_timetable(session_id,class_id,day_of_week,start_time);
CREATE INDEX IF NOT EXISTS idx_school_timetable_teacher_day ON public.school_timetable(teacher_id,session_id,day_of_week,start_time);
ALTER TABLE public.school_timetable ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "timetable visible to authenticated users" ON public.school_timetable;
DROP POLICY IF EXISTS "principal manages timetable" ON public.school_timetable;
REVOKE ALL ON TABLE public.school_timetable FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.school_timetable TO authenticated;
DROP POLICY IF EXISTS "Principal manage school timetable" ON public.school_timetable;
CREATE POLICY "Principal manage school timetable" ON public.school_timetable FOR ALL TO authenticated
USING (public.has_role('principal')) WITH CHECK (public.has_role('principal'));
DROP POLICY IF EXISTS "Assigned staff and enrolled students read timetable" ON public.school_timetable;
CREATE POLICY "Assigned staff and enrolled students read timetable" ON public.school_timetable FOR SELECT TO authenticated USING (
  teacher_id = auth.uid()
  OR public.has_role('principal')
  OR public.has_role('super_admin')
  OR EXISTS (SELECT 1 FROM public.form_master_assignments f WHERE f.teacher_id=auth.uid() AND f.class_id=school_timetable.class_id AND f.session_id=school_timetable.session_id)
  OR EXISTS (SELECT 1 FROM public.students s JOIN public.enrolments e ON e.student_id=s.id WHERE s.profile_id=auth.uid() AND e.class_id=school_timetable.class_id AND e.session_id=school_timetable.session_id AND e.status='active')
  OR EXISTS (SELECT 1 FROM public.students s WHERE s.profile_id=auth.uid() AND s.current_class_id=school_timetable.class_id)
);

-- Add optional roster details without making assumptions about every staff member's duties.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reporting_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS duty_description TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS work_days TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS work_start_time TIME;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS work_end_time TIME;

-- Performance lookup indexes used by student journey and teacher class summaries.
CREATE INDEX IF NOT EXISTS idx_results_student_session_term ON public.results(student_id,session_id,term_id);
CREATE INDEX IF NOT EXISTS idx_results_class_subject_term ON public.results(class_id,subject_id,session_id,term_id);

-- Reject overlapping periods for the same teacher or class (including concurrent edits).
CREATE OR REPLACE FUNCTION public.prevent_timetable_clashes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.school_timetable x WHERE x.id<>COALESCE(NEW.id,'00000000-0000-0000-0000-000000000000'::uuid)
    AND x.session_id=NEW.session_id AND x.day_of_week=NEW.day_of_week
    AND (x.teacher_id=NEW.teacher_id OR x.class_id=NEW.class_id)
    AND NEW.start_time < x.end_time AND NEW.end_time > x.start_time) THEN
    RAISE EXCEPTION 'Timetable clash: this teacher or class already has a lesson during that period.';
  END IF;
  NEW.updated_at=now();
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_prevent_timetable_clashes ON public.school_timetable;
CREATE TRIGGER trg_prevent_timetable_clashes BEFORE INSERT OR UPDATE ON public.school_timetable
FOR EACH ROW EXECUTE FUNCTION public.prevent_timetable_clashes();

-- Profile table is intentionally read-only to browser clients after migration 00009.
-- Expose only the narrow roster fields through a Principal-authorized RPC.
CREATE OR REPLACE FUNCTION public.principal_update_staff_roster(
  p_staff_id UUID, p_department TEXT, p_designation TEXT, p_duty_description TEXT,
  p_work_days TEXT[], p_work_start_time TIME, p_work_end_time TIME, p_reporting_to UUID
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role('principal') THEN RAISE EXCEPTION 'Only the Principal can update the staff duty roster.'; END IF;
  IF p_work_start_time IS NOT NULL AND p_work_end_time IS NOT NULL AND p_work_end_time <= p_work_start_time THEN
    RAISE EXCEPTION 'End time must be later than start time.';
  END IF;
  UPDATE public.profiles SET
    department=NULLIF(trim(p_department),''), designation=NULLIF(trim(p_designation),''),
    duty_description=NULLIF(trim(p_duty_description),''), work_days=COALESCE(p_work_days,'{}'),
    work_start_time=p_work_start_time, work_end_time=p_work_end_time, reporting_to=p_reporting_to, updated_at=now()
  WHERE id=p_staff_id AND role NOT IN ('principal','super_admin','student');
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff record not found or not eligible for roster editing.'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.principal_update_staff_roster(UUID,TEXT,TEXT,TEXT,TEXT[],TIME,TIME,UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.principal_update_staff_roster(UUID,TEXT,TEXT,TEXT,TEXT[],TIME,TIME,UUID) TO authenticated;

ALTER TABLE public.school_timetable ADD COLUMN IF NOT EXISTS teacher_name TEXT;
CREATE OR REPLACE FUNCTION public.prevent_timetable_clashes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_name TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.teacher_subject_assignments a WHERE a.teacher_id=NEW.teacher_id AND a.class_id=NEW.class_id AND a.subject_id=NEW.subject_id AND a.session_id=NEW.session_id) THEN
    RAISE EXCEPTION 'The selected teacher must first be assigned to this class and subject by the Principal.';
  END IF;
  IF NEW.term_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_terms t WHERE t.id=NEW.term_id AND t.session_id=NEW.session_id) THEN
    RAISE EXCEPTION 'The selected term does not belong to this academic session.';
  END IF;
  SELECT full_name INTO v_name FROM public.profiles WHERE id=NEW.teacher_id;
  NEW.teacher_name=v_name;
  NEW.starts_at=NEW.start_time; NEW.ends_at=NEW.end_time; NEW.room=NEW.venue;
  NEW.period_label=COALESCE(NULLIF(NEW.period_label,''),'Lesson');
  IF EXISTS (SELECT 1 FROM public.school_timetable x WHERE x.id<>COALESCE(NEW.id,'00000000-0000-0000-0000-000000000000'::uuid)
    AND x.session_id=NEW.session_id AND x.day_of_week=NEW.day_of_week
    AND (x.teacher_id=NEW.teacher_id OR x.class_id=NEW.class_id)
    AND NEW.start_time < x.end_time AND NEW.end_time > x.start_time) THEN
    RAISE EXCEPTION 'Timetable clash: this teacher or class already has a lesson during that period.';
  END IF;
  NEW.updated_at=now(); RETURN NEW;
END; $$;
