/**
 * SystemPage — A525: what the production server runs, whether the last deploy reached it, what the dependencies carry.
 *
 * Production silently failed every deploy from 1.0.16 to 1.0.18 (Render kept the old 1.0.15 running) and npm audit
 * showed 7 vulnerabilities nobody was told about. Owner, 2026-10-17: "maybe can we have a UI for all that in the app,
 * these results are written to the db and I can read through".
 *
 * Three cards — Production server (the commit it runs, since when, its last recorded start), Last deploy check (GitHub's
 * verify-prod-deploy.yml: expected against running, what to do when it failed, the run), Dependencies (the latest
 * security-scan.yml: counts per app) — and below them every event, newest first, a page at a time, filtered by kind;
 * a row opens to its details (for a scan: each vulnerable package, its fix and its advisories).
 * A528: a fourth card, Traffic since start — requests per route family, and how often the tills' polled answers came from
 * memory (Render suspended production over bandwidth, 2026-10-19).
 * A591: a fifth, Supabase pulled (24 h) — what the server read from Supabase per route and job, and how many calls.
 * A593: with the calls a day against the owner's target (15,000 — log ingestion) and the 5 sources with the most calls.
 * Super admins only (the menu hides it from agents; the cloud refuses them). Cloud: routes/opsAdmin.ts.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { C, S } from "./theme";
import AdminPager from "./AdminPager";
import { pageCount, type Paged } from "@zaptill/core/paginate";
import { ago } from "./AlertsPage";
import MetricsCharts from "./MetricsCharts";   // Observability Slice A2: the live-metrics dashboard
import { appTier, fixSummary, splitTotals, hasSevere, countsLabel, sortPkgs, type Tier, type Counts } from "./depsView";
import { canaryHealth, roundTripMs, type CanaryState, type CanaryTone } from "./canaryView";   // Observability Slice B: the checkout canary tile

type Req = (method: string, path: string, body?: unknown) => Promise<any>;

type Kind = "boot" | "deploy_check" | "vuln_scan" | "backup" | "uptime" | "canary";   // A589: backup, uptime; Slice B: canary
type Status = "ok" | "warn" | "fail";
interface OpsEvent {
  id: string; kind: Kind; status: Status; commit: string | null; title: string;
  details: Record<string, any>; source: string; created_at: string;
}
/** A528: what the server has answered since it started (routes/opsAdmin.ts summary, lib/trafficStats.ts). */
interface Traffic {
  started_at: string;
  routes: Array<{ family: string; requests: number; bytes: number }>;
  catalogue_version: { answered: number; from_memory: number; db_reads: number; fallback_computed: number; fallback_cached: number; hit_rate: number | null };
  branch_staff: { full: number; unchanged_from_memory: number; unchanged_after_read: number };
  auth_cache: { hits: number; misses: number; hit_rate: number | null };
  db_queries_polled: number;
  supabase?: SupabaseMeter;   // A591
}
/** A591: what the server pulled from Supabase in the last 24 h, by route and job (lib/supabaseMeter.ts). */
interface SupabaseMeter {
  started_at: string; window_hours: number; covered_hours: number; enabled: boolean;
  totals: { calls: number; bytes: number; wire: number };
  per_day: { calls: number; bytes: number; wire: number };
  rows: Array<{ label: string; calls: number; bytes: number; wire: number; api: number }>;
  target_calls_per_day?: number;   // A593: the owner's ceiling (15,000)
  top_by_calls?: string[];         // A593: the 5 labels with the most calls
}
interface Summary {
  live: { commit: string | null; started_at: string };
  boot: OpsEvent | null; deploy_check: OpsEvent | null; vuln_scan: OpsEvent | null;
  backup?: OpsEvent | null; uptime?: OpsEvent | null;   // A589
  canary?: OpsEvent | null;   // Slice B: the last checkout-canary run (heartbeat or transition)
  traffic?: Traffic;
}
interface Fix { name: string; version: string; isSemVerMajor: boolean }
interface Pkg {
  name: string; severity: string; isDirect: boolean; range: string | null; fixAvailable: Fix | boolean;
  advisories: Array<{ title: string | null; url: string | null; severity: string | null }>; through?: string[];
}
interface AppScan { error?: string; counts?: Record<string, number>; total?: number; packages?: Pkg[]; truncated?: boolean }

const KIND_LABEL: Record<Kind, string> = { boot: "Server start", deploy_check: "Deploy check", vuln_scan: "Dependency scan", backup: "Weekly backup", uptime: "Outage", canary: "Checkout canary" };
const mb = (b: unknown) => (typeof b === "number" && Number.isFinite(b) ? `${(b / 1048576).toFixed(1)} MB` : "—");
const STATUS_COLOUR: Record<Status, string> = { ok: C.green, warn: "#f59e0b", fail: C.danger };
const SEV_COLOUR: Record<string, string> = { critical: C.danger, high: "#ff8a5c", moderate: "#f59e0b", low: C.muted, info: C.muted };
const SEVS = ["critical", "high", "moderate", "low"];
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" }) : "—");
const short = (c?: string | null) => (c ? c.slice(0, 12) : null);
const mono = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12 } as const;

