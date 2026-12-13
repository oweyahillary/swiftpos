-- 212_ops_events_canary.sql — Observability Slice B: the checkout canary (.github/workflows/canary.yml) records its
-- result as an ops_event of kind 'canary' — a break, a recovery, or the every-15-minutes liveness heartbeat that lets
-- the admin portal's System page show "checked N min ago".
--
-- The kind CHECK (last set by 174_admin_alerts) listed only boot/deploy_check/vuln_scan/backup/uptime, so EVERY canary
-- event was refused by the database (23514) however the schema or the route was written. Add 'canary'.
--
-- Idempotent: it drops and re-adds the constraint with the full set, so a re-run is a no-op.

ALTER TABLE public.ops_events DROP CONSTRAINT IF EXISTS ops_events_kind_check;
ALTER TABLE public.ops_events ADD CONSTRAINT ops_events_kind_check
  CHECK (kind IN ('boot', 'deploy_check', 'vuln_scan', 'backup', 'uptime', 'canary'));

INSERT INTO public.schema_migrations (version, notes)
VALUES ('212_ops_events_canary', 'Observability Slice B: ops_events kind canary (the checkout canary heartbeat + break/recover transitions).')
ON CONFLICT (version) DO NOTHING;
