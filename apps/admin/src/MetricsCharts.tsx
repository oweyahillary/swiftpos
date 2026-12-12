/**
 * MetricsCharts — Observability Slice A2 (docs/SCOPE-OBSERVABILITY.md §4): the System page's live-metrics
 * dashboard. The watchdog stores a sample every ~10 min (public.metrics, migration 210); this reads the
 * series (GET /api/admin/metrics/series) and draws them — the headline sync-lag SLI, server health over time,
 * each till's current lag, and the server/host resources (process memory, uptime and host load).
 *
 * All data shaping is in metricsView.ts (pure, tested); this file is only recharts + the dark glass theme.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from "recharts";
import { C, S } from "./theme";
import {
  METRIC_SPECS, RESOURCE_SPECS, FLEET_METRIC, HEALTH_COLOR, bucketSeries, latestValue, latestByDevice, healthOf,
  type SeriesPoint, type MetricSpec,
} from "./metricsView";

type Req = (method: string, path: string, body?: unknown) => Promise<any>;

const RANGES = [["6", "6 h"], ["24", "24 h"], ["168", "7 d"], ["336", "14 d"]] as const;
const axisTick = { fill: C.muted, fontSize: 10 } as const;
const mono = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12 } as const;
const gid = (key: string) => "mg-" + key.replace(/[^a-z0-9]/gi, "-");
const shortDevice = (id: string) => (id.length > 10 ? id.slice(0, 8) + "…" : id);
const colourFor = (spec: MetricSpec, v: number | null) => {
  const h = healthOf(spec, v);
  return h === "none" ? C.accent : HEALTH_COLOR[h];
};

const axisTimeFmt = (hours: number) => (t: number) => {
  const d = new Date(t);
  if (!Number.isFinite(d.getTime())) return "";
  return hours <= 24
    ? d.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-KE", { day: "2-digit", month: "2-digit" });
};
const fullTimeFmt = (t: number) => new Date(t).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });

/** A clean dark-glass tooltip shared by every chart — the value in its health colour, then the metric and the moment.
 *  Replaces recharts' default white box (unreadable on this theme) and its heavy grey cursor. */
