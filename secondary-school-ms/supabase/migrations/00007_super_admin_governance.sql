-- 00007: School proprietor / Super Admin governance and Principal succession.
-- Apply after migrations 00001-00006.

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin','principal','teacher','student_admin','finance_admin','student'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS employment_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS employment_status_reason TEXT,
  ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status_changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.profiles
SET employment_status = CASE WHEN COALESCE(is_active, TRUE) THEN 'active' ELSE 'suspended' END
WHERE employment_status IS NULL OR employment_status NOT IN ('active','suspended','on_leave','terminated');

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_employment_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_employment_status_check
  CHECK (employment_status IN ('active','suspended','on_leave','terminated'));

CREATE TABLE IF NOT EXISTS public.principal_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appointed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appointed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  ended_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  end_reason TEXT,
  notes TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_current_principal_appointment
  ON public.principal_appointments ((true)) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS principal_appointments_history_idx
  ON public.principal_appointments (appointed_at DESC);
ALTER TABLE public.principal_appointments ENABLE ROW LEVEL SECURITY;

-- Only the Super Admin can read the full staff register / appointment history.
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Profile visibility" ON public.profiles FOR SELECT USING (
  auth.uid() = id OR public.has_role('principal') OR public.has_role('student_admin')
  OR public.has_role('finance_admin') OR public.has_role('teacher') OR public.has_role('super_admin')
);
DROP POLICY IF EXISTS "Bootstrap first principal profile" ON public.profiles;
DROP POLICY IF EXISTS "Super Admin manage profiles" ON public.profiles;
CREATE POLICY "Super Admin manage profiles" ON public.profiles FOR ALL
  USING (public.has_role('super_admin')) WITH CHECK (public.has_role('super_admin'));
DROP POLICY IF EXISTS "Super Admin read principal appointments" ON public.principal_appointments;
CREATE POLICY "Super Admin read principal appointments" ON public.principal_appointments
  FOR SELECT USING (public.has_role('super_admin'));

-- Prevent principals and ordinary staff from changing protected governance fields
-- through the broad legacy profile policies. Only the security-definer RPCs below
-- can set the transaction-local governance flag.
CREATE OR REPLACE FUNCTION public.guard_profile_governance_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.governance_action', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.role IS DISTINCT FROM OLD.role OR
    NEW.employment_status IS DISTINCT FROM OLD.employment_status OR
    NEW.is_active IS DISTINCT FROM OLD.is_active OR
    NEW.employment_status_reason IS DISTINCT FROM OLD.employment_status_reason OR
    NEW.status_changed_by IS DISTINCT FROM OLD.status_changed_by OR
    NEW.status_changed_at IS DISTINCT FROM OLD.status_changed_at
  ) THEN
    RAISE EXCEPTION 'Only the School Super Admin can change staff authority or employment status.';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.role IN ('super_admin','principal') THEN
    RAISE EXCEPTION 'Super Admin and Principal roles can only be assigned through the protected bootstrap or appointment process.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_profile_governance_fields ON public.profiles;
CREATE TRIGGER trg_guard_profile_governance_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_governance_fields();

-- First account wins. The advisory transaction lock serializes simultaneous first
-- sign-ups, so two concurrent users cannot both become Super Admin.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role TEXT;
  v_full_name TEXT;
  v_staff_id TEXT;
  v_admission_no TEXT;
  v_must_change BOOLEAN;
  v_is_first_account BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('school_first_super_admin_bootstrap'));
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles) INTO v_is_first_account;

  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'teacher');
  IF v_is_first_account THEN
    v_role := 'super_admin';
  ELSE
    IF v_role NOT IN ('teacher','student_admin','finance_admin','student') THEN
      v_role := 'teacher';
    END IF;
  END IF;

  v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
  v_staff_id := NULLIF(NEW.raw_user_meta_data->>'staff_id','');
  v_admission_no := NULLIF(NEW.raw_user_meta_data->>'admission_number','');
  v_must_change := COALESCE((NEW.raw_user_meta_data->>'must_change_password')::boolean, FALSE);

  PERFORM set_config('app.governance_action','on',true);
  INSERT INTO public.profiles (
    id, full_name, email, role, staff_id, admission_number, is_active,
    employment_status, must_change_password, secondary_roles
  ) VALUES (
    NEW.id, v_full_name, NEW.email, v_role, v_staff_id, v_admission_no,
    TRUE, 'active', v_must_change,
    CASE WHEN v_is_first_account THEN '{}'::text[] ELSE
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(NEW.raw_user_meta_data->'secondary_roles','[]'::jsonb))), '{}'::text[]) END
  ) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email;

  IF v_admission_no IS NOT NULL THEN
    UPDATE public.students SET profile_id = NEW.id
    WHERE admission_number = v_admission_no AND profile_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- Bootstrap policies: no client can insert a Super Admin profile directly.
