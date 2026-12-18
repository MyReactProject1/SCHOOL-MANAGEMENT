-- RETIRED LEGACY SETUP FILE — DO NOT USE.
-- This old combined baseline predates the Super Admin governance, public website,
-- and security-hardening migrations. It is intentionally disabled so it cannot
-- accidentally create an installation with obsolete authorization policies.
-- Apply all files in supabase/migrations/ in ascending numeric order instead.

DO $$
BEGIN
  RAISE EXCEPTION
    'This legacy setup file is retired. Apply all numbered migrations 00001 through 00018 in order; see README.md.';
END;
$$;
