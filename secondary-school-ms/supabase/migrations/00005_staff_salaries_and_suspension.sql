-- ============================================================================
-- 00005_staff_salaries_and_suspension.sql
-- Staff Suspension Metadata & Salary Disbursement / Staff Acceptance Workflow
-- ============================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

CREATE TABLE IF NOT EXISTS public.staff_salaries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number TEXT NOT NULL UNIQUE,
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  session_id UUID REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  term_id UUID REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  pay_month TEXT NOT NULL,
  basic_salary NUMERIC(12,2) NOT NULL CHECK (basic_salary >= 0),
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (allowances >= 0),
  deductions NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  net_amount NUMERIC(12,2) NOT NULL CHECK (net_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  payment_reference TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending_acceptance' CHECK (status IN ('pending_acceptance', 'accepted', 'disputed')),
  notification_status TEXT NOT NULL DEFAULT 'queued_for_resend',
  initiated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  initiated_at TIMESTAMPTZ DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_salaries_staff ON public.staff_salaries(staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_salaries_status ON public.staff_salaries(status);

ALTER TABLE public.staff_salaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff and finance read salaries" ON public.staff_salaries;
CREATE POLICY "Staff and finance read salaries" ON public.staff_salaries FOR SELECT USING (
  staff_id = auth.uid()
  OR public.has_role('principal')
  OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Finance and principal initiate salaries" ON public.staff_salaries;
CREATE POLICY "Finance and principal initiate salaries" ON public.staff_salaries FOR INSERT WITH CHECK (
  public.has_role('principal') OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Finance and principal update salaries" ON public.staff_salaries;
CREATE POLICY "Finance and principal update salaries" ON public.staff_salaries FOR UPDATE USING (
  public.has_role('principal') OR public.has_role('finance_admin')
);

DROP POLICY IF EXISTS "Staff accept own salary payment" ON public.staff_salaries;
CREATE POLICY "Staff accept own salary payment" ON public.staff_salaries FOR UPDATE USING (
  staff_id = auth.uid()
) WITH CHECK (
  staff_id = auth.uid()
);
