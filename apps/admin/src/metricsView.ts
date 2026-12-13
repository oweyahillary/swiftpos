/**
 * metricsView.ts — Observability Slice A2 (docs/SCOPE-OBSERVABILITY.md §4): the PURE data-shaping behind the
 * System page's live-metrics charts. The chart component (MetricsCharts.tsx) does only recharts; the logic
 * that decides a value's health, folds a fortnight of 10-minute samples into a smooth line, and finds each
 * till's current sync lag lives here, where the offline test drives it (tests/observability-metrics-view.test.mjs).
 *
 * The series come from GET /api/admin/metrics/series (routes/metricsAdmin.ts) as { ts, value, device_id }[].
 */

export interface SeriesPoint { ts: string; value: number; device_id: string | null }

export type Health = "good" | "warn" | "bad" | "none";

/** Theme-aligned colours for a health (kept here so the test and the component agree). */
export const HEALTH_COLOR: Record<Health, string> = {
  good: "#34e5a0",   // C.green
  warn: "#f59e0b",   // amber
  bad: "#ff5c6c",    // C.danger
  none: "#8ea0bd",   // C.muted
};

export interface MetricSpec {
  key: string;
  label: string;
  /** How a single value reads (already unit-aware). */
  format: (v: number) => string;
  /** 'area' = a continuous signal (latency, lag); 'bar' = a per-sample count (requests, errors). */
  kind: "area" | "bar";
  /** [goodMax, warnMax] in the metric's own unit: ≤good is green, ≤warn is amber, above is red. Omit = no health. */
  thresholds?: [number, number];
  /** A target line to draw on the chart (the SLI line), in the metric's own unit. */
  target?: number;
  /** One line on why this matters, for the tile's title attribute. */
  hint: string;
}

