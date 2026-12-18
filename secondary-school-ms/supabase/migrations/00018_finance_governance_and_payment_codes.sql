-- 00018: School-wide finance oversight, controlled payment vouchers and fee holds.

CREATE TABLE IF NOT EXISTS public.fee_payment_codes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  code_hash TEXT NOT NULL UNIQUE,
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  payment_reference TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending_principal_approval'
    CHECK (status IN ('pending_principal_approval','approved','rejected','redeemed','expired')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  redeemed_at TIMESTAMPTZ,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fee_payment_codes_status ON public.fee_payment_codes(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fee_payment_codes_student ON public.fee_payment_codes(student_id, created_at DESC);
ALTER TABLE public.fee_payment_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Finance principal superadmin read payment codes" ON public.fee_payment_codes;
CREATE POLICY "Finance principal superadmin read payment codes" ON public.fee_payment_codes
  FOR SELECT TO authenticated USING (
    public.has_role('finance_admin') OR public.has_role('principal') OR public.has_role('super_admin')
    OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.student_fee_access_locks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  term_id UUID REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT 'Outstanding school fees',
  is_locked BOOLEAN NOT NULL DEFAULT TRUE,
  locked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  released_at TIMESTAMPTZ,
  UNIQUE(student_id, session_id, term_id)
);
ALTER TABLE public.student_fee_access_locks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Finance principal superadmin manage fee holds" ON public.student_fee_access_locks;
CREATE POLICY "Finance principal superadmin manage fee holds" ON public.student_fee_access_locks
  FOR ALL TO authenticated USING (
    public.has_role('finance_admin') OR public.has_role('principal') OR public.has_role('super_admin')
  ) WITH CHECK (
    public.has_role('finance_admin') OR public.has_role('principal') OR public.has_role('super_admin')
  );
DROP POLICY IF EXISTS "Students read own fee hold" ON public.student_fee_access_locks;
CREATE POLICY "Students read own fee hold" ON public.student_fee_access_locks
  FOR SELECT TO authenticated USING (
    student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
  );

-- A new fee item added to an existing class/session/term invoice updates every affected invoice.
CREATE OR REPLACE FUNCTION public.sync_new_fee_structure_to_invoices()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE fee_label TEXT;
BEGIN
  SELECT name INTO fee_label FROM public.fee_categories WHERE id = NEW.category_id;
  UPDATE public.invoices i
  SET line_items = (SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
        FROM jsonb_array_elements(COALESCE(i.line_items, '[]'::jsonb)) AS existing(value)
        WHERE COALESCE(value->>'name','') <> COALESCE(fee_label,'School Fee'))
        || jsonb_build_array(jsonb_build_object('name', fee_label, 'amount', NEW.amount)),
      total_amount = GREATEST(0, i.total_amount + NEW.amount),
      status = CASE WHEN i.amount_paid >= GREATEST(0, i.total_amount + NEW.amount) THEN 'paid'
                    WHEN i.amount_paid > 0 THEN 'partial' ELSE 'unpaid' END
  WHERE i.class_id = NEW.class_id AND i.session_id = NEW.session_id AND i.term_id = NEW.term_id;

  -- Also create the first invoice automatically for active students who have not yet been billed.
  INSERT INTO public.invoices(invoice_number, student_id, class_id, session_id, term_id, total_amount, amount_paid, status, line_items)
  SELECT 'INV-AUTO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
         st.id, NEW.class_id, NEW.session_id, NEW.term_id, NEW.amount, 0, 'unpaid',
         jsonb_build_array(jsonb_build_object('name', COALESCE(fee_label, 'School Fee'), 'amount', NEW.amount))
  FROM public.students st
  WHERE st.current_class_id = NEW.class_id AND st.status = 'active'
  ON CONFLICT (student_id, session_id, term_id) DO NOTHING;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_sync_new_fee_structure_to_invoices ON public.fee_structures;
CREATE TRIGGER trg_sync_new_fee_structure_to_invoices
AFTER INSERT ON public.fee_structures FOR EACH ROW EXECUTE FUNCTION public.sync_new_fee_structure_to_invoices();

-- Newly registered or reactivated students are billed from fee structures already configured for the active session.
CREATE OR REPLACE FUNCTION public.sync_student_to_active_fee_structures()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.current_class_id IS NOT NULL THEN
    WITH grouped_fees AS (
      SELECT fs.class_id, fs.session_id, fs.term_id, SUM(fs.amount) AS total_amount,
             jsonb_agg(jsonb_build_object('name', fc.name, 'amount', fs.amount) ORDER BY fc.name) AS line_items
      FROM public.fee_structures fs
      JOIN public.fee_categories fc ON fc.id = fs.category_id
      JOIN public.academic_sessions sess ON sess.id = fs.session_id AND sess.is_active = TRUE
      WHERE fs.class_id = NEW.current_class_id
      GROUP BY fs.class_id, fs.session_id, fs.term_id
    )
    INSERT INTO public.invoices(invoice_number, student_id, class_id, session_id, term_id, total_amount, amount_paid, status, line_items)
    SELECT 'INV-AUTO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
           NEW.id, gf.class_id, gf.session_id, gf.term_id, gf.total_amount, 0, 'unpaid', gf.line_items
    FROM grouped_fees gf
    ON CONFLICT (student_id, session_id, term_id) DO NOTHING;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_sync_student_to_active_fee_structures ON public.students;
CREATE TRIGGER trg_sync_student_to_active_fee_structures
AFTER INSERT OR UPDATE OF current_class_id, status ON public.students
FOR EACH ROW EXECUTE FUNCTION public.sync_student_to_active_fee_structures();

-- Backfill invoices for active students in the active session from the current fee structures.
WITH grouped_fees AS (
  SELECT fs.class_id, fs.session_id, fs.term_id, SUM(fs.amount) AS total_amount,
         jsonb_agg(jsonb_build_object('name', fc.name, 'amount', fs.amount) ORDER BY fc.name) AS line_items
  FROM public.fee_structures fs
  JOIN public.fee_categories fc ON fc.id = fs.category_id
  JOIN public.academic_sessions sess ON sess.id = fs.session_id AND sess.is_active = TRUE
  GROUP BY fs.class_id, fs.session_id, fs.term_id
)
INSERT INTO public.invoices(invoice_number, student_id, class_id, session_id, term_id, total_amount, amount_paid, status, line_items)
SELECT 'INV-AUTO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
       st.id, gf.class_id, gf.session_id, gf.term_id, gf.total_amount, 0, 'unpaid', gf.line_items
FROM grouped_fees gf
JOIN public.students st ON st.current_class_id = gf.class_id AND st.status = 'active'
ON CONFLICT (student_id, session_id, term_id) DO NOTHING;

-- Finance officer records the payment evidence and receives a one-time code.
-- The principal must approve the record before the student can redeem the code.
CREATE OR REPLACE FUNCTION public.finance_issue_student_payment_code(
  p_invoice_id UUID, p_amount NUMERIC, p_payment_method TEXT DEFAULT 'bank_transfer',
  p_reference TEXT DEFAULT NULL, p_notes TEXT DEFAULT NULL
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.invoices%ROWTYPE; v_code TEXT; v_hash TEXT; v_student_profile_id UUID;
BEGIN
  IF NOT public.has_role('finance_admin') THEN
    RAISE EXCEPTION 'Only an assigned Finance Officer can record a payment.';
  END IF;
  SELECT * INTO inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found.'; END IF;
  SELECT profile_id INTO v_student_profile_id FROM public.students WHERE id = inv.student_id;
  IF v_student_profile_id IS NULL THEN RAISE EXCEPTION 'This student does not yet have an active portal account linked to the student profile.'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > (inv.total_amount - inv.amount_paid - COALESCE((SELECT SUM(amount) FROM public.fee_payment_codes WHERE invoice_id = inv.id AND status IN ('pending_principal_approval','approved') AND expires_at > NOW()), 0)) THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero and cannot exceed the outstanding balance.';
  END IF;
  LOOP
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    v_hash := md5(v_code);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.fee_payment_codes WHERE code_hash = v_hash);
  END LOOP;
  INSERT INTO public.fee_payment_codes(invoice_id, student_id, amount, code_hash, payment_method, payment_reference, notes, created_by)
  VALUES (inv.id, inv.student_id, p_amount, v_hash, COALESCE(NULLIF(p_payment_method,''),'bank_transfer'), NULLIF(p_reference,''), NULLIF(p_notes,''), auth.uid());

  -- Deliver the one-time code to the student's private in-app mailbox.
  INSERT INTO public.staff_messages(sender_id, recipient_id, subject, body)
  VALUES (auth.uid(), v_student_profile_id, 'School fee payment verification code',
    'The Finance Office has recorded a payment of ' || p_amount::TEXT || ' for invoice ' || inv.invoice_number || E'.\n\nYour one-time payment code is: ' || v_code || E'.\n\nThe Principal must approve the payment record before the code can be redeemed. Once approved, open Fees & Receipts on your Student Dashboard and enter this code. Do not share this code with anyone else.');
  RETURN v_code;
END; $$;

CREATE OR REPLACE FUNCTION public.principal_review_student_payment_code(p_code_id UUID, p_approve BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role('principal') THEN RAISE EXCEPTION 'Only the Principal can approve or reject payment records.'; END IF;
  UPDATE public.fee_payment_codes
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      approved_by = auth.uid(), approved_at = NOW(), notes = COALESCE(NULLIF(p_reason,''), notes)
  WHERE id = p_code_id AND status = 'pending_principal_approval';
  IF NOT FOUND THEN RAISE EXCEPTION 'This payment request is no longer awaiting approval.'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.student_redeem_payment_code(p_code TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_record public.fee_payment_codes%ROWTYPE; v_invoice public.invoices%ROWTYPE; v_student_id UUID; v_payment_id UUID; v_receipt TEXT;
BEGIN
  SELECT id INTO v_student_id FROM public.students WHERE profile_id = auth.uid() LIMIT 1;
  IF v_student_id IS NULL THEN RAISE EXCEPTION 'Student profile not found.'; END IF;
  SELECT * INTO v_record FROM public.fee_payment_codes
  WHERE code_hash = md5(upper(trim(p_code))) AND student_id = v_student_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid payment code for this student.'; END IF;
  IF v_record.status <> 'approved' THEN RAISE EXCEPTION 'This code has not been approved by the Principal or has already been used.'; END IF;
  IF v_record.expires_at < NOW() THEN
    UPDATE public.fee_payment_codes SET status = 'expired' WHERE id = v_record.id;
    RAISE EXCEPTION 'This payment code has expired. Contact the Finance Office.';
  END IF;
  SELECT * INTO v_invoice FROM public.invoices WHERE id = v_record.invoice_id FOR UPDATE;
  IF NOT FOUND OR v_record.amount > (v_invoice.total_amount - v_invoice.amount_paid) THEN
    RAISE EXCEPTION 'The invoice balance has changed. Contact the Finance Office for a replacement code.';
  END IF;
  v_receipt := 'RCT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  INSERT INTO public.payments(receipt_number, invoice_id, student_id, amount, payment_method, reference, notes, recorded_by)
  VALUES (v_receipt, v_record.invoice_id, v_record.student_id, v_record.amount, v_record.payment_method,
          v_record.payment_reference, 'Verified by one-time student payment code.', v_record.created_by)
  RETURNING id INTO v_payment_id;
  UPDATE public.invoices SET amount_paid = amount_paid + v_record.amount,
    status = CASE WHEN amount_paid + v_record.amount >= total_amount THEN 'paid' ELSE 'partial' END
  WHERE id = v_record.invoice_id;
  UPDATE public.fee_payment_codes SET status = 'redeemed', redeemed_at = NOW(), payment_id = v_payment_id WHERE id = v_record.id;
  UPDATE public.student_fee_access_locks SET is_locked = FALSE, released_at = NOW()
  WHERE student_id = v_student_id AND is_locked = TRUE
    AND NOT EXISTS (SELECT 1 FROM public.invoices i WHERE i.student_id = v_student_id AND i.session_id = student_fee_access_locks.session_id
      AND i.term_id = student_fee_access_locks.term_id AND i.amount_paid < i.total_amount);
  RETURN v_payment_id;
END; $$;

CREATE OR REPLACE FUNCTION public.finance_lock_students_with_outstanding_fees(p_session_id UUID, p_term_id UUID, p_reason TEXT DEFAULT 'Outstanding school fees')
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INTEGER;
BEGIN
  IF NOT (public.has_role('finance_admin') OR public.has_role('super_admin')) THEN RAISE EXCEPTION 'Only Finance or Super Admin can apply fee holds.'; END IF;
  INSERT INTO public.student_fee_access_locks(student_id, session_id, term_id, reason, is_locked, locked_by, locked_at)
  SELECT DISTINCT i.student_id, p_session_id, p_term_id, COALESCE(NULLIF(p_reason,''),'Outstanding school fees'), TRUE, auth.uid(), NOW()
  FROM public.invoices i WHERE i.session_id = p_session_id AND i.term_id = p_term_id AND i.amount_paid < i.total_amount
    AND NOT EXISTS (
      SELECT 1 FROM public.fee_payment_codes c
      WHERE c.invoice_id = i.id AND c.status IN ('pending_principal_approval','approved') AND c.expires_at > NOW()
    )
  ON CONFLICT (student_id, session_id, term_id) DO UPDATE SET is_locked = TRUE, reason = EXCLUDED.reason,
    locked_by = auth.uid(), locked_at = NOW(), released_by = NULL, released_at = NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.finance_release_student_fee_hold(p_student_id UUID, p_session_id UUID, p_term_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role('finance_admin') OR public.has_role('super_admin')) THEN RAISE EXCEPTION 'Only Finance or Super Admin can release fee holds.'; END IF;
  UPDATE public.student_fee_access_locks SET is_locked = FALSE, released_by = auth.uid(), released_at = NOW()
  WHERE student_id = p_student_id AND session_id = p_session_id AND term_id = p_term_id;
END; $$;

REVOKE ALL ON FUNCTION public.finance_issue_student_payment_code(UUID, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.principal_review_student_payment_code(UUID, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.student_redeem_payment_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_lock_students_with_outstanding_fees(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_release_student_fee_hold(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finance_issue_student_payment_code(UUID, NUMERIC, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.principal_review_student_payment_code(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_redeem_payment_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_lock_students_with_outstanding_fees(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_release_student_fee_hold(UUID, UUID, UUID) TO authenticated;

-- Reconcile legacy payment rows into invoice balances before the new verified-code workflow is used.
UPDATE public.invoices i SET amount_paid = COALESCE(p.total_paid, 0),
  status = CASE WHEN COALESCE(p.total_paid, 0) >= i.total_amount THEN 'paid'
                WHEN COALESCE(p.total_paid, 0) > 0 THEN 'partial' ELSE 'unpaid' END
FROM (SELECT invoice_id, SUM(amount) AS total_paid FROM public.payments GROUP BY invoice_id) p
WHERE p.invoice_id = i.id;

-- Super Admin gets read-only institution-wide finance visibility; finance and principal retain operational access.
DROP POLICY IF EXISTS "Finance manage invoices" ON public.invoices;
CREATE POLICY "Finance manage invoices" ON public.invoices FOR ALL USING (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
) WITH CHECK (public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin'));
DROP POLICY IF EXISTS "Read invoices" ON public.invoices;
CREATE POLICY "Read invoices" ON public.invoices FOR SELECT USING (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Read payments" ON public.payments;
CREATE POLICY "Read payments" ON public.payments FOR SELECT USING (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
  OR student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
);
DROP POLICY IF EXISTS "Finance insert payments" ON public.payments;
CREATE POLICY "Finance insert payments" ON public.payments FOR INSERT WITH CHECK (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
);
DROP POLICY IF EXISTS "Finance manage fee structures" ON public.fee_structures;
CREATE POLICY "Finance manage fee structures" ON public.fee_structures FOR ALL USING (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
) WITH CHECK (public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin'));
DROP POLICY IF EXISTS "Finance manage fee categories" ON public.fee_categories;
CREATE POLICY "Finance manage fee categories" ON public.fee_categories FOR ALL USING (
  public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
) WITH CHECK (public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin'));

-- Include the institutional owner in read-only student and payroll analysis.
DROP POLICY IF EXISTS "Staff read assigned students" ON public.students;
CREATE POLICY "Staff read assigned students" ON public.students FOR SELECT TO authenticated USING (
  public.has_role('super_admin') OR public.has_role('principal') OR public.has_role('student_admin')
  OR public.has_role('finance_admin') OR profile_id = auth.uid()
  OR (public.has_role('teacher') AND (
    EXISTS (SELECT 1 FROM public.form_master_assignments fma JOIN public.academic_sessions sess ON sess.id = fma.session_id
      WHERE fma.teacher_id = auth.uid() AND fma.class_id = students.current_class_id AND sess.is_active = TRUE)
    OR EXISTS (SELECT 1 FROM public.teacher_subject_assignments tsa JOIN public.academic_sessions sess ON sess.id = tsa.session_id
      WHERE tsa.teacher_id = auth.uid() AND tsa.class_id = students.current_class_id AND sess.is_active = TRUE)
  ))
);
DROP POLICY IF EXISTS "Staff and finance read salaries" ON public.staff_salaries;
CREATE POLICY "Staff and finance read salaries" ON public.staff_salaries FOR SELECT USING (
  staff_id = auth.uid() OR public.has_role('principal') OR public.has_role('finance_admin') OR public.has_role('super_admin')
);
