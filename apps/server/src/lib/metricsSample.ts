/**
 * metricsSample.ts — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4), the PURE part.
 *
 * Turn one watchdog reading — the load sample it already computes (watchdogRules.ts LoadSample) plus the
 * fleet's last-sync times — into the rows to store in public.metrics (migration 210). No I/O, no clock of
 * its own (the caller passes `now`), no imports: a plain function the offline test drives directly.
 *
 * Two families of row:
 *   • cloud-wide server load — one row each for request count, p95 answer time, event-loop delay, DB ping,
 *     and the 5xx error count (business_id/device_id NULL);
 *   • sync lag — one row per active device (seconds since its last sync), plus a single cloud-wide
 *     95th-percentile across the fleet, the headline SLI (SCOPE §3: p95 sync lag < 60 s while online).
 *
 * A value that is null/NaN/±∞ is simply left out — a gap in a chart is honest; a 0 or a NaN is a lie.
 */

/** The server-load reading, exactly watchdogRules.ts `LoadSample` plus the 5xx count this window. */
export interface LoadReading {
  requests: number;
  p95Ms: number | null;
  loopLagMs: number | null;
  dbPingMs: number | null;
  errors: number;
}

/**
 * The server process's own resource use, and the host's, at the moment of the sample. The caller (metrics.ts)
 * reads it from `process.*` / `os.*` just before storing — gathered there, not here, so this stays pure.
 *
 * The process numbers (RSS, heap, uptime) are EXACT on any host — it is this Node process, measured from inside.
 * The host numbers (1-minute load, memory-used share) are the machine on the coming VPS; on a managed container
 * host they reflect the instance, not a dedicated box — so they are labelled "host" and the System page says as
 * much. A value the platform does not expose (load average is 0 on Windows) comes in as null and makes no row.
 */
export interface ProcReading {
  rssBytes: number | null;
  heapUsedBytes: number | null;
  uptimeSeconds: number | null;
  hostLoad1: number | null;
  hostMemUsedPct: number | null;
}

/** One active device and when it last synced, as read from public.user_devices. */
export interface DeviceSync {
  /** The device row id (user_devices.id), kept as text — the series key for a per-device chart. */
  deviceId: string;
  /** The device's business, so a chart can scope to one client. */
  businessId: string | null;
  /** ISO timestamp of the device's last successful sync, or null if it has never synced. */
  lastSyncAt: string | null;
}

/** One row for public.metrics. business_id/device_id null = a cloud-wide sample. */
export interface MetricRow {
  metric: string;
  value: number;
  businessId: string | null;
  deviceId: string | null;
}

/** The metric keys this slice writes. Kept here so the collector, the read API and the test agree on the spelling. */
export const METRIC = {
  requests: 'server.requests',
  p95Ms: 'server.p95_ms',
  loopLagMs: 'server.loop_lag_ms',
  dbPingMs: 'server.db_ping_ms',
  errors: 'server.errors',
  syncLagSeconds: 'sync.lag_seconds',
  syncLagP95Seconds: 'sync.lag_p95_seconds',
  // Server & host resources — the panel that replaces the dead "Host hardware" gauges (always exact for the
  // process; host-level and honest about it for the last two).
  rssBytes: 'server.rss_bytes',
  heapUsedBytes: 'server.heap_used_bytes',
  uptimeSeconds: 'server.uptime_seconds',
  hostLoad1: 'host.load1',
  hostMemUsedPct: 'host.mem_used_pct',
} as const;

/** Every key this slice produces — the read API allow-lists against it so a caller cannot probe arbitrary strings. */
export const METRIC_KEYS: readonly string[] = Object.values(METRIC);

const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * The 95th percentile of an ASCENDING-sorted list — the exact index watchdogCounters.requestLoad uses, so the
 * sync-lag p95 and the request-latency p95 are computed the same way. Empty list → null.
 */
export function p95(sortedAsc: number[]): number | null {
  if (!sortedAsc.length) return null;
  return sortedAsc[Math.min(sortedAsc.length - 1, Math.ceil(sortedAsc.length * 0.95) - 1)];
}

/**
 * Build the public.metrics rows for one watchdog run. Pure: same inputs → same rows.
 *
 * `excludeBusiness` is the set of businesses whose devices must NOT count toward sync lag — a locked
 * (lapsed-past-grace) or desktop-only / unlicensed client is off the cloud on purpose, not "behind", so
 * counting it would drag the headline p95 (and surface in the per-POS panel) for a client we deliberately
 * do not alert on. It is the SAME exclusion the watchdog's sync-health check applies (A581/A627); the caller
 * (metrics.ts) computes it from cloudPlan's lapsed/unwatched helpers so the chart and the alert agree.
 */
export function buildMetricRows(
  load: LoadReading,
  devices: readonly DeviceSync[],
  now: number,
  excludeBusiness: ReadonlySet<string> = new Set(),
  proc: ProcReading | null = null,
): MetricRow[] {
  const rows: MetricRow[] = [];
  const cloud = (metric: string, value: number | null | undefined): void => {
    if (finite(value)) rows.push({ metric, value, businessId: null, deviceId: null });
  };

  cloud(METRIC.requests, load.requests);
  cloud(METRIC.p95Ms, load.p95Ms);
  cloud(METRIC.loopLagMs, load.loopLagMs);
  cloud(METRIC.dbPingMs, load.dbPingMs);
  cloud(METRIC.errors, load.errors);

  // The server process's and the host's resources, cloud-wide (business_id/device_id NULL). A null value — a
  // metric the platform does not expose — simply makes no row, exactly like a null load value above.
  if (proc) {
    cloud(METRIC.rssBytes, proc.rssBytes);
    cloud(METRIC.heapUsedBytes, proc.heapUsedBytes);
    cloud(METRIC.uptimeSeconds, proc.uptimeSeconds);
    cloud(METRIC.hostLoad1, proc.hostLoad1);
    cloud(METRIC.hostMemUsedPct, proc.hostMemUsedPct);
  }

  const lags: number[] = [];
  for (const d of devices) {
    if (!d.deviceId || !d.lastSyncAt) continue;
    if (d.businessId && excludeBusiness.has(d.businessId)) continue;   // locked / unlicensed: off the cloud on purpose
    const t = Date.parse(d.lastSyncAt);
    if (!Number.isFinite(t)) continue;
    const lag = Math.max(0, Math.round((now - t) / 1000));
    lags.push(lag);
    rows.push({ metric: METRIC.syncLagSeconds, value: lag, businessId: d.businessId ?? null, deviceId: d.deviceId });
  }
  const fleet = p95(lags.slice().sort((a, b) => a - b));
  if (fleet !== null) rows.push({ metric: METRIC.syncLagP95Seconds, value: fleet, businessId: null, deviceId: null });

  return rows;
}
