-- Institutional login identities. Existing school-settings permissions remain intact;
-- only changes to the institutional domain are restricted to the Super Admin.
ALTER TABLE public.school_settings
  ADD COLUMN IF NOT EXISTS institutional_domain TEXT,
  ADD COLUMN IF NOT EXISTS institutional_domain_configured_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.guard_institutional_domain_changes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller_role TEXT;
BEGIN
  IF NEW.institutional_domain IS DISTINCT FROM OLD.institutional_domain THEN
    SELECT role INTO caller_role FROM public.profiles WHERE id = auth.uid();
    IF caller_role IS DISTINCT FROM 'super_admin' THEN
      RAISE EXCEPTION 'Only the Super Admin can change the institutional email domain.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_institutional_domain_changes ON public.school_settings;
CREATE TRIGGER trg_guard_institutional_domain_changes
BEFORE UPDATE ON public.school_settings
FOR EACH ROW EXECUTE FUNCTION public.guard_institutional_domain_changes();

COMMENT ON COLUMN public.school_settings.institutional_domain IS
  'School-owned domain used for internal login identities; staff use @staff.<domain>, students use @student.<domain>.';
