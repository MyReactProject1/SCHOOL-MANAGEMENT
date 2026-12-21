-- Staff attendance and leave workflow. No paid API or external service required.
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
  note TEXT,
  marked_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(staff_id, attendance_date)
);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_date ON public.staff_attendance(attendance_date);

CREATE TABLE IF NOT EXISTS public.staff_leave_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('annual','sick','casual','maternity','paternity','other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decision_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_staff_leave_status ON public.staff_leave_requests(status, start_date);

ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_leave_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff attendance read own or admin" ON public.staff_attendance;
CREATE POLICY "Staff attendance read own or admin" ON public.staff_attendance FOR SELECT
USING (staff_id = auth.uid() OR public.has_role('principal') OR public.has_role('super_admin'));
DROP POLICY IF EXISTS "School admins manage staff attendance" ON public.staff_attendance;
CREATE POLICY "School admins manage staff attendance" ON public.staff_attendance FOR ALL
USING (public.has_role('principal') OR public.has_role('super_admin'))
WITH CHECK (public.has_role('principal') OR public.has_role('super_admin'));

DROP POLICY IF EXISTS "Staff read own leave or admin" ON public.staff_leave_requests;
CREATE POLICY "Staff read own leave or admin" ON public.staff_leave_requests FOR SELECT
USING (staff_id = auth.uid() OR public.has_role('principal') OR public.has_role('super_admin'));
DROP POLICY IF EXISTS "Staff submit own leave" ON public.staff_leave_requests;
CREATE POLICY "Staff submit own leave" ON public.staff_leave_requests FOR INSERT
WITH CHECK (staff_id = auth.uid());
DROP POLICY IF EXISTS "School admins review leave" ON public.staff_leave_requests;
CREATE POLICY "School admins review leave" ON public.staff_leave_requests FOR UPDATE
USING (public.has_role('principal') OR public.has_role('super_admin'))
WITH CHECK (public.has_role('principal') OR public.has_role('super_admin'));
