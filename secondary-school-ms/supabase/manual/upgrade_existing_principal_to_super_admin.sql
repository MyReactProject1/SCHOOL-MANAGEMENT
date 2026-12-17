-- One-time upgrade helper for an installation that already has a Principal
-- account but predates the Super Admin account. Run only after migrations
-- 00007, 00008, and 00009 have been applied and a backup has been taken.
-- Replace the email below with the existing Principal's exact profile email.
-- Run this script once in the Supabase SQL Editor as a project owner.

BEGIN;

SELECT set_config('app.governance_action', 'on', true);

DO $$
DECLARE
  v_profile_id UUID;
  v_email TEXT := 'REPLACE-WITH-EXISTING-PRINCIPAL-EMAIL';
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
    RAISE EXCEPTION 'A Super Admin already exists. This upgrade helper must not be used.';
  END IF;

  SELECT id INTO v_profile_id
  FROM public.profiles
  WHERE lower(email) = lower(v_email)
    AND role = 'principal'
    AND is_active = TRUE
  FOR UPDATE;

  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'No active Principal profile matched the supplied email. No changes were made.';
  END IF;

  -- Close any legacy current appointment so the Super Admin appointment RPC
  -- cannot later mistake the new Super Admin for the outgoing Principal.
  UPDATE public.principal_appointments
  SET ended_at = now(), ended_by = v_profile_id,
      end_reason = 'Existing Principal promoted to Super Admin during upgrade'
  WHERE principal_id = v_profile_id AND ended_at IS NULL;

  UPDATE public.profiles
  SET role = 'super_admin',
      secondary_roles = ARRAY[]::text[],
      is_active = TRUE,
      employment_status = 'active',
      updated_at = now()
  WHERE id = v_profile_id;
END;
$$;

COMMIT;
