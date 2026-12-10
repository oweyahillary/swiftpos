/**
 * nodeDoorbell.ts — the branch server's LAN doorbell (reliability backlog #2).
 *
 * The cloud→branch-server leg is already an instant WebSocket doorbell (liveSync.ts). The server→peer leg was poll-only:
 * a peer till asked GET /node/live every 20 s (config: menu/staff/money) and POST /node/since every 30 s (other tills'
 * sales). This closes that gap WITHOUT adding server calls — the opposite: a peer holds ONE long-poll here instead of two
 * timers, and the server answers the instant something the peer cares about changes.
 *
 * Owner, 2026-12-10: "the best that won't overload the server … very few server calls unless it's important, not every
 * 10 sec." So: a held request (a hanging GET) returns at once when a change lands, and otherwise is held until HOLD_MS and
 * returns the current cursors unchanged (a keepalive). One idle peer is therefore ONE request per ~HOLD_MS, fewer than the
 * old 20 s/30 s pair, and a real change still reaches it in about a second. It rides the SAME pinned-TLS HTTP both the
 * desktop peer (lanFetch) and — were it ever a replica — a tablet already speak, so there is no second transport to pin.
 *
 * THREE independent cursors, so a peer pulls only the leg that moved (never all three for one change):
 *   live  — the live_log's max lseq (config changes the server applied). The peer passes the lseq it has applied; the
 *           server holds until its own max exceeds it. The current value is read through an injected getter (liveSeqNow),
 *           so this module imports nothing from liveSync — no cycle.
 *   sales — a monotonic DIRTY FLAG bumped whenever a replicable row lands on the server (a peer's sale ingested, or the
 *           server's own sale numbered). It is NOT a cursor the peer tracks for correctness: on a change the peer runs its
 *           ordinary distribution pull, which carries its own per-origin cursors. The peer only remembers the last value
 *           it saw, to tell a real change from a keepalive.
 *   tabs  — a monotonic DIRTY FLAG bumped whenever an open held order (a "tab") changes on the server (opened, edited,
 *           charged or cleared — nodeTabs.ts). On a change a desktop peer re-pulls GET /node/tabs and replaces its
 *           read-only mirror (nodeTabs.replaceBranchTabs), so a peer PROMOTED after the server crashes already holds the
 *           branch's open floor orders. Like `sales`, it's a dirty flag, not a correctness cursor (the pull is a whole
 *           snapshot); the peer only remembers the last value to tell a change from a keepalive.
 *
 * Pure in-process state (no IO, no DB): the endpoint in nodeServer.ts drives it, the ring sites (appendLiveLog for config,
 * the ingest path for sales, the /node/tabs routes for tabs) poke it, and tests drive it directly with a tiny HOLD_MS.
 */

/** How long a quiet long-poll is held before it returns the current cursors (a keepalive) and the peer re-opens. Well
 *  under any idle-socket timeout, and long enough that an idle peer's request rate is low. */
export const HOLD_MS = 50_000;

/** A held long-poll, waiting for the next change (or its keepalive timeout). */
interface Waiter {
  resolve: (v: DoorbellCursors) => void;
  timer: ReturnType<typeof setTimeout>;
  liveSeqNow: () => number;
}

export interface DoorbellCursors {
  /** The live_log max lseq now — config changes beyond the peer's applied lseq. */
  live: number;
  /** The sales dirty-flag now — a higher value than the peer last saw means pull the branch's new rows. */
  sales: number;
  /** The tabs dirty-flag now — a higher value than the peer last saw means re-pull the open-tabs snapshot. */
  tabs: number;
}

let salesSeq = 0;
let tabsSeq = 0;
const waiters = new Set<Waiter>();

/** Resolve one held request with the cursors as they stand now. */
function finish(w: Waiter): void {
  if (!waiters.has(w)) return;
  waiters.delete(w);
  clearTimeout(w.timer);
  w.resolve({ live: w.liveSeqNow(), sales: salesSeq, tabs: tabsSeq });
}

/** Wake every held request — a change (config, sales or tabs) just landed, or we are shutting down. */
function wakeAll(): void {
  for (const w of [...waiters]) finish(w);
}

/** A replicable row landed on the server (a peer's sale ingested, or the server's own numbered) — ring the sales leg. */
export function bumpSales(): void {
  salesSeq++;
  wakeAll();
}

/** An open held order (tab) changed on the server (opened, edited, charged or cleared) — ring the tabs leg. */
export function bumpTabs(): void {
  tabsSeq++;
  wakeAll();
}

/** The server applied a config change (live_log advanced) — ring the config leg. Waiters re-read the live seq themselves. */
export function ringConfig(): void {
  wakeAll();
}

/** The sales dirty flag as it stands (the endpoint seeds a peer's first answer with it). */
export function salesCursor(): number { return salesSeq; }

/** The tabs dirty flag as it stands. */
export function tabsCursor(): number { return tabsSeq; }

/**
 * Hold a peer's long-poll until a change it has not seen lands, or HOLD_MS passes (a keepalive). Returns at ONCE when the
 * live_log is already past `sinceLive` or the sales flag is already past `sinceSales` — so a peer that reconnects behind
 * the branch is answered immediately and catches up. `cancel` is wired to the request's 'close' so a peer that hangs up
 * (or times the request out) frees its slot and timer at once — a held request never leaks.
 */
export function waitForChange(
  sinceLive: number,
  sinceSales: number,
  sinceTabs: number,
  liveSeqNow: () => number,
  holdMs: number = HOLD_MS,
): { promise: Promise<DoorbellCursors>; cancel: () => void } {
  const live = liveSeqNow();
  if (live > sinceLive || salesSeq > sinceSales || tabsSeq > sinceTabs) {
    return { promise: Promise.resolve({ live, sales: salesSeq, tabs: tabsSeq }), cancel: () => {} };
  }
  let w: Waiter;
  const promise = new Promise<DoorbellCursors>((resolve) => {
    w = { resolve, liveSeqNow, timer: setTimeout(() => finish(w), holdMs) };
    if (typeof w.timer === 'object' && 'unref' in w.timer) (w.timer as { unref?: () => void }).unref?.();
    waiters.add(w);
  });
  return { promise, cancel: () => { if (waiters.has(w)) { waiters.delete(w); clearTimeout(w.timer); } } };
}

// ── tests ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function _waiterCount(): number { return waiters.size; }
export function _resetDoorbell(): void {
  for (const w of [...waiters]) { clearTimeout(w.timer); waiters.delete(w); }
  salesSeq = 0;
  tabsSeq = 0;
}
