-- Migration 210 — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4): keep the signals the watchdog
-- already computes, as a TIME SERIES.
--
-- The cloud watchdog (apps/server/src/jobs/watchdog.ts) measures the server's load every ~10 minutes —
-- 95th-percentile answer time, event-loop delay, database ping, request and error counts — and then
-- DISCARDS the numbers after deciding a yes/no "overloaded" alert (watchdogRules.ts serverOverload). It
-- also knows each device's last sync but only as a binary "stale" rule. So there is no way to see latency
-- creeping up, an error-rate trend, or a till drifting from 2 min → 20 min → 2 h.
--
-- public.metrics is one row per sample: a metric key, its value, and (for a per-device series like sync
-- lag) which business/device it is about. Cloud-wide samples carry NULL business_id/device_id. The admin
-- portal's System page charts it (apps/admin); only the cloud's service role reads or writes it — RLS on,
-- no policy (the business dashboard never sees it), exactly like watchdog_alerts (migration 116).
--
-- Additive and idempotent.

CREATE TABLE IF NOT EXISTS public.metrics (
  id          bigint           GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ts          timestamptz      NOT NULL DEFAULT now(),
  metric      text             NOT NULL,   -- e.g. 'server.p95_ms', 'server.loop_lag_ms', 'server.db_ping_ms',
                                           -- 'server.requests', 'server.errors', 'sync.lag_seconds', 'sync.lag_p95_seconds'
  value       double precision NOT NULL,
  business_id uuid             REFERENCES public.businesses(id) ON DELETE CASCADE,   -- NULL = cloud-wide
  device_id   text,                                                                 -- per-device series; NULL otherwise
  labels      jsonb                                                                 -- optional extra dimensions
);

-- The chart read: one metric over a time window, newest first is not needed — charts want oldest→newest,
-- but the index serves both. The prune read is by ts alone.
CREATE INDEX IF NOT EXISTS metrics_metric_ts ON public.metrics (metric, ts);
CREATE INDEX IF NOT EXISTS metrics_ts        ON public.metrics (ts);

ALTER TABLE public.metrics ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.metrics IS
  '210: observability time series — the load/sync signals the cloud watchdog computes, kept for charting (service role only).';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('210_metrics', 'Observability Slice A: public.metrics time series for the watchdog load + sync-lag signals')
ON CONFLICT (version) DO NOTHING;
