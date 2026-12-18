-- Private email-style messaging for every active school account.
-- Participants only can read a message; admin accounts do not receive blanket access.
ALTER TABLE public.staff_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff messages visible to participants and management" ON public.staff_messages;
DROP POLICY IF EXISTS "Message participants can read their messages" ON public.staff_messages;
CREATE POLICY "Message participants can read their messages" ON public.staff_messages
  FOR SELECT TO authenticated USING (sender_id = auth.uid() OR recipient_id = auth.uid());

CREATE OR REPLACE FUNCTION public.staff_send_message(
  p_recipient_id UUID, p_subject TEXT, p_body TEXT, p_reply_to UUID DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_parent public.staff_messages%ROWTYPE;
  v_message_id UUID;
BEGIN
  SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR NOT v_actor.is_active OR COALESCE(v_actor.employment_status,'active') <> 'active' THEN
    RAISE EXCEPTION 'An active school account is required to send messages.';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_recipient_id;
  IF NOT FOUND OR NOT v_target.is_active OR COALESCE(v_target.employment_status,'active') <> 'active' OR v_target.id = auth.uid() THEN
    RAISE EXCEPTION 'Choose another active school account.';
  END IF;
  IF length(trim(COALESCE(p_subject,''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Subject must be between 1 and 160 characters.'; END IF;
  IF length(trim(COALESCE(p_body,''))) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Message must be between 1 and 5000 characters.'; END IF;
  IF p_reply_to IS NOT NULL THEN
    SELECT * INTO v_parent FROM public.staff_messages WHERE id = p_reply_to;
    IF NOT FOUND OR NOT (v_parent.sender_id = auth.uid() AND v_parent.recipient_id = p_recipient_id)
       AND NOT (v_parent.recipient_id = auth.uid() AND v_parent.sender_id = p_recipient_id) THEN
      RAISE EXCEPTION 'You can only reply within an existing conversation between these two accounts.';
    END IF;
  END IF;
  INSERT INTO public.staff_messages(sender_id, recipient_id, reply_to, subject, body)
  VALUES(auth.uid(), p_recipient_id, p_reply_to, trim(p_subject), trim(p_body))
  RETURNING id INTO v_message_id;
  RETURN v_message_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_send_message(UUID,TEXT,TEXT,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_send_message(UUID,TEXT,TEXT,UUID) TO authenticated;

-- A deliberately limited contact directory: only active school account identities.
DROP FUNCTION IF EXISTS public.staff_get_management_contacts();
CREATE FUNCTION public.staff_get_management_contacts()
RETURNS TABLE(id UUID, full_name TEXT, role TEXT, staff_id TEXT, admission_number TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.role, p.staff_id, p.admission_number
  FROM public.profiles p
  JOIN public.profiles actor ON actor.id = auth.uid()
  WHERE p.id <> auth.uid() AND p.is_active = TRUE
    AND COALESCE(p.employment_status,'active') = 'active'
    AND actor.is_active = TRUE AND COALESCE(actor.employment_status,'active') = 'active'
  ORDER BY p.full_name;
$$;
REVOKE ALL ON FUNCTION public.staff_get_management_contacts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_get_management_contacts() TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_mark_message_read(p_message_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.is_active=TRUE AND COALESCE(p.employment_status,'active')='active') THEN
    RAISE EXCEPTION 'An active school account is required.';
  END IF;
  UPDATE public.staff_messages SET read_at=now()
  WHERE id=p_message_id AND recipient_id=auth.uid() AND read_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_mark_message_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_mark_message_read(UUID) TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='staff_messages') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_messages;
  END IF;
END $$;
