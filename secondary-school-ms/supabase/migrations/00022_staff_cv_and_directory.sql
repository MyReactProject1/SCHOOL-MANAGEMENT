
-- ============================================================
-- 00022: STAFF CV BUILDER AND AUTHENTICATED STAFF DIRECTORY
-- Existing profiles and permanent Staff IDs are preserved.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_cv_profiles (
    profile_id UUID PRIMARY KEY
        REFERENCES public.profiles(id) ON DELETE CASCADE,

    full_name TEXT NOT NULL DEFAULT '',
    staff_id TEXT,
    institutional_email TEXT,
    designation TEXT,
    department TEXT,

    public_phone TEXT,
    location TEXT,
    professional_summary TEXT NOT NULL DEFAULT '',

    education JSONB NOT NULL DEFAULT '[]'::jsonb,
    work_experience JSONB NOT NULL DEFAULT '[]'::jsonb,
    professional_qualifications JSONB NOT NULL DEFAULT '[]'::jsonb,
    skills JSONB NOT NULL DEFAULT '[]'::jsonb,

    profile_photo_path TEXT,

    publication_status TEXT NOT NULL DEFAULT 'draft'
      CHECK (publication_status IN (
        'draft',
        'submitted',
        'published',
        'changes_requested'
      )),

    review_note TEXT,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (jsonb_typeof(education) = 'array'),
    CHECK (jsonb_typeof(work_experience) = 'array'),
    CHECK (jsonb_typeof(professional_qualifications) = 'array'),
    CHECK (jsonb_typeof(skills) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_staff_cv_publication
ON public.staff_cv_profiles(publication_status);

CREATE INDEX IF NOT EXISTS idx_staff_cv_name
ON public.staff_cv_profiles(full_name);

CREATE INDEX IF NOT EXISTS idx_staff_cv_staff_id
ON public.staff_cv_profiles(staff_id);

ALTER TABLE public.staff_cv_profiles ENABLE ROW LEVEL SECURITY;

-- Keep the employee's identity synchronized with profiles.
CREATE OR REPLACE FUNCTION public.sync_staff_cv_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles%ROWTYPE;
    v_is_reviewer BOOLEAN;
BEGIN
    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = NEW.profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Staff account not found.';
    END IF;

    IF v_profile.role IN ('student', 'super_admin') THEN
        RAISE EXCEPTION 'Only employee accounts can have a staff CV.';
    END IF;

    IF NOT v_profile.is_active
       OR COALESCE(v_profile.employment_status, 'active') <> 'active'
    THEN
        RAISE EXCEPTION 'Only active employees can publish a staff CV.';
    END IF;

    NEW.full_name := v_profile.full_name;
    NEW.staff_id := v_profile.staff_id;
    NEW.institutional_email := v_profile.email;
    NEW.designation := v_profile.designation;
    NEW.department := v_profile.staff_category;

    v_is_reviewer :=
        public.has_role('principal')
        OR public.has_role('super_admin');

    IF TG_OP = 'INSERT' THEN
        IF auth.uid() IS DISTINCT FROM NEW.profile_id
           AND NOT v_is_reviewer THEN
            RAISE EXCEPTION 'You can only create your own staff CV.';
        END IF;

        NEW.publication_status := 'draft';
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
        NEW.review_note := NULL;

    ELSE
        IF auth.uid() = OLD.profile_id THEN

            IF NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
                RAISE EXCEPTION 'CV ownership cannot be changed.';
            END IF;

            IF NEW.public_phone IS DISTINCT FROM OLD.public_phone
               OR NEW.location IS DISTINCT FROM OLD.location
               OR NEW.professional_summary IS DISTINCT FROM OLD.professional_summary
               OR NEW.education IS DISTINCT FROM OLD.education
               OR NEW.work_experience IS DISTINCT FROM OLD.work_experience
               OR NEW.professional_qualifications IS DISTINCT FROM OLD.professional_qualifications
               OR NEW.skills IS DISTINCT FROM OLD.skills
               OR NEW.profile_photo_path IS DISTINCT FROM OLD.profile_photo_path
            THEN
                NEW.publication_status := 'draft';
                NEW.reviewed_by := NULL;
                NEW.reviewed_at := NULL;
                NEW.review_note := NULL;

            ELSIF NEW.publication_status = 'submitted'
              AND OLD.publication_status IN ('draft', 'changes_requested')
            THEN
                NEW.publication_status := 'submitted';

            ELSE
                NEW.publication_status := OLD.publication_status;
                NEW.reviewed_by := OLD.reviewed_by;
                NEW.reviewed_at := OLD.reviewed_at;
                NEW.review_note := OLD.review_note;
            END IF;

        ELSIF v_is_reviewer THEN

            IF NEW.publication_status NOT IN (
                'draft',
                'submitted',
                'published',
                'changes_requested'
            ) THEN
                RAISE EXCEPTION 'Invalid CV publication status.';
            END IF;

            IF NEW.publication_status IS DISTINCT FROM OLD.publication_status THEN
                NEW.reviewed_by := auth.uid();
                NEW.reviewed_at := NOW();
            END IF;

        ELSE
            RAISE EXCEPTION 'Permission denied.';
        END IF;
    END IF;

    NEW.updated_at := NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_staff_cv_identity
ON public.staff_cv_profiles;

CREATE TRIGGER trg_sync_staff_cv_identity
BEFORE INSERT OR UPDATE ON public.staff_cv_profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_staff_cv_identity();

-- Employees can read their own CV.
-- Authenticated users can read published CVs.
-- Principal and Super Admin can review all CVs.

DROP POLICY IF EXISTS "staff cv select policy"
ON public.staff_cv_profiles;

CREATE POLICY "staff cv select policy"
ON public.staff_cv_profiles
FOR SELECT TO authenticated
USING (
    profile_id = auth.uid()
    OR publication_status = 'published'
    OR public.has_role('principal')
    OR public.has_role('super_admin')
);

DROP POLICY IF EXISTS "staff cv insert own"
ON public.staff_cv_profiles;

CREATE POLICY "staff cv insert own"
ON public.staff_cv_profiles
FOR INSERT TO authenticated
WITH CHECK (
    profile_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role NOT IN ('student', 'super_admin')
          AND p.is_active = TRUE
          AND COALESCE(p.employment_status, 'active') = 'active'
    )
);

DROP POLICY IF EXISTS "staff cv update own or reviewer"
ON public.staff_cv_profiles;

CREATE POLICY "staff cv update own or reviewer"
ON public.staff_cv_profiles
FOR UPDATE TO authenticated
USING (
    profile_id = auth.uid()
    OR public.has_role('principal')
    OR public.has_role('super_admin')
)
WITH CHECK (
    profile_id = auth.uid()
    OR public.has_role('principal')
    OR public.has_role('super_admin')
);

DROP POLICY IF EXISTS "staff cv delete own draft"
ON public.staff_cv_profiles;

CREATE POLICY "staff cv delete own draft"
ON public.staff_cv_profiles
FOR DELETE TO authenticated
USING (
    profile_id = auth.uid()
    AND publication_status IN ('draft', 'changes_requested')
);

-- Private passport photograph bucket.
INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'staff-profile-photos',
    'staff-profile-photos',
    FALSE,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = FALSE,
    file_size_limit = 5242880,
    allowed_mime_types =
      ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- A user can upload only into their own folder.
DROP POLICY IF EXISTS "staff photo upload own"
ON storage.objects;

CREATE POLICY "staff photo upload own"
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'staff-profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Authenticated users can view photos belonging to published CVs.
DROP POLICY IF EXISTS "staff photo read authenticated published"
ON storage.objects;

CREATE POLICY "staff photo read authenticated published"
ON storage.objects
FOR SELECT TO authenticated
USING (
    bucket_id = 'staff-profile-photos'
    AND (
        (storage.foldername(name))[1] = auth.uid()::text
        OR EXISTS (
            SELECT 1
            FROM public.staff_cv_profiles cv
            WHERE cv.profile_id::text = (storage.foldername(name))[1]
              AND cv.profile_photo_path = name
              AND cv.publication_status = 'published'
        )
        OR public.has_role('principal')
        OR public.has_role('super_admin')
    )
);

DROP POLICY IF EXISTS "staff photo update own"
ON storage.objects;

CREATE POLICY "staff photo update own"
ON storage.objects
FOR UPDATE TO authenticated
USING (
    bucket_id = 'staff-profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
    bucket_id = 'staff-profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "staff photo delete own"
ON storage.objects;

CREATE POLICY "staff photo delete own"
ON storage.objects
FOR DELETE TO authenticated
USING (
    bucket_id = 'staff-profile-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
);

COMMIT;
