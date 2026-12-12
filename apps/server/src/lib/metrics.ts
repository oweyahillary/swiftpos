/**
 * metrics.ts — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4), the I/O part.
 *
 * The watchdog calls sampleAndStore() once a run: it reads the active fleet's last-sync times, turns them
 * plus the load reading into rows (metricsSample.buildMetricRows — pure, tested), and inserts them into
 * public.metrics (migration 210). pruneMetrics() drops anything past the retention window. readSeries() is
 * what the admin System page's charts read (routes/metricsAdmin.ts).
 *
 * Nothing here throws into the watchdog loop — a metrics hiccup must never take down the alert run. Every
 * path logs and returns.
 */
import os from 'node:os';
import { supabase } from './supabase';
import { buildMetricRows, METRIC_KEYS, type LoadReading, type DeviceSync, type MetricRow, type ProcReading } from './metricsSample';
import { lapsedBusinessIds, desktopOnlyUnwatchedIds } from './cloudPlan';   // A581/A627: the same lock/licence exclusion the alert path uses

/** How long a sample is kept. 14 days is plenty for the System page's day/week charts and keeps the table small. */
export const RETAIN_DAYS = 14;

/** Only devices seen this recently count toward sync lag — a long-retired till at "lag = 3 months" is noise, not a signal. */
export const ACTIVE_WINDOW_DAYS = 2;

/** The table's rows, as the collector writes them. */
interface MetricInsert {
  ts: string;
  metric: string;
  value: number;
  business_id: string | null;
  device_id: string | null;
}

function toInsert(rows: readonly MetricRow[], ts: string): MetricInsert[] {
  return rows.map((r) => ({ ts, metric: r.metric, value: r.value, business_id: r.businessId, device_id: r.deviceId }));
}

/**
 * The server process's own resource use, plus the host's — read here (the I/O layer), passed to the pure
 * buildMetricRows. No Supabase call: process.* / os.* are in-process reads. The process numbers are exact on any
 * host; the host numbers are the machine on the VPS and the instance on a managed host (labelled as such on the
 * System page). os.loadavg() is [0,0,0] on platforms without a load average (Windows) — reported as null, not 0.
 */
export function readProcess(): ProcReading {
  try {
    const mem = process.memoryUsage();
    const total = os.totalmem();
    const free = os.freemem();
    const load1 = os.loadavg()[0];
    return {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      uptimeSeconds: process.uptime(),
      hostLoad1: Number.isFinite(load1) && load1 > 0 ? load1 : null,
      hostMemUsedPct: total > 0 ? ((total - free) / total) * 100 : null,
    };
  } catch {
    return { rssBytes: null, heapUsedBytes: null, uptimeSeconds: null, hostLoad1: null, hostMemUsedPct: null };
  }
}

/**
 * Read one watchdog run's worth of signals and store them. Never throws.
 * Returns the number of rows written (0 on any failure or an empty fleet with no load numbers).
 */
export async function sampleAndStore(load: LoadReading, now = Date.now()): Promise<number> {
  try {
    const activeSince = new Date(now - ACTIVE_WINDOW_DAYS * 86_400_000).toISOString();
    const { data, error } = await supabase
      .from('user_devices')
      .select('id, business_id, last_sync_at')
      .gte('last_seen_at', activeSince);
    if (error) console.error('[metrics] fleet read failed:', error.message);
    const devices: DeviceSync[] = (data ?? []).map((d: { id: string; business_id: string | null; last_sync_at: string | null }) => ({
      deviceId: String(d.id),
      businessId: d.business_id ?? null,
      lastSyncAt: d.last_sync_at ?? null,
    }));
    // A581/A627: a locked (lapsed-past-grace) or desktop-only/unlicensed business's POS is off the cloud on
    // purpose — the watchdog's sync-health check already leaves it out of alerts (watchdog.ts pos step), so the
    // headline p95 and per-POS panel must leave it out too, or one paused client reads as the whole fleet "7.7 d
    // behind". These helpers never throw (empty set on a read error → exclude nobody, the safe direction) and lean
    // on cloudPlan's 30-min memo that the alert path fills this same run, so they add no Supabase reads.
    const bizIds = [...new Set(devices.map((d) => d.businessId).filter((x): x is string => !!x))];
    const [lapsed, unwatched] = await Promise.all([lapsedBusinessIds(now, bizIds), desktopOnlyUnwatchedIds(now, bizIds)]);
    const excludeBusiness = new Set<string>([...lapsed, ...unwatched]);
    const rows = buildMetricRows(load, devices, now, excludeBusiness, readProcess());
    if (!rows.length) return 0;
    const { error: insErr } = await supabase.from('metrics').insert(toInsert(rows, new Date(now).toISOString()));
    if (insErr) { console.error('[metrics] insert failed:', insErr.message); return 0; }
    return rows.length;
  } catch (e) {
    console.error('[metrics] sample failed:', (e as Error).message);
    return 0;
  }
}

/** Drop samples older than `days`. Indexed on ts, so it is cheap even when it matches nothing. Never throws. */
export async function pruneMetrics(days = RETAIN_DAYS, now = Date.now()): Promise<void> {
  try {
    const cutoff = new Date(now - days * 86_400_000).toISOString();
    const { error } = await supabase.from('metrics').delete().lt('ts', cutoff);
    if (error) console.error('[metrics] prune failed:', error.message);
  } catch (e) {
    console.error('[metrics] prune failed:', (e as Error).message);
  }
}

export interface SeriesPoint { ts: string; value: number; device_id: string | null }

/** How many points one series read can return — a fortnight of 10-minute cloud samples is ~2 000; cap well above that. */
const SERIES_CAP = 6000;

/**
 * Read one metric over a window for charting, oldest→newest. `metric` must be one this slice writes
 * (allow-listed against METRIC_KEYS — a caller cannot probe arbitrary keys). Throws on a DB error so the
 * route can answer 503; returns [] for an unknown metric.
 */
export async function readSeries(
  metric: string,
  sinceISO: string,
  opts: { deviceId?: string | null; businessId?: string | null; limit?: number } = {},
): Promise<SeriesPoint[]> {
  if (!METRIC_KEYS.includes(metric)) return [];
  let q = supabase
    .from('metrics')
    .select('ts, value, device_id')
    .eq('metric', metric)
    .gte('ts', sinceISO)
    .order('ts', { ascending: true })
    .limit(Math.min(opts.limit ?? SERIES_CAP, SERIES_CAP));
  if (opts.deviceId) q = q.eq('device_id', opts.deviceId);
  // The per-device sync-lag rows carry business_id (metricsSample.ts), so the drill-down can read one client's lag.
  if (opts.businessId) q = q.eq('business_id', opts.businessId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as SeriesPoint[];
}