-- The auth.users trigger above creates it atomically.

CREATE OR REPLACE FUNCTION public.super_admin_set_staff_status(
  p_staff_id UUID, p_status TEXT, p_reason TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor UUID := auth.uid(); v_target public.profiles%ROWTYPE;
BEGIN
  IF NOT public.has_role('super_admin') THEN RAISE EXCEPTION 'Super Admin permission required.'; END IF;
  IF p_status NOT IN ('active','suspended','on_leave','terminated') THEN RAISE EXCEPTION 'Invalid employment status.'; END IF;
  IF p_staff_id = v_actor THEN RAISE EXCEPTION 'You cannot change your own employment status.'; END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff account not found.'; END IF;
  IF v_target.role = 'super_admin' THEN RAISE EXCEPTION 'Another Super Admin cannot be modified through this action.'; END IF;
  PERFORM set_config('app.governance_action','on',true);
  UPDATE public.profiles SET
    employment_status = p_status,
    employment_status_reason = NULLIF(trim(p_reason),''),
    is_active = (p_status = 'active'),
    status_changed_at = now(), status_changed_by = v_actor, updated_at = now()
  WHERE id = p_staff_id;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(v_actor,'staff_employment_status_changed','profiles',p_staff_id::text,
    jsonb_build_object('old_status',v_target.employment_status,'new_status',p_status,'reason',p_reason));
END;
$$;

CREATE OR REPLACE FUNCTION public.super_admin_appoint_principal(
  p_staff_id UUID, p_notes TEXT DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor UUID := auth.uid(); v_target public.profiles%ROWTYPE; v_old_id UUID;
BEGIN
  IF NOT public.has_role('super_admin') THEN RAISE EXCEPTION 'Super Admin permission required.'; END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff account not found.'; END IF;
  IF v_target.role IN ('student','super_admin') THEN RAISE EXCEPTION 'Select an eligible staff account.'; END IF;
  IF v_target.employment_status <> 'active' OR NOT v_target.is_active THEN RAISE EXCEPTION 'Only active staff can be appointed Principal.'; END IF;
  IF v_target.role = 'principal' THEN RAISE EXCEPTION 'This staff member is already the Principal.'; END IF;
  SELECT principal_id INTO v_old_id FROM public.principal_appointments WHERE ended_at IS NULL FOR UPDATE;
  IF v_old_id IS NULL THEN
    SELECT id INTO v_old_id FROM public.profiles WHERE role='principal' AND id <> p_staff_id LIMIT 1 FOR UPDATE;
  END IF;
  PERFORM set_config('app.governance_action','on',true);
  IF v_old_id IS NOT NULL THEN
    UPDATE public.principal_appointments SET ended_at=now(), ended_by=v_actor,
      end_reason='Replaced by a new appointment' WHERE principal_id=v_old_id AND ended_at IS NULL;
    UPDATE public.profiles SET role='teacher', updated_at=now() WHERE id=v_old_id;
  END IF;
  UPDATE public.profiles SET role='principal', updated_at=now() WHERE id=p_staff_id;
  INSERT INTO public.principal_appointments(principal_id,appointed_by,notes)
  VALUES(p_staff_id,v_actor,p_notes);
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(v_actor,'principal_appointed','profiles',p_staff_id::text,
    jsonb_build_object('previous_principal_id',v_old_id,'notes',p_notes));
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_set_staff_status(UUID,TEXT,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.super_admin_appoint_principal(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.super_admin_set_staff_status(UUID,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_appoint_principal(UUID,TEXT) TO authenticated;
GRANT SELECT ON public.principal_appointments TO authenticated;

-- Keep the profile's active flag authoritative for all existing RLS helper checks.
COMMENT ON COLUMN public.profiles.employment_status IS 'Employment state controlled only by the School Super Admin; is_active mirrors active status.';
