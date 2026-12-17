-- RETIRED LEGACY SETUP FILE — DO NOT USE.
-- This old combined baseline predates the Super Admin governance, public website,
-- and security-hardening migrations. It is intentionally disabled so it cannot
-- accidentally create an installation with obsolete authorization policies.
-- Apply supabase/migrations/00001_initial_schema.sql through
-- supabase/migrations/00012_timetable_and_school_operations.sql in numeric order instead.

DO $$
BEGIN
  RAISE EXCEPTION
    'This legacy setup file is retired. Apply numbered migrations 00001 through 00009 in order; see README.md.';
END;
$$;
