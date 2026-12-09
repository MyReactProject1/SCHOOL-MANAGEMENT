-- ============================================================================
-- 00004_seed_defaults.sql
-- Default School Settings, Grading Scale, CA Weights, Classes, Subjects & Session
-- ============================================================================

INSERT INTO public.school_settings (
  school_name, motto, address, email, phone, principal_name, registration_number, admission_prefix, receipt_prefix
)
SELECT
  'Heritage Model Secondary School',
  'Excellence, Integrity & Service',
  '12 Academic Avenue, Lekki Phase 1, Lagos, Nigeria',
  'info@heritageschool.edu.ng',
  '+234 800 000 0000',
  'Dr. Adebayo Ogunleye',
  'LAG/SEC/2026/001',
  'HMS',
  'RCT'
WHERE NOT EXISTS (SELECT 1 FROM public.school_settings);

INSERT INTO public.school_branding (primary_color, secondary_color, accent_color)
SELECT '#1e3a8a', '#0f172a', '#d97706'
WHERE NOT EXISTS (SELECT 1 FROM public.school_branding);

WITH v AS (
  INSERT INTO public.grading_versions (version_name, is_active)
  SELECT 'Default Nigerian Grading Scale (2026)', true
  WHERE NOT EXISTS (SELECT 1 FROM public.grading_versions WHERE is_active = true)
  RETURNING id
)
INSERT INTO public.grading_scales (version_id, grade, min_score, max_score, remark)
SELECT id, 'A', 70, 100, 'Excellent' FROM v
UNION ALL SELECT id, 'B', 60, 69.99, 'Very Good' FROM v
UNION ALL SELECT id, 'C', 50, 59.99, 'Good' FROM v
UNION ALL SELECT id, 'D', 45, 49.99, 'Fair' FROM v
UNION ALL SELECT id, 'E', 40, 44.99, 'Pass' FROM v
UNION ALL SELECT id, 'F', 0, 39.99, 'Fail' FROM v;

INSERT INTO public.ca_configurations (name, max_score, weight_order)
SELECT name, max_score, weight_order FROM (
  VALUES
    ('1st CA', 10::numeric, 1),
    ('2nd CA', 10::numeric, 2),
    ('Examination', 80::numeric, 3)
) AS defaults(name, max_score, weight_order)
WHERE NOT EXISTS (SELECT 1 FROM public.ca_configurations);

INSERT INTO public.classes (name, level_order, category) VALUES
('JSS 1', 1, 'Junior'),
('JSS 2', 2, 'Junior'),
('JSS 3', 3, 'Junior'),
('SSS 1', 4, 'Senior'),
('SSS 2', 5, 'Senior'),
('SSS 3', 6, 'Senior')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.subjects (name, code, category, is_core) VALUES
('English Studies', 'ENG-JSS', 'Junior', true),
('Mathematics', 'MTH-JSS', 'Junior', true),
('Basic Science', 'BSC', 'Junior', true),
('Basic Technology', 'BTC', 'Junior', true),
('Social and Citizenship Studies', 'SCS', 'Junior', true),
('Business Studies', 'BUS', 'Junior', false),
('Cultural and Creative Arts', 'CCA', 'Junior', false),
('Physical and Health Education', 'PHE', 'Junior', false),
('Nigerian Languages', 'NGL', 'Junior', false),
('English Language', 'ENG-SSS', 'Senior', true),
('General Mathematics', 'MTH-SSS', 'Senior', true),
('Biology', 'BIO', 'Senior', false),
('Chemistry', 'CHM', 'Senior', false),
('Physics', 'PHY', 'Senior', false),
('Economics', 'ECO', 'Senior', false),
('Government', 'GOV', 'Senior', false),
('Geography', 'GEO', 'Senior', false),
('Literature in English', 'LIT', 'Senior', false),
('Financial Accounting', 'ACC', 'Senior', false),
('Commerce', 'COM', 'Senior', false),
('Further Mathematics', 'FMTH', 'Senior', false),
('Agricultural Science', 'AGR', 'Both', false),
('Computer Studies', 'CMP', 'Both', false),
('Christian Religious Studies', 'CRS', 'Both', false),
('Islamic Studies', 'IRS', 'Both', false),
('French', 'FRN', 'Both', false)
ON CONFLICT (name) DO NOTHING;

-- Seed default active 2026/2027 Session and First Term if none exist
DO $$
DECLARE
  v_session_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.academic_sessions) THEN
    INSERT INTO public.academic_sessions (name, is_active)
    VALUES ('2026/2027', TRUE)
    RETURNING id INTO v_session_id;

    INSERT INTO public.academic_terms (session_id, name, is_active)
    VALUES (v_session_id, 'First Term', TRUE);
  END IF;
END $$;
