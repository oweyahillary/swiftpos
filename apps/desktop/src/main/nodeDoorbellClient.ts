/**
 * nodeDoorbellClient.ts — the PEER side of the branch-server LAN doorbell (reliability backlog #2).
 *
 * A till behind a branch server (a peer) used to ask GET /node/live every 20 s and POST /node/since every 30 s. Instead
 * it now holds ONE long-poll here: GET /node/doorbell?live=<applied lseq>&sales=<last seen>. The server answers the
 * instant a config change it applied (live_log) or a sale from another till (the sales flag) lands, and otherwise holds
 * the request until the server's keepalive and returns the cursors unchanged. On a real change the peer runs ONLY the leg
 * that moved — catchUp for config, the distribution pull for sales — then re-opens the long-poll.
 *
 * Owner, 2026-12-10 ("very few server calls unless it's important, not every 10 sec"): an idle peer is one held request
 * per ~HOLD_MS (fewer calls than the old 20 s/30 s pair), and while the doorbell is healthy the two fallback timers stand
 * DOWN (doorbellHealthy()) — so the branch server is not polled at all when nothing is happening. If the doorbell cannot
 * be reached (an older server with no /doorbell → 404, a restart, the LAN dropping) the peer backs off and the fallback
 * timers take over until it is healthy again: the doorbell is a speed-up, never a single point of failure.
 *
 * Pure orchestration over injected deps (isPeer / appliedLiveSeq / pullConfig / pullSales) and the low-level LAN client
 * (nodeUrl, nodeHeaders, lanFetch) — it imports nothing from liveSync or index, so there is no cycle; index.ts wires it.
 */
import { nodeUrl, nodeHeaders } from './nodeClient';
import { lanFetch } from './lanTls';
import { logLine } from './logFile';
import { HOLD_MS } from './nodeDoorbell';

export interface DoorbellClientDeps {
  /** A till behind a branch server (role 'till' with a node_url). Only a peer holds the doorbell. */
  isPeer: () => boolean;
  /** The live_log lseq this peer has applied (liveSync) — the server holds until its own max exceeds it. */
  appliedLiveSeq: () => number;
  /** Take the config changes (liveSync.catchUp). Called only when the live cursor advanced. */
  pullConfig: () => Promise<unknown>;
  /** Pull the branch's new rows (the distribution pull). Called only when the sales flag advanced. */
  pullSales: () => Promise<unknown>;
  /** Re-pull the open-tabs snapshot into the local mirror (nodeTabsMirror). Called when the tabs flag advanced, and
   *  ONCE on each (re)connect to seed the mirror — a full snapshot, so it is safe to pull more often than strictly needed. */
  pullTabs: () => Promise<unknown>;
}

/** A little over the server's hold, so the keepalive always returns before the client times the request out. */
const REQUEST_TIMEOUT_MS = HOLD_MS + 10_000;
/** How long after a response the peer still counts the doorbell healthy (covers one whole hold window + slack). */
const HEALTHY_FOR_MS = HOLD_MS + 15_000;
/** Never re-open faster than this: a burst of changes during a pull coalesces into one re-open (no hot loop). */
const MIN_GAP_MS = 500;
/** Back-off while the doorbell is unreachable — the fallback timers carry the branch meanwhile. */
const BACKOFF_MS = [2_000, 5_000, 10_000, 20_000, 30_000];
const IDLE_RETRY_MS = 5_000;

let deps: DoorbellClientDeps | null = null;
let running = false;
let loopToken = 0;
let healthyUntil = 0;
let lastSales = 0;
let lastTabs = 0;
let seededTabs = false;   // the mirror is pulled once on each (re)connect, then on every tabs-cursor advance
let tries = 0;
let loggedDown = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => { const t = setTimeout(resolve, ms); (t as { unref?: () => void }).unref?.(); });
}

/** True while a long-poll answered within the last hold window — the 20 s config poll and the 30 s distribution pull skip
 *  their beat then, so a healthy doorbell replaces both timers rather than adding to them. */