const ms = (v: number): string => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)} s` : `${Math.round(v)} ms`);
const secs = (v: number): string => {
  if (v < 90) return `${Math.round(v)} s`;
  if (v < 3600) return `${(v / 60).toFixed(1)} min`;
  if (v < 86_400) return `${(v / 3600).toFixed(1)} h`;
  return `${(v / 86_400).toFixed(1)} d`;
};
const count = (v: number): string => Math.round(v).toLocaleString();
const bytes = (v: number): string => {
  if (v >= 1 << 30) return `${(v / (1 << 30)).toFixed(2)} GB`;
  if (v >= 1 << 20) return `${(v / (1 << 20)).toFixed(0)} MB`;
  if (v >= 1 << 10) return `${(v / (1 << 10)).toFixed(0)} KB`;
  return `${Math.round(v)} B`;
};
const uptime = (v: number): string => {
  if (v < 3600) return `${Math.round(v / 60)} min`;
  if (v < 86_400) return `${(v / 3600).toFixed(1)} h`;
  return `${(v / 86_400).toFixed(1)} d`;
};
const pct = (v: number): string => `${Math.round(v)}%`;
const num = (v: number): string => (Math.round(v * 100) / 100).toLocaleString();

/**
 * The cloud-wide series the dashboard charts, in display order. The headline SLI (sync-lag p95) is first.
 * Thresholds track the watchdog's own overload rule (watchdogRules.ts: p95 5 s, loop lag 1 s, DB ping 4 s)
 * but trip amber earlier, so a trend is visible before it becomes an alert.
 */
export const METRIC_SPECS: readonly MetricSpec[] = [
  { key: "sync.lag_p95_seconds", label: "Sync lag (p95)", format: secs, kind: "area", thresholds: [60, 120], target: 60, hint: "The headline SLI: 95% of active POS devices are within this of the cloud. Target under 60 s." },
  { key: "server.p95_ms", label: "Answer time (p95)", format: ms, kind: "area", thresholds: [2000, 5000], target: 5000, hint: "95th-percentile server response time. The overload alert trips at 5 s." },
  { key: "server.loop_lag_ms", label: "Event-loop lag", format: ms, kind: "area", thresholds: [250, 1000], target: 1000, hint: "How long the server was blocked. The overload alert trips at 1 s." },
  { key: "server.db_ping_ms", label: "Database ping", format: ms, kind: "area", thresholds: [500, 4000], target: 4000, hint: "A round trip to Supabase. The overload alert trips at 4 s." },
  { key: "server.errors", label: "Errors / sample", format: count, kind: "bar", thresholds: [0, 3], hint: "5xx responses counted in the sample window (~10 min)." },
  { key: "server.requests", label: "Requests / sample", format: count, kind: "bar", hint: "Requests answered in the sample window (~10 min)." },
] as const;

/**
 * The server process's and the host's resources — what replaces the dead "Host hardware" gauges. The process
 * numbers (memory, heap, uptime) are exact on any host; the host numbers (load, memory share) are the machine on
 * the VPS and the shared instance on a managed host, so the panel says so rather than passing one off as the other.
 */
export const RESOURCE_SPECS: readonly MetricSpec[] = [
  { key: "server.rss_bytes", label: "Server memory (RSS)", format: bytes, kind: "area", hint: "The Node server process's resident memory — exact on any host." },
  { key: "server.heap_used_bytes", label: "Heap in use", format: bytes, kind: "area", hint: "The V8 heap the server process is using — exact on any host." },
  { key: "server.uptime_seconds", label: "Process uptime", format: uptime, kind: "area", hint: "How long the current server process has run; it resets to zero on every deploy or restart." },
  { key: "host.load1", label: "Host load (1 min)", format: num, kind: "area", hint: "The host's 1-minute load average. On the VPS this is the machine; on the managed host it reflects the shared instance." },
  { key: "host.mem_used_pct", label: "Host memory used", format: pct, kind: "area", thresholds: [75, 90], target: 90, hint: "Share of the host's RAM in use. On the VPS this is the machine; on the managed host it reflects the shared instance." },
] as const;

/** The metric key whose per-device points drive the fleet panel. */
export const FLEET_METRIC = "sync.lag_seconds";

const isFiniteNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The health of one value against a spec's thresholds. No thresholds, or a non-finite value → 'none'. */
export function healthOf(spec: Pick<MetricSpec, "thresholds">, value: number | null | undefined): Health {
  if (!spec.thresholds || !isFiniteNum(value)) return "none";
  const [good, warn] = spec.thresholds;
  if (value <= good) return "good";
  if (value <= warn) return "warn";
  return "bad";
}

/** The most recent value in a series (points need not be sorted), or null when empty. */
export function latestValue(points: readonly SeriesPoint[]): number | null {
  let best: SeriesPoint | null = null;
  for (const p of points) {
    if (!isFiniteNum(p.value)) continue;
    const t = Date.parse(p.ts);
    if (!Number.isFinite(t)) continue;
    if (!best || t >= Date.parse(best.ts)) best = p;
  }
  return best ? best.value : null;
}

export interface Bucket { t: number; v: number }

/**
 * Fold raw points into at most `buckets` equal time-buckets, averaging the values in each, so a fortnight of
 * 10-minute samples draws as a smooth line instead of 2 000 jagged points. Fewer points than buckets → each
 * point as its own bucket. Returns oldest→newest; empty in, empty out.
 */
export function bucketSeries(points: readonly SeriesPoint[], buckets = 160): Bucket[] {
  const clean = points
    .filter((p) => isFiniteNum(p.value) && Number.isFinite(Date.parse(p.ts)))
    .map((p) => ({ t: Date.parse(p.ts), v: p.value }))
    .sort((a, b) => a.t - b.t);
  if (clean.length <= buckets || buckets < 1) return clean;

  const min = clean[0].t;
  const max = clean[clean.length - 1].t;
  const span = max - min;
  if (span <= 0) return [{ t: min, v: clean.reduce((s, p) => s + p.v, 0) / clean.length }];

  const width = span / buckets;
  const sums = new Map<number, { sum: number; n: number; t: number }>();
  for (const p of clean) {
    const b = Math.min(buckets - 1, Math.floor((p.t - min) / width));
    const cur = sums.get(b) ?? { sum: 0, n: 0, t: min + (b + 0.5) * width };
    cur.sum += p.v; cur.n += 1;
    sums.set(b, cur);
  }
  return [...sums.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => ({ t: Math.round(c.t), v: c.sum / c.n }));
}

export interface DeviceLag { device_id: string; value: number; ts: string }

/**
 * The current sync lag of each device — its most recent per-device point — worst (highest lag) first.
 * Points with no device_id (the cloud-wide fleet p95) are ignored.
 */
export function latestByDevice(points: readonly SeriesPoint[]): DeviceLag[] {
  const byDevice = new Map<string, SeriesPoint>();
  for (const p of points) {
    if (!p.device_id || !isFiniteNum(p.value) || !Number.isFinite(Date.parse(p.ts))) continue;
    const seen = byDevice.get(p.device_id);
    if (!seen || Date.parse(p.ts) >= Date.parse(seen.ts)) byDevice.set(p.device_id, p);
  }
  return [...byDevice.values()]
    .map((p) => ({ device_id: p.device_id as string, value: p.value, ts: p.ts }))
    .sort((a, b) => b.value - a.value);
}
