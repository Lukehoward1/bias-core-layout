-- Tracks per-user saved guides/tips so bookmarks sync across devices.
-- Rows are written directly by the authenticated user via RLS policies;
-- no trigger or service-role enrichment needed.

CREATE TABLE IF NOT EXISTS public.saved_guides (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content_type text        NOT NULL CHECK (content_type IN ('article', 'tip')),
  content_id   text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, content_type, content_id)
);

CREATE INDEX IF NOT EXISTS saved_guides_user_idx
  ON public.saved_guides (user_id);

ALTER TABLE public.saved_guides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can view own saved guides"
  ON public.saved_guides
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "users can save guides"
  ON public.saved_guides
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users can unsave guides"
  ON public.saved_guides
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

GRANT ALL ON public.saved_guides TO service_role;
GRANT SELECT, INSERT, DELETE ON public.saved_guides TO authenticated;
