-- Generate permanent admission/student IDs for both manual and CSV registrations.
-- Existing IDs are preserved. The sequence is advanced beyond existing PMC/student numbers.
CREATE SEQUENCE IF NOT EXISTS public.student_admission_number_seq;

DO $$
DECLARE v_max BIGINT;
BEGIN
  SELECT COALESCE(MAX((regexp_match(admission_number, '^PMC/student/([0-9]+)$'))[1]::BIGINT), 0)
    INTO v_max FROM public.students;
  PERFORM setval('public.student_admission_number_seq', GREATEST(v_max, 1), v_max > 0);
END $$;

CREATE OR REPLACE FUNCTION public.assign_student_admission_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.admission_number IS NULL OR btrim(NEW.admission_number) = '' THEN
    NEW.admission_number := 'PMC/student/' || lpad(nextval('public.student_admission_number_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_student_admission_number ON public.students;
CREATE TRIGGER trg_assign_student_admission_number
BEFORE INSERT ON public.students
FOR EACH ROW EXECUTE FUNCTION public.assign_student_admission_number();
