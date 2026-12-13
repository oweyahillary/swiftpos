/**
 * canaryView.ts — Observability Slice B (docs/SCOPE-OBSERVABILITY.md §4): the PURE health reading behind the System
 * page's checkout-canary tile. Kept out of SystemPage.tsx so the offline test drives it directly
 * (tests/observability-canary.test.mjs) with no React.
 *
 * The tile answers one question: can a sale go through right now? It reads the LATEST canary run (heartbeat or a
 * break/recovery transition — opsAdmin /summary.canary) and turns it into a colour, an age and a one-line summary.
 *
 * Silence outranks the last status on purpose: a canary that stopped running (its schedule disabled, a secret removed,
 * the workflow erroring) leaves a stale OK behind — which tells us NOTHING about whether checkout still works — so a
 * stale run goes red, not green.
 */

/**
 * The gap, in minutes, after which the canary is treated as SILENT (red). It runs every 15 minutes, but GitHub's
 * scheduled runs drift several minutes late under load, so a tight 15–20 min window would flap on ordinary jitter.
 * 40 min tolerates one fully missed cycle plus drift, and still catches a canary that has genuinely stopped.
 */
export const CANARY_STALE_MIN = 40;

export type CanaryState = 'none' | 'ok' | 'slow' | 'broken' | 'silent';
export type CanaryTone = 'ok' | 'warn' | 'down' | 'muted';

export interface CanaryEvent {
  status?: 'ok' | 'warn' | 'fail' | string;
  created_at?: string | null;
  details?: { elapsed_ms?: unknown; line?: unknown; run_url?: unknown } | null;
}

export interface CanaryHealth {
  state: CanaryState;
  tone: CanaryTone;
  ageMin: number | null;   // whole minutes since the last run; null when there is none or the timestamp is unreadable
  stale: boolean;          // older than staleMin → the canary has gone quiet
  summary: string;         // one line for the tile
}

/** Minutes since the run, floored and never negative (a clock-skewed future timestamp reads as 0). */
export function ageMinutes(createdAt: string | null | undefined, nowMs: number): number | null {
  if (!createdAt) return null;
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((nowMs - t) / 60_000));
}

/** The round-trip time the canary reported for its last run, or null when it is missing or not a finite number. */
export function roundTripMs(ev: CanaryEvent | null | undefined): number | null {
  const ms = ev?.details?.elapsed_ms;
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function canaryHealth(ev: CanaryEvent | null | undefined, nowMs: number, staleMin: number = CANARY_STALE_MIN): CanaryHealth {
  if (!ev || !ev.created_at) return { state: 'none', tone: 'muted', ageMin: null, stale: false, summary: 'No checkout canary run recorded yet.' };
  const ageMin = ageMinutes(ev.created_at, nowMs);
  const stale = ageMin != null && ageMin > staleMin;
  if (stale) return { state: 'silent', tone: 'down', ageMin, stale, summary: `No check in ${ageMin} min — the canary has gone quiet.` };
  if (ev.status === 'fail') return { state: 'broken', tone: 'down', ageMin, stale, summary: 'A test sale could not go through — checkout may be failing.' };
  if (ev.status === 'warn') return { state: 'slow', tone: 'warn', ageMin, stale, summary: 'Checkout works, but the last run was slow.' };
  return { state: 'ok', tone: 'ok', ageMin, stale, summary: 'A test sale went through — checkout is working.' };
}