/** The History feed keeps its own short page sizes (owner: "10 or 20"), apart from the shared 25/50/100. */
const OPS_SIZES = [10, 20, 50] as const;
const OPS_SIZE_KEY = "swiftpos.admin.pageSize.ops.v2";   // .v2: start at 10 even where the old key remembered 50
const cleanOpsSize = (v: unknown) => ((OPS_SIZES as readonly number[]).includes(Number(v)) ? Number(v) : 10);
function useOpsSize(): [number, (n: number) => void] {
  const [size, setSize] = useState<number>(() => { try { return cleanOpsSize(localStorage.getItem(OPS_SIZE_KEY)); } catch { return 10; } });
  const set = useCallback((n: number) => {
    const c = cleanOpsSize(n); setSize(c);
    try { localStorage.setItem(OPS_SIZE_KEY, String(c)); } catch { /* not remembered — still applied */ }
  }, []);
  return [size, set];
}

function StatusBadge({ status }: { status: Status }) {
  const col = STATUS_COLOUR[status] ?? C.muted;
  return <span style={{ ...S.badge, color: col, background: "rgba(255,255,255,0.06)", border: `1px solid ${col}55`, textTransform: "uppercase" }}>{status}</span>;
}

function Line({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 10, fontSize: 12, padding: "3px 0" }}>
      <span style={{ color: C.muted, width: 112, flexShrink: 0 }}>{k}</span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{v}</span>
    </div>
  );
}

function RunLink({ url }: { url?: unknown }) {
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return null;
  return <a href={url} target="_blank" rel="noreferrer" style={{ color: C.accent, fontSize: 12 }}>Open the GitHub run →</a>;
}

function Counts({ counts }: { counts?: Record<string, number> }) {
  if (!counts) return null;
  return (
    <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
      {SEVS.map((s) => (
        <span key={s} style={{ fontVariantNumeric: "tabular-nums", color: (counts[s] ?? 0) > 0 ? SEV_COLOUR[s] : C.muted }}>
          {counts[s] ?? 0} {s}
        </span>
      ))}
    </span>
  );
}

/** A failed deploy check's "what to do", and the commits. */
function DeployDetails({ ev }: { ev: OpsEvent }) {
  const d = ev.details ?? {};
  return (
    <div>
      <Line k="Expected" v={<span style={mono}>{d.expected ?? short(ev.commit) ?? "—"}</span>} />
      <Line k="Running" v={<span style={mono}>{d.running ?? "unknown (no commit on /health)"}</span>} />
      {ev.status === "fail" && typeof d.what_to_do === "string" && (
        <div data-testid="what-to-do" style={{ marginTop: 8, padding: "10px 12px", borderRadius: 10, background: "rgba(255,92,108,0.08)", border: "1px solid rgba(255,92,108,0.25)", fontSize: 12, lineHeight: 1.5 }}>
          <b style={{ color: C.danger }}>What to do: </b>{d.what_to_do}
        </div>
      )}
      <div style={{ marginTop: 6 }}><RunLink url={d.run_url} /></div>
    </div>
  );
}

/** A small tag saying where an app's dependencies run — so a build-time critical isn't read as a production fire. */
function TierBadge({ tier }: { tier: Tier }) {
  const runtime = tier === "runtime";
  const col = runtime ? (C.text ?? "#dbe3f0") : C.muted;
  return (
    <span title={runtime ? "Runs in production or ships to the browser" : "Only the build toolchain — never on a client"}
      style={{ ...S.badge, fontSize: 10, letterSpacing: 0.3, color: col, background: "rgba(255,255,255,0.05)", border: `1px solid ${col}33` }}>
      {runtime ? "Runtime" : "Build-time"}
    </span>
  );
}

function fixText(f: Fix | boolean): ReactNode {
  const s = fixSummary(f);
  const col = s.kind === "major" ? "#f59e0b" : s.kind === "none" ? C.danger : C.green;
  return <span style={{ color: col }}>{s.target
    ? <>upgrade <span style={{ ...mono, color: C.text }}>{s.target}</span> — {s.label}</>
    : s.label}</span>;
}

/** One line of the Dependencies card's Runtime / Build-time split. */
function TierLine({ tier, counts }: { tier: Tier; counts: Counts }) {
  const severe = hasSevere(counts);
  // A runtime critical/high is a real fire (red); a build-time one is worth noting but muted — it is not in production.
  const col = severe ? (tier === "runtime" ? C.danger : "#f59e0b") : C.green;
  return (
    <div style={{ display: "flex", gap: 8, fontSize: 12, alignItems: "baseline" }}>
      <TierBadge tier={tier} />
      <span style={{ color: col, fontVariantNumeric: "tabular-nums" }}>{countsLabel(counts)}</span>
      {severe && tier === "build" && <span style={{ color: C.muted, fontSize: 11 }}>— build tooling only, not on a client</span>}
    </div>
  );
}

/** A scan: per app, each vulnerable package — what it is, how bad, which versions, the fix, the advisories.
 *  Packages are ordered worst-first (critical→low, direct deps ahead of transitive) and each app carries a
 *  Runtime / Build-time tag; a build-time app's severity accents are muted, since none of it reaches a client. */
