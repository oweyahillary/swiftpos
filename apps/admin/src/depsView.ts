/**
 * depsView.ts — pure shaping for the System page's Dependencies panel (A525 vuln_scan events).
 *
 * The scan sums every app's vulnerabilities into one headline ("1 critical, 7 high …"), which reads as a
 * production fire even when the only critical is in a BUILD tool. This splits the apps by where their code
 * actually runs, so a build-time critical is shown for what it is, and turns a package's raw `fixAvailable`
 * into a plain one-line fix summary. Pure + unit-tested (tests/admin-deps-view.test.mjs); the component renders.
 */

export type Tier = "runtime" | "build";

/**
 * Where an app's dependencies run:
 *   • server    — runs in the cloud on its production deps (scanned --omit=dev): a vuln here is in production.
 *   • dashboard — the SPA ships to the browser: a vuln here reaches the client.
 *   • admin / desktop — the vulnerabilities are in the build toolchain (vite / electron-builder) that runs on
 *     the build machine, not on any client: a critical here is NOT a production fire.
 */
export const APP_TIER: Record<string, Tier> = { server: "runtime", dashboard: "runtime", admin: "build", desktop: "build" };

/** An app's tier. Anything unknown is treated as build-time (the cautious-for-alarm, not for security, default). */
export function appTier(app: string): Tier {
  return APP_TIER[app] === "runtime" ? "runtime" : "build";
}

export interface Fix { name: string; version: string; isSemVerMajor: boolean }
export type FixAvailable = Fix | boolean;
export type FixKind = "non-breaking" | "major" | "none";
export interface FixSummary { kind: FixKind; label: string; target: string | null }

/**
 * Turn npm audit's `fixAvailable` into a plain summary:
 *   • { …, isSemVerMajor:false } → a non-breaking upgrade to that version;
 *   • { …, isSemVerMajor:true }  → a major upgrade (test before release);
 *   • true                        → a non-breaking fix via `npm audit fix` (no named target);
 *   • false                       → no fix available yet.
 */
export function fixSummary(f: FixAvailable): FixSummary {
  if (f && typeof f === "object") {
    const target = `${f.name}@${f.version}`;
    return f.isSemVerMajor
      ? { kind: "major", label: "major upgrade — test before release", target }
      : { kind: "non-breaking", label: "non-breaking upgrade", target };
  }
  if (f === true) return { kind: "non-breaking", label: "non-breaking (npm audit fix)", target: null };
  return { kind: "none", label: "no fix available yet", target: null };
}

export type Counts = Record<string, number>;
export interface TierSplit { runtime: Counts; build: Counts }

export const SEVERITIES = ["critical", "high", "moderate", "low"] as const;

/** Sum the scanned apps' counts into Runtime vs Build-time totals. Apps that could not be scanned are skipped. */
export function splitTotals(apps: Record<string, { error?: string; counts?: Counts }> | null | undefined): TierSplit {
  const zero = (): Counts => ({ critical: 0, high: 0, moderate: 0, low: 0 });
  const out: TierSplit = { runtime: zero(), build: zero() };
  for (const [app, s] of Object.entries(apps ?? {})) {
    if (!s || s.error || !s.counts) continue;
    const bucket = out[appTier(app)];
    for (const sev of SEVERITIES) bucket[sev] += Number(s.counts[sev] ?? 0);
  }
  return out;
}

/** A critical or high — the honest "is this a fire" signal for a tier. */
export function hasSevere(c: Counts | null | undefined): boolean {
  return !!c && ((c.critical ?? 0) > 0 || (c.high ?? 0) > 0);
}

/** A severity's display order: critical (0) → high → moderate → low; anything unknown sorts last. */
export function severityRank(sev: string): number {
  const i = (SEVERITIES as readonly string[]).indexOf(sev);
  return i === -1 ? SEVERITIES.length : i;
}

/** Order packages for the fix list: worst severity first, and within a severity the direct dependencies first. Pure (no mutation). */
export function sortPkgs<T extends { severity: string; isDirect: boolean }>(pkgs: readonly T[]): T[] {
  return [...pkgs].sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || (Number(b.isDirect) - Number(a.isDirect)));
}

/** "1 critical, 7 high, 22 moderate", or "clean" when a tier carries nothing. */
export function countsLabel(c: Counts | null | undefined): string {
  const parts = SEVERITIES.filter((s) => (c?.[s] ?? 0) > 0).map((s) => `${c![s]} ${s}`);
  return parts.length ? parts.join(", ") : "clean";
}
