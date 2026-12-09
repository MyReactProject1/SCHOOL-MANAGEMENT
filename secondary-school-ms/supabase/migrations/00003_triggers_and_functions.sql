-- ============================================================================
-- 00003_triggers_and_functions.sql
-- Business Logic Triggers, Safeguards & Auth Profile Sync
-- ============================================================================

-- 1. Automatic Invoice & Receipt Update on Payment
CREATE OR REPLACE FUNCTION public.update_invoice_on_payment()
RETURNS TRIGGER AS $$
DECLARE
  v_total_paid NUMERIC(12,2);
  v_total_amount NUMERIC(12,2);
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.payments
  WHERE invoice_id = NEW.invoice_id;

  SELECT total_amount INTO v_total_amount
  FROM public.invoices
  WHERE id = NEW.invoice_id;

  IF v_total_paid > v_total_amount THEN
    RAISE EXCEPTION 'Payment exceeds remaining invoice balance';
  END IF;

  UPDATE public.invoices
  SET
    amount_paid = v_total_paid,
    status = CASE
      WHEN v_total_paid >= v_total_amount THEN 'paid'
      WHEN v_total_paid > 0 THEN 'partial'
      ELSE 'unpaid'
    END
  WHERE id = NEW.invoice_id;

  INSERT INTO public.receipts (payment_id, receipt_number, issued_by)
  VALUES (NEW.id, NEW.receipt_number, NEW.recorded_by)
  ON CONFLICT (payment_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_update_invoice_on_payment ON public.payments;
CREATE TRIGGER trg_update_invoice_on_payment
AFTER INSERT ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.update_invoice_on_payment();

-- 2. Immutable Payment Audit Trail
CREATE OR REPLACE FUNCTION public.prevent_payment_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Historical payment transactions cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_payment_mutation ON public.payments;
CREATE TRIGGER trg_prevent_payment_mutation
BEFORE UPDATE OR DELETE ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.prevent_payment_mutation();

-- 3. Single Active Session & Single Active Term Enforcement
CREATE OR REPLACE FUNCTION public.ensure_single_active_session()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_active = TRUE THEN
    UPDATE public.academic_sessions SET is_active = FALSE WHERE id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_single_active_session ON public.academic_sessions;
CREATE TRIGGER trg_single_active_session
BEFORE INSERT OR UPDATE ON public.academic_sessions
FOR EACH ROW
EXECUTE FUNCTION public.ensure_single_active_session();

CREATE OR REPLACE FUNCTION public.ensure_single_active_term()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_active = TRUE THEN
    UPDATE public.academic_terms SET is_active = FALSE WHERE id <> NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_single_active_term ON public.academic_terms;
CREATE TRIGGER trg_single_active_term
BEFORE INSERT OR UPDATE ON public.academic_terms
FOR EACH ROW
EXECUTE FUNCTION public.ensure_single_active_term();

-- 4. Prevent Principal Self-Suspension or Self-Demotion
CREATE OR REPLACE FUNCTION public.prevent_principal_self_lockout()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.id = auth.uid() AND OLD.role = 'principal' THEN
    RAISE EXCEPTION 'Principal cannot delete their own active account.';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.id = auth.uid() AND OLD.role = 'principal' THEN
    IF NEW.is_active = FALSE THEN
      RAISE EXCEPTION 'Principal cannot suspend their own active account.';
    END IF;
    IF NEW.role <> 'principal' THEN
      RAISE EXCEPTION 'Principal cannot demote their own role.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_principal_self_lockout ON public.profiles;
CREATE TRIGGER trg_prevent_principal_self_lockout
BEFORE UPDATE OR DELETE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_principal_self_lockout();

-- 5. Automatically Sync New Supabase Auth Users into public.profiles
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
  v_full_name TEXT;
  v_staff_id TEXT;
  v_admission_no TEXT;
  v_must_change BOOLEAN;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'teacher');
  IF v_role NOT IN ('principal', 'teacher', 'student_admin', 'finance_admin', 'student') THEN
    v_role := 'teacher';
  END IF;

  -- If no principal exists yet in profiles, allow first account to be principal if requested
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'principal') AND (NEW.raw_user_meta_data->>'role') = 'principal' THEN
    v_role := 'principal';
  END IF;

  v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
  v_staff_id := NULLIF(NEW.raw_user_meta_data->>'staff_id', '');
  v_admission_no := NULLIF(NEW.raw_user_meta_data->>'admission_number', '');
  v_must_change := COALESCE((NEW.raw_user_meta_data->>'must_change_password')::boolean, FALSE);

  INSERT INTO public.profiles (
    id, full_name, email, role, staff_id, admission_number, is_active, must_change_password
  )
  VALUES (
    NEW.id, v_full_name, NEW.email, v_role, v_staff_id, v_admission_no, TRUE, v_must_change
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email;

  -- Link student record if admission_number matches
  IF v_admission_no IS NOT NULL THEN
    UPDATE public.students
    SET profile_id = NEW.id
    WHERE admission_number = v_admission_no AND profile_id IS NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_auth_user();
