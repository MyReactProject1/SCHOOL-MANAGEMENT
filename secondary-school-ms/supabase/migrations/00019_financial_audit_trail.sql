-- 00019: Immutable financial audit trail for manually/offline recorded transactions.
-- No bank, POS, payment gateway, email, webhook, or external API integration is created here.

CREATE TABLE IF NOT EXISTS public.financial_audit_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  entity TEXT NOT NULL,
  record_id TEXT,
  source TEXT NOT NULL DEFAULT 'offline_manual_entry',
  reason TEXT,
  before_data JSONB,
  after_data JSONB,
  transaction_id BIGINT NOT NULL DEFAULT txid_current(),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financial_audit_events_time ON public.financial_audit_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_financial_audit_events_entity ON public.financial_audit_events(entity, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_financial_audit_events_actor ON public.financial_audit_events(actor_id, occurred_at DESC);

ALTER TABLE public.financial_audit_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Finance roles read financial audit events" ON public.financial_audit_events;
CREATE POLICY "Finance roles read financial audit events"
  ON public.financial_audit_events FOR SELECT TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('principal') OR public.has_role('finance_admin'));
-- No client INSERT/UPDATE/DELETE policies: events are written only by the SECURITY DEFINER trigger.

CREATE OR REPLACE FUNCTION public.capture_financial_audit_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old JSONB;
  v_new JSONB;
  v_id TEXT;
  v_action TEXT;
  v_reason TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'INSERT';
    v_new := to_jsonb(NEW);
    v_id := COALESCE(v_new->>'id', v_new->>'reference_number');
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'UPDATE';
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_id := COALESCE(v_new->>'id', v_old->>'id', v_new->>'reference_number');
  ELSE
    v_action := 'DELETE';
    v_old := to_jsonb(OLD);
    v_id := COALESCE(v_old->>'id', v_old->>'reference_number');
  END IF;

  -- Never retain the one-time payment-code hash in the audit snapshot.
  IF TG_TABLE_NAME = 'fee_payment_codes' THEN
    v_old := CASE WHEN v_old IS NULL THEN NULL ELSE v_old - 'code_hash' END;
    v_new := CASE WHEN v_new IS NULL THEN NULL ELSE v_new - 'code_hash' END;
  END IF;

  v_reason := COALESCE(v_new->>'reason', v_new->>'notes', v_new->>'employment_status_reason', v_old->>'reason', v_old->>'notes', v_old->>'employment_status_reason');

  INSERT INTO public.financial_audit_events(
    actor_id, action, entity, record_id, source, reason, before_data, after_data
  ) VALUES (
    auth.uid(), v_action, TG_TABLE_NAME, v_id, 'offline_manual_entry', v_reason, v_old, v_new
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- All money-related changes are captured, including edits, status changes and deletions.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['fee_categories','fee_structures','invoices','payments','fee_payment_codes','staff_salaries','student_fee_access_locks']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_financial_audit_%I ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_financial_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.capture_financial_audit_event()',
      t, t
    );
  END LOOP;
END $$;

-- Audit events are append-only, even for privileged application roles.
CREATE OR REPLACE FUNCTION public.prevent_financial_audit_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Financial audit events are immutable and cannot be changed or deleted.';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_financial_audit_mutation ON public.financial_audit_events;
CREATE TRIGGER trg_prevent_financial_audit_mutation
BEFORE UPDATE OR DELETE ON public.financial_audit_events
FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_audit_mutation();

GRANT SELECT ON public.financial_audit_events TO authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.financial_audit_events FROM anon, authenticated;

COMMENT ON TABLE public.financial_audit_events IS
'Immutable record of manually entered/offline school finance changes. It does not connect to banks, POS terminals, payment gateways, or external APIs.';
