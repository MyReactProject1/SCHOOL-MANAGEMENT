-- Official school document register. Printing/PDF export is handled by the browser; no paid API.
CREATE TABLE IF NOT EXISTS public.school_documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_type TEXT NOT NULL,
  title TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_role TEXT,
  reference_number TEXT NOT NULL UNIQUE,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  content TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_school_documents_created_at ON public.school_documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_school_documents_recipient ON public.school_documents(recipient_name);
ALTER TABLE public.school_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "School management manage official documents" ON public.school_documents;
CREATE POLICY "School management manage official documents" ON public.school_documents
  FOR ALL USING (public.has_role('principal') OR public.has_role('super_admin'))
  WITH CHECK (public.has_role('principal') OR public.has_role('super_admin'));
