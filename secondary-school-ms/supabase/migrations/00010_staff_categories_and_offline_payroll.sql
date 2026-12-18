-- 00010: Job categories, principal assignment, and offline salary acknowledgement.
-- Apply after 00001-00009. Back up the database before production migration.

BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS staff_category TEXT NOT NULL DEFAULT 'unassigned';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin','principal','teacher','student_admin','finance_admin','student','staff'));
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_staff_category_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_staff_category_check CHECK (staff_category IN (
  'unassigned','teacher','cleaner','driver','librarian','laboratory_attendant','security','accountant','bursar','administrative_officer','student_admin','finance_admin'
));

-- Preserve existing primary roles as their current job categories where possible.
UPDATE public.profiles SET staff_category = CASE
  WHEN role IN ('teacher','student_admin','finance_admin') THEN role
  WHEN role = 'principal' THEN 'administrative_officer'
  ELSE COALESCE(NULLIF(staff_category,''),'unassigned')
END
WHERE staff_category = 'unassigned';

-- A newly recruited employee starts with a basic staff portal role. The Principal
-- assigns the employee's job category after recruitment using the guarded RPC.

CREATE OR REPLACE FUNCTION public.principal_assign_staff_category(p_staff_id UUID, p_category TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_target public.profiles%ROWTYPE; v_new_role TEXT;
BEGIN
  IF NOT public.has_role('principal') THEN RAISE EXCEPTION 'Principal permission required.'; END IF;
  IF p_category NOT IN ('teacher','cleaner','driver','librarian','laboratory_attendant','security','accountant','bursar','administrative_officer','student_admin','finance_admin') THEN
    RAISE EXCEPTION 'Select a valid staff category.';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND OR v_target.role IN ('student','super_admin','principal') THEN
    RAISE EXCEPTION 'Select an eligible employee.';
  END IF;
  IF v_target.employment_status <> 'active' OR NOT v_target.is_active THEN
    RAISE EXCEPTION 'Only active employees can be assigned a job category.';
  END IF;
  v_new_role := CASE
    WHEN p_category = 'teacher' THEN 'teacher'
    WHEN p_category = 'student_admin' THEN 'student_admin'
    WHEN p_category = 'finance_admin' THEN 'finance_admin'
    ELSE 'staff'
  END;
  PERFORM set_config('app.governance_action','on',true);
  UPDATE public.profiles SET staff_category = p_category, role = v_new_role,
    secondary_roles = ARRAY[]::text[], updated_at = now() WHERE id = p_staff_id;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'staff_category_assigned','profiles',p_staff_id::text,
    jsonb_build_object('staff_category',p_category,'application_role',v_new_role));