export function doorbellHealthy(now = Date.now()): boolean { return now < healthyUntil; }

export function startDoorbellClient(d: DoorbellClientDeps): void {
  deps = d;
  if (running) return;
  running = true;
  const token = ++loopToken;
  void loop(token);
}

export function stopDoorbellClient(): void {
  running = false;
  loopToken++;               // any in-flight loop sees a stale token and exits
  healthyUntil = 0; lastSales = 0; lastTabs = 0; seededTabs = false; tries = 0; loggedDown = false;
}

async function loop(token: number): Promise<void> {
  while (running && token === loopToken) {
    const d = deps;
    if (!d?.isPeer()) { healthyUntil = 0; await sleep(IDLE_RETRY_MS); continue; }
    const base = nodeUrl();
    if (!base) { healthyUntil = 0; await sleep(IDLE_RETRY_MS); continue; }

    const startedAt = Date.now();
    try {
      const url = `${base}/node/doorbell?live=${encodeURIComponent(String(d.appliedLiveSeq()))}`
        + `&sales=${encodeURIComponent(String(lastSales))}&tabs=${encodeURIComponent(String(lastTabs))}`;
      const res = await lanFetch(url, { headers: nodeHeaders(), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) } as never);
      if (!res.ok) { await onDown(`HTTP ${res.status}`); continue; }
      const body = await res.json().catch(() => null) as { live?: unknown; sales?: unknown; tabs?: unknown } | null;
      if (tries > 0 || loggedDown) { logLine('node', 'the branch server\'s instant updates are on (doorbell)'); tries = 0; loggedDown = false; }
      healthyUntil = Date.now() + HEALTHY_FOR_MS;

      // Config heals itself: catchUp advances the applied lseq on success, so a failed pull simply re-triggers on the next
      // keepalive (the cursor we send is still behind). Sales tracks lastSales HERE, so only advance it once the pull
      // succeeded — a thrown pull leaves lastSales behind and the next answer (a change or the keepalive) retries it.
      const live = Number(body?.live);
      const sales = Number(body?.sales);
      const tabs = Number(body?.tabs);
      if (Number.isFinite(live) && live > d.appliedLiveSeq()) { try { await d.pullConfig(); } catch { /* the next ring */ } }
      if (Number.isFinite(sales) && sales > lastSales) { try { await d.pullSales(); lastSales = sales; } catch { /* the next ring */ } }
      // Tabs: seed the mirror ONCE per connect (the server may hold open tabs whose cursor never moves while we are up —
      // after a node restart its flag resets to 0), then re-pull whenever the flag advances. lastTabs advances only on a
      // successful pull, same as sales. A re-connect (onDown) clears the seed so the shadow is refreshed when it returns.
      if (!seededTabs) { try { await d.pullTabs(); seededTabs = true; if (Number.isFinite(tabs)) lastTabs = tabs; } catch { /* retry next answer */ } }
      else if (Number.isFinite(tabs) && tabs > lastTabs) { try { await d.pullTabs(); lastTabs = tabs; } catch { /* the next ring */ } }

      const gap = MIN_GAP_MS - (Date.now() - startedAt);
      if (gap > 0) await sleep(gap);
    } catch (e) {
      const name = (e as { name?: string })?.name;
      await onDown(name === 'TimeoutError' || name === 'AbortError' ? 'no answer in time' : String((e as { message?: string })?.message ?? e));
    }
  }
}

async function onDown(why: string): Promise<void> {
  healthyUntil = 0;   // the fallback timers take over until a long-poll answers again
  seededTabs = false; // re-seed the open-tabs mirror when the doorbell returns (the server may have restarted)
  if (!loggedDown) { logLine('node', `the branch server's instant updates paused (${why}) — checking the old way until it is back`); loggedDown = true; }
  await sleep(BACKOFF_MS[Math.min(tries++, BACKOFF_MS.length - 1)]);
}

/** Tests only. */
export function _resetDoorbellClient(): void { stopDoorbellClient(); deps = null; }
