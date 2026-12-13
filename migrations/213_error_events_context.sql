-- Migration 213 — Observability Slice C: release + affected-business context on the in-house error details.
--
-- 211 keeps one deduped row per 5xx fault (message/stack/path/method/status). Slice C's "done when" also wants, for
-- each fault, WHICH RELEASE it happened on and WHICH BUSINESSES it hit — so a super admin reading the System page can
-- tell a fault introduced by the last deploy from an old one, and a one-tenant glitch from a cloud-wide outage.
--
-- Kept in-house, exactly like 211 (NOT a third-party error service): a business id is an internal UUID, never customer
-- data; the release is the commit the server runs; no request body, header, token or query string is added here.
--
-- record_error_event (211) is left untouched — a signature change to a function already in the live snapshot has no
-- clean deploy-window path (check-schema-drift keys pending on the function NAME). Instead a small SECOND function,
-- record_error_context, enriches the row the server just upserted. The server calls it right after record_error_event,
-- best-effort, so a fault is still recorded even if this no-ops (e.g. before this migration is applied).
--
-- Additive and idempotent.

ALTER TABLE public.error_events
  ADD COLUMN IF NOT EXISTS first_release text,                            -- the commit when the fault was FIRST seen
  ADD COLUMN IF NOT EXISTS last_release  text,                            -- the commit at the most recent occurrence
  ADD COLUMN IF NOT EXISTS business_ids  jsonb NOT NULL DEFAULT '[]'::jsonb;  -- a capped, deduped set of affected business ids

-- Enrich an existing fault row with the running release and one affected business. Single statement, so two concurrent
-- calls for the same fingerprint serialise on the row (no lost append). The set is capped at 50 distinct ids — enough
-- to say "these tenants, and it is clearly cloud-wide" without a row growing without bound. A null/blank business (an
-- unauthenticated request) adds no id. SECURITY INVOKER (default) — service role only, like record_error_event.
CREATE OR REPLACE FUNCTION public.record_error_context(
  p_fingerprint text,
  p_release     text,
  p_business_id text,
  p_at          timestamptz DEFAULT now()
) RETURNS void
LANGUAGE sql
AS $$
  UPDATE public.error_events AS e SET
    first_release = COALESCE(e.first_release, p_release),
    last_release  = COALESCE(p_release, e.last_release),
    business_ids  = CASE
      WHEN p_business_id IS NULL OR p_business_id = ''        THEN e.business_ids
      WHEN e.business_ids @> to_jsonb(p_business_id)          THEN e.business_ids
      WHEN jsonb_array_length(e.business_ids) >= 50           THEN e.business_ids
      ELSE e.business_ids || to_jsonb(p_business_id)
    END
  WHERE e.fingerprint = p_fingerprint;
$$;

COMMENT ON FUNCTION public.record_error_context(text, text, text, timestamptz) IS
  '213: enrich an error_events row with the running release and affected business ids (in-house, service role only).';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('213_error_events_context', 'Observability Slice C: error_events.first_release/last_release/business_ids + record_error_context() enrich RPC')
ON CONFLICT (version) DO NOTHING;
