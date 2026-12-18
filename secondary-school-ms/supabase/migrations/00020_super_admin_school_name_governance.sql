-- Only the School Super Admin may change the official school name.
-- Other school configuration fields retain their existing permissions.
DROP POLICY IF EXISTS "Super Admin update school settings" ON public.school_settings;
CREATE POLICY "Super Admin update school settings" ON public.school_settings
  FOR UPDATE USING (public.has_role('super_admin'))
  WITH CHECK (public.has_role('super_admin'));

CREATE OR REPLACE FUNCTION public.guard_school_name_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role TEXT;
BEGIN
  IF NEW.school_name IS DISTINCT FROM OLD.school_name THEN
    SELECT role INTO caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF caller_role IS DISTINCT FROM 'super_admin' THEN
      RAISE EXCEPTION 'Only the School Super Admin can change the school name.';
    END IF;

    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_school_name_changes ON public.school_settings;
CREATE TRIGGER trg_guard_school_name_changes
BEFORE UPDATE ON public.school_settings
FOR EACH ROW
EXECUTE FUNCTION public.guard_school_name_changes();

COMMENT ON COLUMN public.school_settings.school_name IS
  'Official school name. Changes are restricted to the School Super Admin.';
