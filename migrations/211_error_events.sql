-- Migration 211 — in-house error details (docs/SCOPE-OBSERVABILITY.md): keep the real 5xx faults, deduped.
--
-- The cloud already counts 5xx responses for the burst alert and keeps the five newest paths in memory
-- (apps/server/src/lib/watchdogCounters.ts) — enough to know something is failing, not enough to know WHAT, and
-- gone on every restart. public.error_events keeps one row PER FAULT, keyed by a fingerprint (method + folded path
-- + status + folded message, computed in apps/server/src/lib/errorEventsCore.ts), counting up on each repeat so a
-- single failing route cannot flood the table.
--
-- PRIVACY — why this lives in our own database and not a third-party error service: a row holds only the message,
-- a truncated stack, the path (its query dropped), the method and the status. Never a request body, header, token,
-- cookie or query string. Only the cloud's service role reads or writes it — RLS on, no policy (the business
-- dashboard never sees it), exactly like watchdog_alerts (116) and metrics (210).
--
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS public.error_events (
  fingerprint text        PRIMARY KEY,                 -- stable hash of method + folded path + status + folded message
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  count       bigint      NOT NULL DEFAULT 1,
  message     text        NOT NULL,                    -- a sample message (truncated by the server)
  stack       text,                                    -- a truncated stack; never request data
  path        text,                                    -- the request path, WITHOUT its query string
  method      text,
  status      integer
);

-- The panel reads most-recently-seen first; the prune reads by last_seen.
CREATE INDEX IF NOT EXISTS error_events_last_seen ON public.error_events (last_seen DESC);

ALTER TABLE public.error_events ENABLE ROW LEVEL SECURITY;

-- Atomic upsert-increment: the Supabase client cannot express `count = count + 1` through .upsert(), so the server
-- calls this. SECURITY INVOKER (the default) — so only a role that bypasses RLS (the service role) can write; anon
-- or authenticated hitting it would run into the no-policy RLS and be refused.
CREATE OR REPLACE FUNCTION public.record_error_event(
  p_fingerprint text,
  p_message     text,
  p_stack       text,
  p_path        text,
  p_method      text,
  p_status      integer,
  p_at          timestamptz DEFAULT now()
) RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO public.error_events AS e (fingerprint, first_seen, last_seen, count, message, stack, path, method, status)
  VALUES (p_fingerprint, p_at, p_at, 1, p_message, p_stack, p_path, p_method, p_status)
  ON CONFLICT (fingerprint) DO UPDATE SET
    count     = e.count + 1,
    last_seen = EXCLUDED.last_seen,
    message   = EXCLUDED.message,
    stack     = COALESCE(EXCLUDED.stack, e.stack),
    path      = COALESCE(EXCLUDED.path, e.path),
    method    = COALESCE(EXCLUDED.method, e.method),
    status    = COALESCE(EXCLUDED.status, e.status);
$$;

COMMENT ON TABLE public.error_events IS
  '211: in-house error details — deduped 5xx faults (message/stack/path/method/status only), service role only.';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('211_error_events', 'In-house error details: public.error_events + record_error_event() upsert-increment RPC')
ON CONFLICT (version) DO NOTHING;