function ChartTooltip({ active, payload, label, spec }: {
  active?: boolean; payload?: Array<{ value?: number | string }>; label?: number | string; spec: MetricSpec;
}) {
  if (!active || !payload?.length) return null;
  const raw = payload[0]?.value;
  const v = typeof raw === "number" ? raw : Number(raw);
  const has = Number.isFinite(v);
  const col = colourFor(spec, has ? v : null);
  const t = Number(label);
  return (
    <div style={{
      background: "rgba(8,13,24,0.94)", backdropFilter: "blur(10px) saturate(140%)", WebkitBackdropFilter: "blur(10px) saturate(140%)",
      border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 11px", boxShadow: "0 10px 28px rgba(2,6,16,0.55)", pointerEvents: "none",
    }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: col, fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>{has ? spec.format(v) : "—"}</div>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{spec.label}</div>
      {Number.isFinite(t) && <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{fullTimeFmt(t)}</div>}
    </div>
  );
}

/** A current-value KPI with a sparkline; the SLI tile is emphasised. */
function StatTile({ spec, points, emphasise }: { spec: MetricSpec; points: SeriesPoint[]; emphasise?: boolean }) {
  const v = latestValue(points);
  const col = colourFor(spec, v);
  const spark = bucketSeries(points, 40);
  return (
    <div title={spec.hint} style={{
      ...S.card, marginBottom: 0, flex: emphasise ? "2 1 230px" : "1 1 150px", minWidth: 0,
      ...(emphasise ? { borderColor: `${col}66` } : {}),
    }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, letterSpacing: "0.04em" }}>{spec.label}</div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <div style={{ fontSize: emphasise ? 30 : 22, fontWeight: 700, color: col, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>
          {v === null ? "—" : spec.format(v)}
        </div>
        {spec.target != null && <div style={{ fontSize: 10, color: C.muted, whiteSpace: "nowrap" }}>target {spec.format(spec.target)}</div>}
      </div>
      <div style={{ height: emphasise ? 42 : 30, marginTop: 6 }}>
        {spark.length > 1 && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={`${gid(spec.key)}-s`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={col} stopOpacity={0.5} />
                  <stop offset="100%" stopColor={col} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area type="monotone" dataKey="v" stroke={col} strokeWidth={1.5} fill={`url(#${gid(spec.key)}-s)`} isAnimationActive={false} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

/** One metric over the window — an area for a continuous signal, bars for a per-sample count. */
function TimeChart({ spec, points, hours }: { spec: MetricSpec; points: SeriesPoint[]; hours: number }) {
  const data = bucketSeries(points, 160);
  const v = latestValue(points);
  const col = colourFor(spec, v);
  const tickTime = axisTimeFmt(hours);
  return (
    <div style={{ ...S.card, marginBottom: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }} title={spec.hint}>{spec.label}</div>
        <div style={{ fontSize: 12, color: col, fontVariantNumeric: "tabular-nums" }}>{v === null ? "—" : spec.format(v)}</div>
      </div>
      {!data.length ? (
        <div style={{ height: 150, display: "grid", placeItems: "center", color: C.muted, fontSize: 12 }}>No samples in this window.</div>
      ) : (
        <ResponsiveContainer width="100%" height={150}>
          {spec.kind === "area" ? (
            <AreaChart data={data} margin={{ left: -16, right: 6, top: 4 }}>
              <defs>
                <linearGradient id={gid(spec.key)} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={col} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={col} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
              <XAxis dataKey="t" tick={axisTick} tickFormatter={tickTime} minTickGap={34} />
              <YAxis tick={axisTick} width={48} tickFormatter={(n) => spec.format(Number(n))} />
              <Tooltip content={<ChartTooltip spec={spec} />} cursor={{ stroke: C.border, strokeWidth: 1 }} isAnimationActive={false} wrapperStyle={{ outline: "none" }} />
              {spec.target != null && <ReferenceLine y={spec.target} stroke={HEALTH_COLOR.warn} strokeDasharray="4 4" />}
              <Area type="monotone" dataKey="v" stroke={col} strokeWidth={1.8} fill={`url(#${gid(spec.key)})`} isAnimationActive={false} dot={false} />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={{ left: -16, right: 6, top: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
              <XAxis dataKey="t" tick={axisTick} tickFormatter={tickTime} minTickGap={34} />
              <YAxis tick={axisTick} width={48} allowDecimals={false} tickFormatter={(n) => spec.format(Number(n))} />
              <Tooltip content={<ChartTooltip spec={spec} />} cursor={{ fill: "rgba(255,255,255,0.05)" }} isAnimationActive={false} wrapperStyle={{ outline: "none" }} />
              <Bar dataKey="v" fill={col} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          )}
        </ResponsiveContainer>
      )}
    </div>
  );
}

/** Each active till's current sync lag, worst first — the fleet view. */
function FleetPanel({ points }: { points: SeriesPoint[] }) {
  const rows = latestByDevice(points).slice(0, 12);
  const spec = METRIC_SPECS[0];   // the sync-lag formatter + thresholds
  const max = rows.length ? Math.max(...rows.map((r) => r.value), 1) : 1;
  return (
    <div style={{ ...S.card, marginBottom: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>Per-POS sync lag (now)</div>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>Each active POS, since its last sync — the furthest behind first.</div>
      {!rows.length ? <div style={{ fontSize: 12, color: C.muted }}>No active POS devices reporting yet.</div> : rows.map((r) => {
        const col = HEALTH_COLOR[healthOf(spec, r.value)];
        return (
          <div key={r.device_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}>
            <span title={r.device_id} style={{ ...mono, width: 86, flexShrink: 0, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shortDevice(r.device_id)}</span>
            <div style={{ flex: 1, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.06)" }}>
              <div style={{ width: `${Math.max(3, (r.value / max) * 100)}%`, height: "100%", borderRadius: 4, background: col }} />
            </div>
            <span style={{ width: 64, textAlign: "right", flexShrink: 0, color: col, fontVariantNumeric: "tabular-nums", fontSize: 12 }}>{spec.format(r.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Server & host resources — real now, not "dark until the VPS". The process figures are exact on any host; the
 *  host figures are the machine on the VPS and the shared instance on the managed host, said plainly. */
function ResourcePanel({ data }: { data: Record<string, SeriesPoint[]> }) {
  const hasAny = RESOURCE_SPECS.some((s) => (data[s.key] ?? []).length);
  return (
    <div style={{ ...S.card, marginBottom: 0 }} data-testid="resource-panel">
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>Server &amp; host</div>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 12, lineHeight: 1.5 }}>
        The server process’s own memory, heap and uptime are exact on any host. Host load and memory are the machine once ZapTill runs on its VPS; on the current managed host they reflect the shared instance.
      </div>
      {!hasAny ? (
        <div style={{ fontSize: 12, color: C.muted }}>No samples in this window yet — the server records these every ~10 minutes.</div>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {RESOURCE_SPECS.map((s) => <StatTile key={s.key} spec={s} points={data[s.key] ?? []} />)}
        </div>
      )}
    </div>
  );
}

interface FleetRow { businessId: string; name: string; standing: string; devices: number; lastSeenAt: string | null; lastSyncAt: string | null; appVersion: string | null; daysTraded: number }
const STANDING_COLOR: Record<string, string> = { Web: C.accent, Trial: C.violet, "Desktop-only": C.green, Locked: C.danger, Unknown: C.muted };
const agoLabel = (iso: string | null) => {
  if (!iso) return "never";
  const msAgo = Date.now() - Date.parse(iso);
  if (!Number.isFinite(msAgo)) return "—";
  const m = Math.round(msAgo / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
};

/** Every client with a POS — desktop-only (non-web) included. Last-seen is the signal that works without a web licence. */
function DesktopFleetTable({ rows, windowDays, selected, onSelect }: { rows: FleetRow[]; windowDays: number; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <div style={{ ...S.card, marginBottom: 0, marginTop: 12, overflowX: "auto" }} data-testid="metrics-fleet">
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>Desktop &amp; POS fleet</div>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
        Every client with a point of sale, including desktop-only (no web licence). Last seen moves whenever the app is used;
        last sync and days traded only reach the cloud for clients that back up. Select a client to see its devices and sync lag.
      </div>
      {!rows.length ? <div style={{ fontSize: 12, color: C.muted }}>No points of sale reporting yet.</div> : (
        <table style={{ ...S.table, minWidth: 560 }}>
          <thead>
            <tr>
              <th style={S.th}>Client</th><th style={S.th}>Plan</th><th style={{ ...S.th, textAlign: "right" }}>POS</th>
              <th style={S.th}>Last seen</th><th style={S.th}>Last sync</th>
              <th style={{ ...S.th, textAlign: "right" }}>Days traded ({windowDays}d)</th><th style={S.th}>Version</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const col = STANDING_COLOR[r.standing] ?? C.muted;
              const isSel = selected === r.businessId;
              return (
                <tr key={r.businessId} data-testid="fleet-row" onClick={() => onSelect(r.businessId)}
                  style={{ cursor: "pointer", background: isSel ? "rgba(56,225,255,0.08)" : undefined }}>
                  <td style={{ ...S.td, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: isSel ? C.accent : undefined, fontWeight: isSel ? 600 : undefined }} title={r.name}>{r.name}</td>
                  <td style={S.td}><span style={{ ...S.badge, color: col, background: `${col}22`, border: `1px solid ${col}55` }}>{r.standing}</span></td>
                  <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{r.devices}</td>
                  <td style={{ ...S.td, color: C.muted }} title={r.lastSeenAt ?? ""}>{agoLabel(r.lastSeenAt)}</td>
                  <td style={{ ...S.td, color: C.muted }} title={r.lastSyncAt ?? ""}>{agoLabel(r.lastSyncAt)}</td>
                  <td style={{ ...S.td, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{r.daysTraded}</td>
                  <td style={{ ...S.td, color: C.muted, fontVariantNumeric: "tabular-nums" }}>{r.appVersion ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

interface FleetSummary { activePos: number; onlineNow: number; businesses: number; byPlatform: { desktop: number; android: number; web: number } }
const PLATFORM_META = [
  { key: "desktop", label: "Desktop app", color: C.accent },
  { key: "android", label: "Android", color: C.violet },
  { key: "web", label: "Web POS", color: C.green },
] as const;

/** The fleet at a glance — active POS, how many are online now, the device mix (by app version), and client count.
 *  Reads the /metrics/fleet summary, which is folded from the device rows the table already loads (no extra read). */
function FleetStats({ s }: { s: FleetSummary }) {
  const total = Math.max(s.byPlatform.desktop + s.byPlatform.android + s.byPlatform.web, 1);
  const Tile = ({ label, value, sub, color }: { label: string; value: number; sub: string; color?: string }) => (
    <div style={{ ...S.card, marginBottom: 0, flex: "1 1 150px", minWidth: 0, padding: "14px 16px" }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: color ?? C.text, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{value.toLocaleString()}</div>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{sub}</div>
    </div>
  );
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }} data-testid="fleet-stats">
      <Tile label="Active POS" value={s.activePos} sub="used in the last 30 days" />
      <Tile label="Online now" value={s.onlineNow} sub="seen in the last 15 min" color={s.onlineNow > 0 ? C.green : C.muted} />
      <Tile label="Businesses" value={s.businesses} sub="with an active POS" />
      <div style={{ ...S.card, marginBottom: 0, flex: "2 1 250px", minWidth: 0, padding: "14px 16px" }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, letterSpacing: "0.04em" }}>
          Device mix <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>· by app version</span>
        </div>
        <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", marginTop: 11, background: "rgba(255,255,255,0.06)" }}>
          {PLATFORM_META.map((p) => s.byPlatform[p.key] > 0 && (
            <div key={p.key} title={`${p.label}: ${s.byPlatform[p.key]}`} style={{ width: `${(s.byPlatform[p.key] / total) * 100}%`, background: p.color }} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10 }}>
          {PLATFORM_META.map((p) => (
            <span key={p.key} style={{ fontSize: 12, color: C.muted, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, flexShrink: 0 }} />
              {p.label} <span style={{ color: C.text, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{s.byPlatform[p.key]}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── #4: version adoption ──────────────────────────────────────────────────────────────────────────────────────────
interface VersionCount { version: string; count: number }
interface VersionAdoption { byPlatform: Record<"desktop" | "android" | "web", VersionCount[]>; total: number }

/** Which app build each active device runs, split by client kind — so a stalled roll-out is visible at a glance. */
function VersionAdoptionPanel({ v }: { v: VersionAdoption }) {
  if (!v.total) return null;
  return (
    <div style={{ ...S.card, marginBottom: 0, marginTop: 12 }} data-testid="version-adoption">
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>
        Version adoption <span style={{ fontWeight: 400, color: C.muted, fontSize: 12 }}>· by app version</span>
      </div>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 12 }}>
        The app build each active device runs, by client kind. Web points of sale are browsers and report no version.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        {PLATFORM_META.map((p) => {
          const list = v.byPlatform[p.key] ?? [];
          const sub = list.reduce((s, r) => s + r.count, 0);
          return (
            <div key={p.key}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, flexShrink: 0 }} />
                <span style={{ fontSize: 12, fontWeight: 600 }}>{p.label}</span>
                <span style={{ fontSize: 12, color: C.muted, fontVariantNumeric: "tabular-nums" }}>{sub}</span>
              </div>
              {!list.length ? <div style={{ fontSize: 12, color: C.muted }}>none</div> : list.map((r) => (
                <div key={r.version} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0" }}>
                  <span style={{ ...mono, flex: 1, minWidth: 0, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.version}</span>
                  <div style={{ width: 80, height: 6, borderRadius: 3, background: "rgba(255,255,255,0.06)", flexShrink: 0 }}>
                    <div style={{ width: `${Math.max(4, (r.count / Math.max(sub, 1)) * 100)}%`, height: "100%", borderRadius: 3, background: p.color }} />
                  </div>
                  <span style={{ width: 28, textAlign: "right", fontSize: 12, color: C.muted, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{r.count}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── #3: per-client drill-down ─────────────────────────────────────────────────────────────────────────────────────
interface FleetDetailDevice { deviceId: string; platform: string; appVersion: string | null; lastSeenAt: string | null; lastSyncAt: string | null; status: string | null; retired: boolean; active: boolean }
interface FleetDetail { businessId: string; name: string; standing: string; devices: FleetDetailDevice[]; activeDevices: number; daysTraded: number }

/** One client, opened from the fleet table: its devices and its sync-lag over the last week. Fetched on open only. */
function FleetDetailPanel({ req, businessId, windowDays }: { req: Req; businessId: string; windowDays: number }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [detail, setDetail] = useState<FleetDetail | null>(null);
  const [lag, setLag] = useState<SeriesPoint[]>([]);
  useEffect(() => {
    let live = true;
    setState("loading"); setDetail(null); setLag([]);
    req("GET", `/metrics/fleet/${encodeURIComponent(businessId)}?hours=168`)
      .then((r: any) => { if (!live) return; setDetail((r?.detail ?? null) as FleetDetail | null); setLag((r?.lag ?? []) as SeriesPoint[]); setState("ok"); })
      .catch(() => { if (live) setState("error"); });
    return () => { live = false; };
  }, [req, businessId]);

  const spec = METRIC_SPECS[0];   // the sync-lag formatter + thresholds
  const spark = bucketSeries(lag, 80);
  const col = STANDING_COLOR[detail?.standing ?? "Unknown"] ?? C.muted;

  return (
    <div style={{ ...S.card, marginBottom: 0, marginTop: 10, borderColor: `${C.accent}44` }} data-testid="fleet-detail">
      {state === "loading" ? <div style={{ fontSize: 12, color: C.muted }}>Loading client…</div>
        : state === "error" || !detail ? <div style={{ fontSize: 13, color: C.danger }}>Couldn’t load this client’s detail.</div>
        : (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 2 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }} title={detail.name}>{detail.name}</div>
              <span style={{ ...S.badge, color: col, background: `${col}22`, border: `1px solid ${col}55` }}>{detail.standing}</span>
              <span style={{ fontSize: 12, color: C.muted }}>{detail.activeDevices} active · {detail.devices.length} total · {detail.daysTraded} days traded ({windowDays}d)</span>
            </div>
            <div style={{ height: 70, margin: "10px 0 4px" }}>
              {spark.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={spark} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                    <defs>
                      <linearGradient id="fleet-detail-lag" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={C.accent} stopOpacity={0.4} />
                        <stop offset="100%" stopColor={C.accent} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <YAxis tick={axisTick} width={48} tickFormatter={(n) => spec.format(Number(n))} />
                    <Tooltip content={<ChartTooltip spec={spec} />} cursor={{ stroke: C.border, strokeWidth: 1 }} isAnimationActive={false} wrapperStyle={{ outline: "none" }} />
                    <Area type="monotone" dataKey="v" stroke={C.accent} strokeWidth={1.6} fill="url(#fleet-detail-lag)" isAnimationActive={false} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : <div style={{ height: "100%", display: "grid", placeItems: "center", fontSize: 11, color: C.muted }}>No sync-lag samples in the last 7 days (needs migration 210 and a backing-up client).</div>}
            </div>
            <table style={{ ...S.table, minWidth: 420 }}>
              <thead><tr><th style={S.th}>Device</th><th style={S.th}>Kind</th><th style={S.th}>Version</th><th style={S.th}>Last seen</th><th style={S.th}>Last sync</th><th style={S.th}>Status</th></tr></thead>
              <tbody>
                {detail.devices.map((d) => (
                  <tr key={d.deviceId} style={{ opacity: d.active ? 1 : 0.55 }}>
                    <td style={{ ...S.td, ...mono, color: C.muted }} title={d.deviceId}>{shortDevice(d.deviceId)}</td>
                    <td style={S.td}>{d.platform}</td>
                    <td style={{ ...S.td, ...mono, color: C.muted }}>{d.appVersion ?? "—"}</td>
                    <td style={{ ...S.td, color: C.muted }} title={d.lastSeenAt ?? ""}>{agoLabel(d.lastSeenAt)}</td>
                    <td style={{ ...S.td, color: C.muted }} title={d.lastSyncAt ?? ""}>{agoLabel(d.lastSyncAt)}</td>
                    <td style={{ ...S.td, color: d.retired ? C.danger : d.active ? C.green : C.muted }}>{d.retired ? "retired" : d.active ? "active" : (d.status ?? "idle")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
    </div>
  );
}

type Load = "loading" | "ok" | "empty" | "unavailable" | "error";

export default function MetricsCharts({ req }: { req: Req }) {
  const [hours, setHours] = useState(24);
  const [data, setData] = useState<Record<string, SeriesPoint[]>>({});
  const [state, setState] = useState<Load>("loading");
  const [err, setErr] = useState("");
  const [fleet, setFleet] = useState<{ rows: FleetRow[]; windowDays: number; summary: FleetSummary | null; versions: VersionAdoption | null } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);   // #3: the opened fleet row
  const keys = useMemo(() => [...METRIC_SPECS.map((s) => s.key), ...RESOURCE_SPECS.map((s) => s.key), FLEET_METRIC], []);

  // The desktop/POS fleet is a 30-day snapshot, independent of the chart range (and of the metrics table, so it shows
  // even before migration 210 is applied).
  const loadFleet = useCallback(() => {
    req("GET", "/metrics/fleet?days=30")
      .then((r: any) => setFleet({ rows: (r?.rows ?? []) as FleetRow[], windowDays: Number(r?.windowDays ?? 30), summary: (r?.summary ?? null) as FleetSummary | null, versions: (r?.versions ?? null) as VersionAdoption | null }))
      .catch(() => setFleet(null));
  }, [req]);
  useEffect(() => { loadFleet(); }, [loadFleet]);

  const load = useCallback(() => {
    setState("loading"); setErr("");
    Promise.all(keys.map((k) =>
      req("GET", `/metrics/series?metric=${encodeURIComponent(k)}&hours=${hours}`)
        .then((r: any) => [k, (r?.points ?? []) as SeriesPoint[]] as const)
        .catch((e: any) => {
          if (e?.code === "METRICS_UNAVAILABLE" || e?.status === 503) throw Object.assign(new Error("unavailable"), { unavailable: true });
          throw e;
        }),
    )).then((pairs) => {
      const map: Record<string, SeriesPoint[]> = {};
      for (const [k, v] of pairs) map[k] = v;
      setData(map);
      setState(Object.values(map).some((a) => a.length) ? "ok" : "empty");
    }).catch((e: any) => {
      if (e?.unavailable) setState("unavailable");
      else { setErr(e?.message || "Couldn't load metrics."); setState("error"); }
    });
  }, [req, hours, keys]);
  useEffect(() => { load(); }, [load]);

  const sli = METRIC_SPECS[0];
  const rest = METRIC_SPECS.slice(1);

  return (
    <div style={S.card} data-testid="card-metrics">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>Live metrics</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2, maxWidth: 560, lineHeight: 1.5 }}>
            What the watchdog measures every ~10 minutes — how fast the server answers, how far behind the POS devices are. Headline: sync lag p95 under 60 s.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div className="sp-tab-bar" style={{ marginBottom: 0 }}>
            {RANGES.map(([h, label]) => (
              <button key={h} data-testid={`metrics-range-${h}`} onClick={() => setHours(Number(h))}
                style={{ ...S.tab, ...(hours === Number(h) ? S.tabActive : {}) }}>{label}</button>
            ))}
          </div>
          <button onClick={() => { load(); loadFleet(); }} style={{ ...S.btn, ...S.btnGhost }}>Refresh</button>
        </div>
      </div>

      {state === "unavailable" ? (
        <div style={{ fontSize: 12, color: C.muted, padding: "6px 0" }}>
          Metrics aren’t available on this server yet — apply migration 210 (<span style={mono}>public.metrics</span>) and the server will start recording a sample every ~10 minutes.
        </div>
      ) : state === "error" ? (
        <div style={{ fontSize: 13, color: C.danger }}>{err}</div>
      ) : (
        <>
          {state === "loading" && <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>Loading…</div>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <StatTile spec={sli} points={data[sli.key] ?? []} emphasise />
            {rest.map((s) => <StatTile key={s.key} spec={s} points={data[s.key] ?? []} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12, marginBottom: 12 }}>
            {METRIC_SPECS.map((s) => <TimeChart key={s.key} spec={s} points={data[s.key] ?? []} hours={hours} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12 }}>
            <FleetPanel points={data[FLEET_METRIC] ?? []} />
          </div>
          <div style={{ marginTop: 12 }}>
            <ResourcePanel data={data} />
          </div>
          {state === "empty" && (
            <div style={{ fontSize: 12, color: C.muted, marginTop: 12 }}>
              No samples recorded in this window yet — the server stores one every ~10 minutes once migration 210 is live.
            </div>
          )}
        </>
      )}
      {/* The fleet reads devices, not the metrics table — so it shows even when the series are unavailable. */}
      {fleet?.summary && fleet.summary.activePos > 0 && <FleetStats s={fleet.summary} />}
      {fleet?.versions && fleet.versions.total > 0 && <VersionAdoptionPanel v={fleet.versions} />}
      {fleet && fleet.rows.length > 0 && (
        <DesktopFleetTable rows={fleet.rows} windowDays={fleet.windowDays} selected={selected}
          onSelect={(id) => setSelected((cur) => (cur === id ? null : id))} />
      )}
      {selected && <FleetDetailPanel req={req} businessId={selected} windowDays={fleet?.windowDays ?? 30} />}
    </div>
  );
}
