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