function ScanDetails({ ev }: { ev: OpsEvent }) {
  const apps = (ev.details?.apps ?? {}) as Record<string, AppScan>;
  return (
    <div>
      {Object.entries(apps).map(([app, s]) => {
        const tier = appTier(app);
        const sevCol = (sev: string) => (tier === "build" ? C.muted : (SEV_COLOUR[sev] ?? C.muted));
        return (
          <div key={app} style={{ marginTop: 10 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", fontSize: 12 }}>
              <b style={{ fontSize: 13 }}>{app}</b>
              <TierBadge tier={tier} />
              {s.error ? <span style={{ color: C.danger }}>not scanned: {s.error}</span> : <Counts counts={s.counts} />}
            </div>
            {sortPkgs(s.packages ?? []).map((p) => (
              <div key={`${app}-${p.name}`} data-testid="vuln-package" style={{ padding: "8px 0 8px 12px", borderLeft: `2px solid ${sevCol(p.severity) ?? C.border}`, margin: "6px 0" }}>
                <div style={{ fontSize: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
                  <span style={{ ...mono, fontWeight: 600 }}>{p.name}</span>
                  <span style={{ color: sevCol(p.severity) ?? C.muted, textTransform: "uppercase", fontSize: 10, fontWeight: 700 }}>{p.severity}</span>
                  {p.isDirect && <span style={{ color: C.muted, fontSize: 11 }}>direct dependency</span>}
                  {p.range && <span style={{ color: C.muted, fontSize: 11 }}>affected: <span style={mono}>{p.range}</span></span>}
                </div>
                <div style={{ fontSize: 12, marginTop: 3 }}>Fix: {fixText(p.fixAvailable)}</div>
                {!!p.through?.length && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>through {p.through.join(", ")}</div>}
                {p.advisories.map((a, i) => (
                  <div key={i} style={{ fontSize: 11, marginTop: 2 }}>
                    {a.url && /^https:\/\//.test(a.url)
                      ? <a href={a.url} target="_blank" rel="noreferrer" style={{ color: C.accent }}>{a.title ?? a.url}</a>
                      : <span style={{ color: C.muted }}>{a.title}</span>}
                  </div>
                ))}
              </div>
            ))}
            {s.truncated && <div style={{ fontSize: 11, color: C.muted }}>… and more (the run on GitHub has the full report).</div>}
          </div>
        );
      })}
      <div style={{ marginTop: 8 }}><RunLink url={ev.details?.run_url} /></div>
    </div>
  );
}

const kb = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
const pct = (r: number | null) => (r === null ? "—" : `${r}%`);

/** A528: Render suspended production over bandwidth (2026-10-19) — the requests per route family and how often the polled
 *  answers (catalogue version, staff list, the sign-in check) came from memory instead of the database. */
function TrafficCard({ t }: { t?: Traffic }) {
  return (
    <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-traffic">
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Traffic since start</div>
      {!t ? <div style={{ fontSize: 12, color: C.muted }}>Not reported by this server yet.</div> : (
        <>
          <Line k="Since" v={`${when(t.started_at)} · ${ago(t.started_at)}`} />
          {t.routes.slice(0, 6).map((r) => (
            <Line key={r.family} k={r.family} v={<span style={{ fontVariantNumeric: "tabular-nums" }}>{r.requests.toLocaleString()} · {kb(r.bytes)}</span>} />
          ))}
          <Line k="Catalogue check" v={`${pct(t.catalogue_version.hit_rate)} from memory · ${t.catalogue_version.answered.toLocaleString()} asked`} />
          <Line k="Staff list" v={`${(t.branch_staff.unchanged_from_memory).toLocaleString()} unchanged from memory · ${t.branch_staff.full.toLocaleString()} sent`} />
          <Line k="Sign-in check" v={`${pct(t.auth_cache.hit_rate)} from memory`} />
          <Line k="DB queries" v={<span style={{ fontVariantNumeric: "tabular-nums" }}>{t.db_queries_polled.toLocaleString()} (polled paths)</span>} />
        </>
      )}
    </div>
  );
}

/** A593 (owner, 2026-10-26: "logs are full already" — log ingestion grows with the NUMBER of calls): the calls a day at
 *  this rate against the target, as a bar with the target line — green under it, amber within 25 % over, red beyond. */
function CallsTarget({ calls, target }: { calls: number; target: number }) {
  const ratio = target > 0 ? calls / target : 0;
  const col = ratio <= 1 ? C.green : ratio <= 1.25 ? "#f59e0b" : C.danger;
  const scale = Math.max(target * 1.5, calls);   // the bar's full width
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100).toFixed(1)}%`;
  return (
    <div data-testid="supabase-calls-target" style={{ padding: "4px 0 6px" }}>
      <div style={{ display: "flex", gap: 10, fontSize: 12 }}>
        <span style={{ color: C.muted, width: 112, flexShrink: 0 }}>Calls a day</span>
        <span style={{ color: col, fontVariantNumeric: "tabular-nums" }}>
          {calls.toLocaleString()} of {target.toLocaleString()} target · {ratio <= 1 ? "under" : `${Math.round((ratio - 1) * 100)} % over`}
        </span>
      </div>
      <div style={{ position: "relative", height: 8, borderRadius: 4, background: "rgba(255,255,255,0.08)", marginTop: 4, marginLeft: 122 }}
        role="img" aria-label={`${calls} Supabase calls a day against a target of ${target}`}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: pct(calls), background: col, borderRadius: 4 }} />
        <div title={`target ${target.toLocaleString()} a day`} style={{ position: "absolute", left: pct(target), top: -3, bottom: -3, width: 2, background: C.text ?? "#fff" }} />
      </div>
    </div>
  );
}

/** A591 (owner, 2026-10-26: Supabase's Free plan 5 GB egress went over; projects restricted from 20 Nov): what this server
 *  pulled from Supabase in the last 24 h — by route (ids folded) and by job — so the biggest share is seen without the
 *  database. Calls are what fill Supabase's log quota; "a day" is the window scaled to 24 h (an estimate after a restart). */
function SupabaseCard({ m }: { m?: SupabaseMeter }) {
  const [all, setAll] = useState(false);
  return (
    <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-supabase">
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Supabase pulled (24 h)</div>
      {!m ? <div style={{ fontSize: 12, color: C.muted }}>Not reported by this server yet.</div> : !m.enabled ? (
        <div style={{ fontSize: 12, color: C.muted }}>Counting is off on this server (SUPABASE_METER=off).</div>
      ) : (
        <>
          <Line k="Covers" v={`the last ${m.covered_hours} h · since ${ago(m.started_at)}`} />
          <Line k="So far" v={<span style={{ fontVariantNumeric: "tabular-nums" }}>{kb(m.totals.bytes)} · {m.totals.calls.toLocaleString()} calls</span>} />
          <Line k="A day at this rate" v={<span style={{ fontVariantNumeric: "tabular-nums" }} data-testid="supabase-per-day">{kb(m.per_day.bytes)} ({kb(m.per_day.wire)} sent compressed) · {m.per_day.calls.toLocaleString()} calls</span>} />
          <CallsTarget calls={m.per_day.calls} target={m.target_calls_per_day ?? 15_000} />
          {(m.top_by_calls?.length ?? 0) > 0 && (
            <Line k="Most calls" v={<span data-testid="supabase-top-calls">{m.top_by_calls!.map((l, i) => {
              const r = m.rows.find((x) => x.label === l);
              return <span key={l} style={{ color: "#f59e0b" }}>{i ? " · " : ""}{l}{r ? ` (${r.calls.toLocaleString()})` : ""}</span>;
            })}</span>} />
          )}
          {(all ? m.rows : m.rows.slice(0, 8)).map((r) => {
            const top = m.top_by_calls?.includes(r.label) ?? false;   // A593: the 5 with the most calls stand out
            return (
              <Line key={r.label} k={r.label} v={<span style={{ fontVariantNumeric: "tabular-nums", ...(top ? { color: "#f59e0b", fontWeight: 600 } : {}) }}
                data-top-calls={top ? "1" : undefined}>{kb(r.bytes)} · {r.calls.toLocaleString()} calls · {r.api.toLocaleString()} {r.label.startsWith("job:") ? "runs" : "asked"}</span>} />
            );
          })}
          {m.rows.length > 8 && (
            <button onClick={() => setAll(!all)} style={{ ...S.btn, ...S.btnGhost, fontSize: 12, padding: "5px 10px", marginTop: 6 }}>
              {all ? "Fewer" : `All ${m.rows.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** A589: what the weekly backup recorded — size, how long, where it is, the check it passed. */
function BackupDetails({ ev }: { ev: OpsEvent }) {
  const d = ev.details ?? {};
  return (
    <div>
      {d.size_bytes != null && <Line k="Size" v={`${mb(d.size_bytes)} (encrypted)`} />}
      {d.seconds != null && <Line k="Took" v={`${d.seconds} s`} />}
      {d.object && <Line k="Stored as" v={<span style={mono}>{String(d.object)}</span>} />}
      {d.tables != null && <Line k="Checked" v={`${d.tables} tables readable (pg_restore --list)`} />}
      {d.error && <Line k="Error" v={<span style={{ color: C.danger }}>{String(d.error)}</span>} />}
      {d.run_url && <Line k="GitHub run" v={<a href={String(d.run_url)} target="_blank" rel="noreferrer" style={{ color: C.accent }}>open</a>} />}
    </div>
  );
}

function Details({ ev }: { ev: OpsEvent }) {
  if (ev.kind === "deploy_check") return <DeployDetails ev={ev} />;
  if (ev.kind === "vuln_scan") return <ScanDetails ev={ev} />;
  if (ev.kind === "backup") return <BackupDetails ev={ev} />;
  const d = ev.details ?? {};
  if (ev.kind === "uptime") return (
    <div>
      {d.down_since && <Line k="Down since" v={when(d.down_since)} />}
      {d.minutes != null && <Line k="Lasted" v={`about ${d.minutes} min`} />}
      {d.targets && <Line k="Checked" v={String(d.targets)} />}
      {d.run_url && <Line k="GitHub run" v={<a href={String(d.run_url)} target="_blank" rel="noreferrer" style={{ color: C.accent }}>open</a>} />}
    </div>
  );
  return (
    <div>
      <Line k="Commit" v={<span style={mono}>{ev.commit ?? "unknown"}</span>} />
      {d.node && <Line k="Node" v={String(d.node)} />}
      {d.env && <Line k="Environment" v={String(d.env)} />}
      {d.started_at && <Line k="Started" v={when(d.started_at)} />}
    </div>
  );
}

/** In-house error details (public.error_events, migration 211) — one row per fault, counting up. 213 adds the release
 *  it ran on (first → latest commit) and the businesses it hit (a capped, deduped set — 1 = one tenant, many = wide). */
interface ErrorEvent {
  fingerprint: string; first_seen: string; last_seen: string; count: number;
  message: string; stack: string | null; path: string | null; method: string | null; status: number | null;
  first_release?: string | null; last_release?: string | null; business_ids?: string[] | null;
}

/** The recent 5xx faults the server kept — message, path and count, each opening to its sample stack. Private to the
 *  cloud (not a third-party error service): the server stores only the message, stack, path, method and status. */
function ErrorsPanel({ req }: { req: Req }) {
  const [state, setState] = useState<"loading" | "ok" | "unavailable" | "error">("loading");
  const [rows, setRows] = useState<ErrorEvent[]>([]);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    setState("loading"); setErr("");
    req("GET", "/errors?limit=100").then((d: any) => {
      setRows((d?.errors ?? []) as ErrorEvent[]);
      setState("ok");
    }).catch((e: any) => {
      if (e?.code === "ERRORS_UNAVAILABLE" || e?.status === 503) setState("unavailable");
      else { setErr(e?.message || "Couldn't load the errors."); setState("error"); }
    });
  }, [req]);
  useEffect(() => { load(); }, [load]);

  return (
    <div style={S.card} data-testid="card-errors">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>Recent errors</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2, maxWidth: 620, lineHeight: 1.5 }}>
            Server faults (5xx), kept here — not sent to any outside service. The same fault counts up on one line; open it for the stack. Message, stack, path, method and status only — never a request body, header or token.
          </div>
        </div>
        <button onClick={load} style={{ ...S.btn, ...S.btnGhost }}>Refresh</button>
      </div>
      {state === "unavailable" ? (
        <div style={{ fontSize: 12, color: C.muted }}>
          Error details aren’t available on this server yet — apply migration 211 (<span style={mono}>public.error_events</span>) and faults will start to collect here.
        </div>
      ) : state === "error" ? (
        <div style={{ fontSize: 13, color: C.danger }}>{err}</div>
      ) : state === "loading" ? (
        <div style={{ fontSize: 12, color: C.muted }}>Loading…</div>
      ) : !rows.length ? (
        <div style={{ fontSize: 12, color: C.muted }}>No server faults recorded. 🎉</div>
      ) : rows.map((e) => (
        <div key={e.fingerprint} data-testid="error-event" style={{ borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
          <button onClick={() => setOpen(open === e.fingerprint ? null : e.fingerprint)} aria-expanded={open === e.fingerprint}
            style={{ display: "flex", gap: 12, alignItems: "center", width: "100%", background: "transparent", border: "none", color: C.text, cursor: "pointer", textAlign: "left", fontFamily: "inherit", padding: 0 }}>
            <span style={{ ...S.badge, color: C.danger, background: "rgba(255,92,108,0.12)", border: `1px solid rgba(255,92,108,0.3)`, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>×{e.count}</span>
            {(e.business_ids?.length ?? 0) > 1 && <span style={{ ...S.badge, color: "#f59e0b", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.3)", fontVariantNumeric: "tabular-nums", flexShrink: 0 }} title="businesses hit by this fault">{e.business_ids!.length}{e.business_ids!.length >= 50 ? "+" : ""} biz</span>}
            {e.path && <span style={{ ...mono, color: C.muted, flexShrink: 0, maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={`${e.method ?? ""} ${e.path}`}>{e.method ? `${e.method} ` : ""}{e.path}</span>}
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={e.message}>{e.message}</span>
            <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }} title={when(e.last_seen)}>{ago(e.last_seen)}</span>
            <span style={{ color: C.muted, fontSize: 11 }}>{open === e.fingerprint ? "▲" : "▼"}</span>
          </button>
          {open === e.fingerprint && (
            <div style={{ padding: "8px 0 4px 4px" }}>
              <Line k="Message" v={e.message} />
              {e.path && <Line k="Path" v={<span style={mono}>{e.method ? `${e.method} ` : ""}{e.path}</span>} />}
              {e.status != null && <Line k="Status" v={<span style={{ color: C.danger }}>{e.status}</span>} />}
              <Line k="First seen" v={`${when(e.first_seen)} · ${ago(e.first_seen)}`} />
              <Line k="Last seen" v={`${when(e.last_seen)} · ${ago(e.last_seen)}`} />
              <Line k="Seen" v={<span style={{ fontVariantNumeric: "tabular-nums" }}>{e.count.toLocaleString()} time{e.count === 1 ? "" : "s"}</span>} />
              {(e.first_release || e.last_release) && (
                <Line k="Release" v={<span style={mono}>{e.first_release && e.last_release && e.first_release !== e.last_release
                  ? `${e.first_release} → ${e.last_release}` : (e.last_release || e.first_release)}</span>} />
              )}
              {(e.business_ids?.length ?? 0) > 0 && (
                <Line k="Businesses hit" v={<span style={{ fontVariantNumeric: "tabular-nums" }}>{e.business_ids!.length}{e.business_ids!.length >= 50 ? "+" : ""} business{e.business_ids!.length === 1 ? "" : "es"}</span>} />
              )}
              {e.stack && (
                <pre style={{ ...mono, marginTop: 6, padding: "10px 12px", borderRadius: 10, background: "rgba(0,0,0,0.25)", border: `1px solid ${C.border}`, color: C.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 280, overflow: "auto", lineHeight: 1.5 }}>{e.stack}</pre>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** #5a: the cloud-billing snapshot — businesses, how they split, and an ESTIMATED monthly recurring (KES). */
interface BillingSnap {
  businesses: number; paying: number; trial: number; lapsed: number; desktopOnly: number;
  mrrKes: number; perBranchBusinesses: number; paidBranches: number; customExcluded: number;
}
const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;

function BillingSnapshot({ req }: { req: Req }) {
  const [snap, setSnap] = useState<BillingSnap | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => {
    let live = true;
    req("GET", "/billing-snapshot")
      .then((d: any) => { if (!live) return; setSnap((d?.snapshot ?? null) as BillingSnap | null); setState("ok"); })
      .catch(() => { if (live) setState("error"); });
    return () => { live = false; };
  }, [req]);

  if (state === "error") return null;   // billing is a nicety on the System page — a failure stays quiet
  const Tile = ({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) => (
    <div style={{ ...S.card, marginBottom: 0, flex: "1 1 150px", minWidth: 0, padding: "14px 16px" }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: color ?? C.text, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{sub}</div>}
    </div>
  );
  return (
    <div style={{ ...S.card }} data-testid="card-billing-snapshot">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Cloud billing</div>
        <div style={{ fontSize: 11, color: C.muted }}>An estimate from the current plans · KES</div>
      </div>
      {state === "loading" || !snap ? (
        <div style={{ fontSize: 12, color: C.muted, padding: "6px 0" }}>Loading…</div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 10 }}>
            <Tile label="Est. monthly recurring" value={kes(snap.mrrKes)} sub="plans paid now, monthly-equivalent" color={C.green} />
            <Tile label="Cloud businesses" value={snap.businesses} sub="on the billing rules" />
            <Tile label="Paying" value={snap.paying} color={C.green} />
            <Tile label="On trial" value={snap.trial} />
            <Tile label="Lapsed" value={snap.lapsed} sub="locked / not paid" color={snap.lapsed > 0 ? C.danger : C.muted} />
            <Tile label="Desktop-only" value={snap.desktopOnly} sub="no web licence" />
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 10, lineHeight: 1.5 }}>
            {snap.perBranchBusinesses > 0 && <>{snap.paidBranches} branch plan{snap.paidBranches === 1 ? "" : "s"} paid now across {snap.perBranchBusinesses} per-branch business{snap.perBranchBusinesses === 1 ? "" : "es"}. </>}
            {snap.customExcluded > 0 && <>{snap.customExcluded} custom-period plan{snap.customExcluded === 1 ? "" : "s"} excluded from the estimate (no fixed monthly figure). </>}
            The estimate counts only plans within a paid window; it is a guide, not an invoice.
          </div>
        </>
      )}
    </div>
  );
}

const CANARY_TONE_COLOUR: Record<CanaryTone, string> = { ok: C.green, warn: "#f59e0b", down: C.danger, muted: C.muted };
const CANARY_STATE_LABEL: Record<CanaryState, string> = { ok: "Working", slow: "Slow", broken: "Failing", silent: "Silent", none: "—" };

/**
 * Slice B: can a sale go through right now? Reads the latest checkout-canary run (summary.canary — a heartbeat or a
 * break/recovery), and shows one line, when it last ran, and the round trip. Red if checkout is failing OR the canary
 * has gone quiet (canaryView.canaryHealth decides; the liveness heartbeats themselves are kept out of History).
 */
function CanaryCard({ ev }: { ev: OpsEvent | null | undefined }) {
  const h = canaryHealth(ev ?? null, Date.now());
  const col = CANARY_TONE_COLOUR[h.tone];
  const rt = roundTripMs(ev ?? null);
  const line = ev && typeof ev.details?.line === "string" ? ev.details.line : null;
  const runUrl = ev && typeof ev.details?.run_url === "string" ? ev.details.run_url : undefined;
  return (
    <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-canary">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Checkout canary</div>
        <span data-testid="canary-state" style={{ ...S.badge, color: col, background: "rgba(255,255,255,0.06)", border: `1px solid ${col}55`, textTransform: "uppercase" }}>{CANARY_STATE_LABEL[h.state]}</span>
      </div>
      {!ev ? (
        <div style={{ fontSize: 12, color: C.muted }}>
          None yet — GitHub runs a synthetic cash sale every 15 minutes (canary.yml): sign in → create → idempotent dedup → void. Set CANARY_API_URL and the canary secrets to turn it on.
        </div>
      ) : (
        <>
          <div data-testid="canary-summary" style={{ fontSize: 12, marginBottom: 4, color: h.tone === "down" ? C.danger : undefined }}>{h.summary}</div>
          <Line k="Last checked" v={<span data-testid="canary-age" style={{ color: h.stale ? C.danger : undefined }}>{when(ev.created_at)}{h.ageMin != null ? ` · ${ago(ev.created_at)}` : ""}</span>} />
          <Line k="Round trip" v={rt != null ? `${rt.toLocaleString()} ms` : "—"} />
          {line && <Line k="Last run" v={line} />}
          {runUrl && <Line k="Run" v={<RunLink url={runUrl} />} />}
        </>
      )}
    </div>
  );
}

export default function SystemPage({ req }: { req: Req }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [kind, setKind] = useState<"" | Kind>("");
  const [opsStatus, setOpsStatus] = useState<"" | Status>("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useOpsSize();
  const [list, setList] = useState<{ events: OpsEvent[]; total: number; statusCounts?: Record<Status, number> } | null>(null);
  const [listError, setListError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const loadSummary = useCallback(() => {
    setSummaryError("");
    req("GET", "/ops/summary").then(setSummary).catch((e: any) => {
      if (e?.data?.live) setSummary({ live: e.data.live, boot: null, deploy_check: null, vuln_scan: null, traffic: e.data.traffic });
      setSummaryError(e?.message || "Couldn't load the summary.");
    });
  }, [req]);
  const loadList = useCallback(() => {
    setListError("");
    const q = new URLSearchParams({ page: String(page), size: String(size), ...(kind ? { kind } : {}), ...(opsStatus ? { status: opsStatus } : {}) });
    req("GET", `/ops/events?${q}`).then((d) => setList({ events: d?.events ?? [], total: Number(d?.total ?? 0), statusCounts: d?.statusCounts }))
      .catch((e: any) => setListError(e?.message || "Couldn't load the events."));
  }, [req, page, size, kind, opsStatus]);
  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadList(); }, [loadList]);

  const total = list?.total ?? 0;
  const items = list?.events ?? [];
  const from = items.length ? (page - 1) * size + 1 : 0;
  const paged: Paged<OpsEvent> = { items, page, pages: pageCount(total, size), size, total, from, to: from ? from + items.length - 1 : 0 };

  const live = summary?.live;
  const boot = summary?.boot;
  const dc = summary?.deploy_check;
  const scan = summary?.vuln_scan;
  const scanApps = (scan?.details?.apps ?? {}) as Record<string, AppScan>;
  const cardTitle = (t: string, status?: Status) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{t}</div>
      {status && <StatusBadge status={status} />}
    </div>
  );

  return (
    <div style={S.content}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>System</h1>
          <p style={{ fontSize: 13, color: C.muted, margin: "4px 0 0", maxWidth: 680, lineHeight: 1.5 }}>
            What the production server runs, whether the last deploy reached it, and what the dependencies carry. GitHub
            checks every push to main and scans the dependencies every morning; a failure is also e-mailed.
          </p>
        </div>
        <button onClick={() => { loadSummary(); loadList(); }} style={{ ...S.btn, ...S.btnGhost }}>Refresh</button>
      </div>
      {summaryError && <div style={{ fontSize: 13, color: C.danger, marginBottom: 12 }}>{summaryError}</div>}

      <MetricsCharts req={req} />

      <BillingSnapshot req={req} />

      <ErrorsPanel req={req} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 16 }}>
        <CanaryCard ev={summary?.canary} />

        <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-server">
          {cardTitle("Production server")}
          <Line k="Runs" v={<span style={mono}>{live?.commit ?? "unknown (RENDER_GIT_COMMIT not set)"}</span>} />
          <Line k="Started" v={live ? `${when(live.started_at)} · ${ago(live.started_at)}` : "—"} />
          <Line k="Last start" v={boot ? <>{when(boot.created_at)} · <span style={mono}>{short(boot.commit) ?? "?"}</span></> : "none recorded yet"} />
        </div>

        <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-deploy">
          {cardTitle("Last deploy check", dc?.status)}
          {!dc ? <div style={{ fontSize: 12, color: C.muted }}>None yet — GitHub records one after each push to main (OPS_INGEST_TOKEN).</div> : (
            <>
              <div style={{ fontSize: 12, marginBottom: 4 }}>{dc.title}</div>
              <Line k="When" v={`${when(dc.created_at)} · ${ago(dc.created_at)}`} />
              <DeployDetails ev={dc} />
            </>
          )}
        </div>

        <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-deps">
          {cardTitle("Dependencies", scan?.status)}
          {!scan ? <div style={{ fontSize: 12, color: C.muted }}>No scan yet — GitHub scans every morning at 08:00 (OPS_INGEST_TOKEN).</div> : (
            <>
              <div style={{ fontSize: 12, marginBottom: 6 }}>{scan.title}</div>
              {(() => {
                const split = splitTotals(scanApps);
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 4 }}>
                    <TierLine tier="runtime" counts={split.runtime} />
                    <TierLine tier="build" counts={split.build} />
                  </div>
                );
              })()}
              <Line k="When" v={`${when(scan.created_at)} · ${ago(scan.created_at)}`} />
              <button onClick={() => { setKind("vuln_scan"); setOpsStatus(""); setPage(1); setOpen(scan.id); }} style={{ ...S.btn, ...S.btnGhost, fontSize: 12, padding: "5px 10px", marginTop: 6 }}>
                What needs fixing →
              </button>
            </>
          )}
        </div>

        <div style={{ ...S.card, marginBottom: 0 }} data-testid="card-backup">
          {cardTitle("Last weekly backup", summary?.backup?.status)}
          {!summary?.backup ? <div style={{ fontSize: 12, color: C.muted }}>None recorded yet — GitHub backs the database up every week, on Sunday at 00:00 Nairobi (docs/BACKUPS.md: the secrets, then OPS_INGEST_TOKEN to record it here).</div> : (
            <>
              <div style={{ fontSize: 12, marginBottom: 4 }}>{summary.backup.title}</div>
              <Line k="When" v={`${when(summary.backup.created_at)} · ${ago(summary.backup.created_at)}`} />
              <BackupDetails ev={summary.backup} />
            </>
          )}
          {summary?.uptime && <Line k="Last outage" v={`${summary.uptime.title} · ${ago(summary.uptime.created_at)}`} />}
        </div>

        <TrafficCard t={summary?.traffic} />
        <SupabaseCard m={summary?.traffic?.supabase} />
      </div>

      <div style={S.card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>History</div>
          <div className="sp-tab-bar" style={{ marginBottom: 0 }}>
            {([["", "All"], ["deploy_check", "Deploy checks"], ["vuln_scan", "Dependency scans"], ["backup", "Backups"], ["uptime", "Outages"], ["canary", "Checkout canary"], ["boot", "Server starts"]] as const).map(([k, l]) => (
              <button key={k || "all"} data-testid={`ops-filter-${k || "all"}`} onClick={() => { setKind(k); setPage(1); }}
                style={{ ...S.tab, ...(kind === k ? S.tabActive : {}) }}>{l}</button>
            ))}
          </div>
        </div>
        {(() => {
          // A status breakdown for the selected group (counts stay by-kind, so they don't collapse when a status is picked),
          // doubling as a filter: tap OK / Warn / Fail to narrow the list to that status within the group.
          const sc = list?.statusCounts;
          const all = sc ? (sc.ok ?? 0) + (sc.warn ?? 0) + (sc.fail ?? 0) : null;
          const chips: Array<["" | Status, string, number | null, string]> = [
            ["", "All", all, C.text ?? "#dbe3f0"],
            ["ok", "OK", sc?.ok ?? null, STATUS_COLOUR.ok],
            ["warn", "Warn", sc?.warn ?? null, STATUS_COLOUR.warn],
            ["fail", "Fail", sc?.fail ?? null, STATUS_COLOUR.fail],
          ];
          return (
            <div data-testid="ops-status-chips" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              {chips.map(([st, label, n, col]) => {
                const sel = opsStatus === st;
                return (
                  <button key={st || "all"} data-testid={`ops-status-${st || "all"}`} onClick={() => { setOpsStatus(st); setPage(1); }}
                    aria-pressed={sel}
                    style={{ fontSize: 12, padding: "4px 11px", borderRadius: 999, cursor: "pointer", fontFamily: "inherit",
                      border: `1px solid ${sel ? col : C.border}`, background: sel ? `${col}22` : "transparent",
                      color: sel ? col : C.muted, fontWeight: sel ? 600 : 400, fontVariantNumeric: "tabular-nums" }}>
                    {label}{n != null ? ` ${n}` : ""}
                  </button>
                );
              })}
            </div>
          );
        })()}
        {listError && <div style={{ fontSize: 13, color: C.danger, marginTop: 10 }}>{listError}</div>}
        {!list && !listError && <div style={{ color: C.muted, fontSize: 13, marginTop: 10 }}>Loading…</div>}
        {list && !items.length && <div style={{ color: C.muted, fontSize: 13, marginTop: 10 }}>Nothing recorded yet.</div>}
        {items.map((ev) => (
          <div key={ev.id} data-testid="ops-event" style={{ borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
            <button onClick={() => setOpen(open === ev.id ? null : ev.id)} aria-expanded={open === ev.id}
              style={{ display: "flex", gap: 12, alignItems: "center", width: "100%", background: "transparent", border: "none", color: C.text, cursor: "pointer", textAlign: "left", fontFamily: "inherit", padding: 0 }}>
              <StatusBadge status={ev.status} />
              <span style={{ fontSize: 11, color: C.muted, width: 110, flexShrink: 0 }}>{KIND_LABEL[ev.kind] ?? ev.kind}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{ev.title}</span>
              <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }} title={when(ev.created_at)}>{ago(ev.created_at)}</span>
              <span style={{ color: C.muted, fontSize: 11 }}>{open === ev.id ? "▲" : "▼"}</span>
            </button>
            {open === ev.id && (
              <div style={{ padding: "8px 0 4px 4px" }}>
                <Line k="When" v={when(ev.created_at)} />
                <Line k="From" v={ev.source} />
                {ev.commit && ev.kind !== "boot" && <Line k="Commit" v={<span style={mono}>{ev.commit}</span>} />}
                <Details ev={ev} />
              </div>
            )}
          </div>
        ))}
        <AdminPager paged={paged} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} sizes={OPS_SIZES} />
      </div>
    </div>
  );
}