END;
$$;
REVOKE ALL ON FUNCTION public.principal_assign_staff_category(UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.principal_assign_staff_category(UUID,TEXT) TO authenticated;

-- Offline workflow: Finance records the salary first, then explicitly marks it
-- paid after an offline transaction. The employee acknowledges that record.
ALTER TABLE public.staff_salaries ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE public.staff_salaries ADD COLUMN IF NOT EXISTS paid_marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.staff_salaries DROP CONSTRAINT IF EXISTS staff_salaries_status_check;
ALTER TABLE public.staff_salaries ADD CONSTRAINT staff_salaries_status_check
  CHECK (status IN ('assigned','pending_acceptance','accepted','disputed'));
-- Existing pending/accepted/disputed records were entered as disbursements by the old UI.
UPDATE public.staff_salaries SET paid_at = COALESCE(paid_at, initiated_at),
  paid_marked_by = COALESCE(paid_marked_by, initiated_by)
WHERE status IN ('pending_acceptance','accepted','disputed') AND paid_at IS NULL;

DROP POLICY IF EXISTS "Staff and finance read salaries" ON public.staff_salaries;
DROP POLICY IF EXISTS "Finance and principal initiate salaries" ON public.staff_salaries;
DROP POLICY IF EXISTS "Finance and principal update salaries" ON public.staff_salaries;
DROP POLICY IF EXISTS "Staff accept own salary payment" ON public.staff_salaries;
CREATE POLICY "Staff and management read salaries" ON public.staff_salaries FOR SELECT TO authenticated USING (
  staff_id = auth.uid() OR public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
);
CREATE POLICY "Finance creates salary records" ON public.staff_salaries FOR INSERT TO authenticated WITH CHECK (
  public.has_role('finance_admin') AND initiated_by = auth.uid() AND status = 'assigned'
);
REVOKE UPDATE ON public.staff_salaries FROM authenticated;

CREATE OR REPLACE FUNCTION public.finance_mark_salary_paid(p_salary_id UUID, p_note TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_salary public.staff_salaries%ROWTYPE;
BEGIN
  IF NOT public.has_role('finance_admin') THEN RAISE EXCEPTION 'Finance Admin permission required.'; END IF;
  SELECT * INTO v_salary FROM public.staff_salaries WHERE id = p_salary_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Salary record not found.'; END IF;
  IF v_salary.status <> 'assigned' THEN RAISE EXCEPTION 'Only an assigned salary record can be marked paid.'; END IF;
  UPDATE public.staff_salaries SET status='pending_acceptance', paid_at=now(), paid_marked_by=auth.uid(),
    notes=CASE WHEN NULLIF(trim(p_note),'') IS NULL THEN notes ELSE concat_ws(E'\n',notes,trim(p_note)) END
  WHERE id=p_salary_id;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'salary_marked_paid_offline','staff_salaries',p_salary_id::text,
    jsonb_build_object('reference_number',v_salary.reference_number,'staff_id',v_salary.staff_id,'net_amount',v_salary.net_amount));
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_acknowledge_salary(p_salary_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_salary public.staff_salaries%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active=TRUE AND COALESCE(p.employment_status,'active')='active') THEN
    RAISE EXCEPTION 'An active employee account is required.';
  END IF;
  SELECT * INTO v_salary FROM public.staff_salaries WHERE id=p_salary_id AND staff_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Salary record not found for your account.'; END IF;
  IF v_salary.status <> 'pending_acceptance' OR v_salary.paid_at IS NULL THEN
    RAISE EXCEPTION 'This salary has not been marked paid by Finance Admin.';
  END IF;
  UPDATE public.staff_salaries SET status='accepted', accepted_at=now() WHERE id=p_salary_id;
  INSERT INTO public.audit_logs(user_id,action,entity,entity_id,details)
  VALUES(auth.uid(),'salary_receipt_acknowledged','staff_salaries',p_salary_id::text,
    jsonb_build_object('reference_number',v_salary.reference_number,'pay_month',v_salary.pay_month,'net_amount',v_salary.net_amount));
END;
$$;

REVOKE ALL ON FUNCTION public.finance_mark_salary_paid(UUID,TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_acknowledge_salary(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finance_mark_salary_paid(UUID,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_acknowledge_salary(UUID) TO authenticated;


-- Lightweight in-app staff communication. No email, SMS, or paid messaging API.
CREATE TABLE IF NOT EXISTS public.staff_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reply_to UUID REFERENCES public.staff_messages(id) ON DELETE SET NULL,
  subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 1 AND 160),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 5000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS staff_messages_sender_idx ON public.staff_messages(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS staff_messages_recipient_idx ON public.staff_messages(recipient_id, created_at DESC);
ALTER TABLE public.staff_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_messages FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.staff_messages FROM authenticated;
GRANT SELECT ON public.staff_messages TO authenticated;
DROP POLICY IF EXISTS "Staff messages visible to participants and management" ON public.staff_messages;
CREATE POLICY "Staff messages visible to participants and management" ON public.staff_messages
  FOR SELECT TO authenticated USING (
    sender_id = auth.uid() OR recipient_id = auth.uid() OR
    public.has_role('principal') OR public.has_role('super_admin')
  );
DROP POLICY IF EXISTS "Management sends staff messages and staff replies" ON public.staff_messages;
REVOKE INSERT ON public.staff_messages FROM authenticated;

CREATE OR REPLACE FUNCTION public.staff_send_message(
  p_recipient_id UUID, p_subject TEXT, p_body TEXT, p_reply_to UUID DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_parent public.staff_messages%ROWTYPE;
  v_message_id UUID;
  v_management BOOLEAN;
BEGIN
  SELECT * INTO v_actor FROM public.profiles WHERE id=auth.uid();
  IF NOT FOUND OR NOT v_actor.is_active OR COALESCE(v_actor.employment_status,'active') <> 'active' THEN
    RAISE EXCEPTION 'An active staff account is required to send messages.';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id=p_recipient_id;
  IF NOT FOUND OR NOT v_target.is_active OR COALESCE(v_target.employment_status,'active') <> 'active'
     OR v_target.role='student' OR v_target.id=auth.uid() THEN
    RAISE EXCEPTION 'Select an active employee or management contact.';
  END IF;
  IF v_actor.role = 'student' THEN RAISE EXCEPTION 'Student accounts cannot use staff messaging.'; END IF;
  v_management := public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin');
  IF NOT v_management THEN
    IF p_reply_to IS NULL THEN
      IF v_target.role NOT IN ('principal','finance_admin','super_admin') THEN
        RAISE EXCEPTION 'Staff may start conversations with school management.';
      END IF;
    ELSE
      SELECT * INTO v_parent FROM public.staff_messages WHERE id=p_reply_to;
      IF NOT FOUND OR v_parent.recipient_id <> auth.uid() OR v_parent.sender_id <> p_recipient_id THEN
        RAISE EXCEPTION 'You can only reply to a message sent to your account.';
      END IF;
    END IF;
  END IF;
  INSERT INTO public.staff_messages(sender_id,recipient_id,reply_to,subject,body)
  VALUES(auth.uid(),p_recipient_id,p_reply_to,trim(p_subject),trim(p_body))
  RETURNING id INTO v_message_id;
  RETURN v_message_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_send_message(UUID,TEXT,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_send_message(UUID,TEXT,TEXT,UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_get_management_contacts()
RETURNS TABLE(id UUID, full_name TEXT, role TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.role
  FROM public.profiles p
  WHERE p.role IN ('principal','finance_admin','super_admin')
    AND p.is_active = TRUE AND COALESCE(p.employment_status,'active')='active'
    AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id=auth.uid() AND actor.role <> 'student' AND actor.is_active=TRUE AND COALESCE(actor.employment_status,'active')='active')
  ORDER BY CASE p.role WHEN 'principal' THEN 1 WHEN 'finance_admin' THEN 2 ELSE 3 END, p.full_name;
$$;
REVOKE ALL ON FUNCTION public.staff_get_management_contacts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_get_management_contacts() TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_mark_message_read(p_message_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active=TRUE AND COALESCE(p.employment_status,'active')='active') THEN
    RAISE EXCEPTION 'An active staff account is required.';
  END IF;
  UPDATE public.staff_messages SET read_at=now()
  WHERE id=p_message_id AND recipient_id=auth.uid() AND read_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Message not found or already read.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_mark_message_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_mark_message_read(UUID) TO authenticated;

COMMIT;
