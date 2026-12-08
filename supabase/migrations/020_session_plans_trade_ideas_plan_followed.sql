-- ── Add trade_ideas and plan_followed to session_plans ──────────────────────
-- Existing RLS policies already cover the table; no policy changes needed.

ALTER TABLE public.session_plans
  ADD COLUMN IF NOT EXISTS trade_ideas  text,
  ADD COLUMN IF NOT EXISTS plan_followed text
    CHECK (plan_followed IN ('yes', 'partly', 'no'));
