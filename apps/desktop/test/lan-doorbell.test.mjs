// Reliability backlog #2 — the branch-server LAN doorbell.
//
// The server→peer leg used to be poll-only (GET /node/live every 20 s for config, POST /node/since every 30 s for other
// tills' sales). The doorbell replaces both with ONE long-poll that returns the instant a change the peer cares about
// lands, and is otherwise held until a keepalive. This proves the two pieces that carry the logic:
//
//   nodeDoorbell.js        (server core)  — waitForChange / bumpSales / ringConfig, the two independent cursors, the
//                                            keepalive, and that a held request is freed on cancel (no leak).
//   nodeDoorbellClient.js  (peer loop)    — holds the long-poll, pulls ONLY the leg that moved, tracks health so the
//                                            fallback timers stand down, and heals (a failed sales pull is retried; a
//                                            down doorbell drops health so the old timers take over).
//
// Drives the REAL compiled dist/main modules. nodeDoorbell imports nothing, so it loads bare. nodeDoorbellClient's
// boundaries (nodeClient / lanTls / logFile) are shimmed at module resolution so the loop can be driven with a scripted
// lanFetch — no real TLS server. The real route in nodeServer.ts is thin glue over waitForChange (held → cancel on
// 'close' → json); Saturday's two-till rig test is its end-to-end gate.
//
// MUTATIONS TO CONFIRM BITE:
//   - waitForChange returns held promise even when live > sinceLive            → "returns at once when ahead" fails
//   - bumpSales without wakeAll()                                              → "a sale wakes a held request" fails
//   - the client advances lastSales before the pull (not after)               → "a failed sales pull is retried" fails
//   - the client leaves healthyUntil set on a down doorbell                    → "a down doorbell drops health" fails
//   - the client pulls both legs on any change (not only the one that moved)   → "pulls only the leg that moved" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/lan-doorbell.test.mjs

import fs from 'fs';
import os from 'os';
import path from 'path';
import Module from 'module';
import assert from 'assert';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swiftpos-doorbell-'));

if (!fs.existsSync(path.join(dist, 'nodeDoorbell.js')) || !fs.existsSync(path.join(dist, 'nodeDoorbellClient.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The doorbell's own timers are unref'd (in production they must never keep Electron alive). A couple of test cases
// await a promise that only an unref'd timer resolves, so hold the event loop open for the whole run, then release it.
const keepLoopAlive = setInterval(() => {}, 1 << 30);
async function waitFor(pred, ms = 2_000, label = 'condition') {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (pred()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${label}`);
}

// ── Section A — the server core (nodeDoorbell.js), loaded bare ───────────────────────────────────────────────────────
{
  const D = await import(pathToFileURL(path.join(dist, 'nodeDoorbell.js')).href);

  // A live getter the test controls, so waitForChange reads the "current" live_log max each time.
  let liveNow = 0;
  const liveSeqNow = () => liveNow;

  // 1) Ahead on the live cursor → resolves at once, no waiter registered.
  D._resetDoorbell();
  liveNow = 5;
  {
    const { promise } = D.waitForChange(3, 0, 0, liveSeqNow, 10_000);
    const c = await promise;
    ok(c.live === 5 && c.sales === 0 && c.tabs === 0, 'returns at once when ahead on live');
    ok(D._waiterCount() === 0, 'an immediate answer registers no waiter');
  }

  // 2) Ahead on the sales cursor → resolves at once.
  D._resetDoorbell();
  liveNow = 0;
  D.bumpSales();   // salesSeq → 1
  {
    const { promise } = D.waitForChange(0, 0, 0, liveSeqNow, 10_000);
    const c = await promise;
    ok(c.sales === 1, 'returns at once when ahead on sales');
  }

  // 3) Level pegging → held, then a sale wakes it with the new sales value.
  D._resetDoorbell();
  liveNow = 2;
  {
    const { promise } = D.waitForChange(2, 0, 0, liveSeqNow, 10_000);
    await waitFor(() => D._waiterCount() === 1, 1_000, 'the request to be held');
    ok(D._waiterCount() === 1, 'a request with nothing new is held');
    D.bumpSales();   // salesSeq → 1
    const c = await promise;
    ok(c.sales === 1 && c.live === 2, 'a sale wakes a held request (sales leg only moved)');
    ok(D._waiterCount() === 0, 'waking a request frees its slot');
  }

  // 4) A config change (live_log advanced) wakes a held request — it re-reads live through the getter.
  D._resetDoorbell();
  liveNow = 4;
  {
    const { promise } = D.waitForChange(4, 0, 0, liveSeqNow, 10_000);
    await waitFor(() => D._waiterCount() === 1, 1_000, 'the request to be held');
    liveNow = 7;         // the server applied config changes
    D.ringConfig();
    const c = await promise;
    ok(c.live === 7, 'a config ring wakes a held request with the new live cursor');
    ok(c.sales === 0 && c.tabs === 0, 'sales and tabs cursors are unchanged by a config ring (independent cursors)');
  }

  // 5) Nothing happens → the keepalive returns the unchanged cursors after holdMs.
  D._resetDoorbell();
  liveNow = 9;
  {
    const t0 = Date.now();
    const { promise } = D.waitForChange(9, 0, 0, liveSeqNow, 60);
    const c = await promise;
    ok(Date.now() - t0 >= 50, 'the keepalive waits out holdMs');
    ok(c.live === 9 && c.sales === 0 && c.tabs === 0, 'the keepalive returns the cursors unchanged');
    ok(D._waiterCount() === 0, 'the keepalive frees its slot');
  }

  // 6) A peer that hangs up → cancel frees the waiter and its timer (no leak).
  D._resetDoorbell();
  liveNow = 1;
  {
    const { cancel } = D.waitForChange(1, 0, 0, liveSeqNow, 10_000);
    await waitFor(() => D._waiterCount() === 1, 1_000, 'the request to be held');
    cancel();
    ok(D._waiterCount() === 0, 'cancel frees a held request (hang-up never leaks)');
    // A later ring must not touch the cancelled waiter.
    D.bumpSales();
    ok(D._waiterCount() === 0, 'a ring after cancel touches nothing');
  }

  // 7) backlog #5 — the tabs leg: a tab change wakes a held request on the tabs cursor alone, independent of live/sales.
  D._resetDoorbell();
  liveNow = 3;
  {
    const { promise } = D.waitForChange(3, 0, 0, liveSeqNow, 10_000);
    await waitFor(() => D._waiterCount() === 1, 1_000, 'the request to be held');
    D.bumpTabs();   // tabsSeq → 1
    const c = await promise;
    ok(c.tabs === 1, 'a tab change wakes a held request on the tabs cursor');
    ok(c.live === 3 && c.sales === 0, 'a tab change leaves live and sales untouched (three independent cursors)');
    ok(D._waiterCount() === 0, 'waking on tabs frees the slot');
  }

  // 8) Already ahead on tabs → returns at once.
  D._resetDoorbell();
  liveNow = 0;
  D.bumpTabs();   // tabsSeq → 1
  {
    const { promise } = D.waitForChange(0, 0, 0, liveSeqNow, 10_000);
    const c = await promise;
    ok(c.tabs === 1, 'returns at once when ahead on tabs');
  }

  D._resetDoorbell();
  console.log('  Section A (server core): ok');
}

// ── Section B — the peer loop (nodeDoorbellClient.js), boundaries shimmed ────────────────────────────────────────────
{
  // A scripted lanFetch: each call records the parsed query and returns the next scripted answer (the last repeats).
  const fetchCalls = [];
  let script = [];     // [{ ok, status, live, sales, tabs }]
  let fetchGate = null; // when set, each fetch awaits it (so the test can step the loop)
  const lanTlsShim = w('lanTls.cjs', `
    module.exports = {
      lanFetch: async (url, init) => globalThis.__doorbellFetch(url, init),
    };`);
  const nodeClientShim = w('nodeClient.cjs', `
    module.exports = { nodeUrl: () => 'https://127.0.0.1:1', nodeHeaders: () => ({}) };`);
  const logLines = [];
  const logFileShim = w('logFile.cjs', `
    module.exports = { logLine: (tag, line) => globalThis.__doorbellLog(tag, line) };`);
  globalThis.__doorbellLog = (_tag, line) => logLines.push(line);
  globalThis.__doorbellFetch = async (url, _init) => {
    const u = new URL(String(url));
    fetchCalls.push({ live: Number(u.searchParams.get('live')), sales: Number(u.searchParams.get('sales')),
                      tabs: Number(u.searchParams.get('tabs')) });
    if (fetchGate) await fetchGate;
    const s = script[Math.min(fetchCalls.length - 1, script.length - 1)] ?? { ok: true, status: 200, live: 0, sales: 0, tabs: 0 };
    return { ok: s.ok !== false, status: s.status ?? 200,
             json: async () => ({ live: s.live ?? 0, sales: s.sales ?? 0, tabs: s.tabs ?? 0 }) };
  };

  const map = { './lanTls': lanTlsShim, './nodeClient': nodeClientShim, './logFile': logFileShim };
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    const fromDist = parent?.filename?.startsWith(dist);
    if (fromDist && map[req]) return map[req];
    return origResolve.call(this, req, parent, ...rest);
  };

  const C = await import(pathToFileURL(path.join(dist, 'nodeDoorbellClient.js')).href);

  // Deps the loop orchestrates.
  let peer = true;
  let applied = 0;
  const pulls = { config: 0, sales: 0, tabs: 0 };
  let salesThrows = false;
  let tabsThrows = false;
  const deps = {
    isPeer: () => peer,
    appliedLiveSeq: () => applied,
    pullConfig: async () => { pulls.config++; applied = Math.max(applied, lastServedLive); },
    pullSales: async () => { pulls.sales++; if (salesThrows) throw new Error('pull failed'); },
    pullTabs: async () => { pulls.tabs++; if (tabsThrows) throw new Error('tabs pull failed'); },
  };
  let lastServedLive = 0;
  const resetCounters = () => { fetchCalls.length = 0; pulls.config = 0; pulls.sales = 0; pulls.tabs = 0; };
  // After stop, an iteration already past the while-check can still finish one fetch+pull and then its MIN_GAP sleep
  // (500 ms) before it exits — settle past that so the next case's counters are not polluted by stale activity.
  const stopAndSettle = async () => { C.stopDoorbellClient(); await sleep(650); };

  // 1) Not a peer → the loop makes no server call and stays unhealthy.
  peer = false;
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await sleep(120);
  ok(fetchCalls.length === 0, 'a non-peer holds no doorbell');
  ok(C.doorbellHealthy() === false, 'a non-peer is never "healthy"');
  await stopAndSettle();

  // 2) A config change (live ahead of applied) → pullConfig only, and the doorbell is healthy.
  peer = true; applied = 3; lastServedLive = 5;
  resetCounters();
  script = [{ ok: true, live: 5, sales: 0 }];   // live 5 > applied 3; sales 0 == lastSales 0
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.config >= 1, 2_000, 'a config pull');
  ok(pulls.config >= 1, 'a live cursor ahead of applied pulls config');
  ok(pulls.sales === 0, 'pulls only the leg that moved (no sales pull for a config change)');
  await waitFor(() => C.doorbellHealthy(), 1_000, 'health after a 200');
  ok(C.doorbellHealthy() === true, 'a 200 makes the doorbell healthy (fallback timers stand down)');
  await stopAndSettle();

  // 3) A sale (sales ahead of lastSales) → pullSales only, and lastSales advances so the NEXT request carries it.
  peer = true; applied = 9; lastServedLive = 9;
  resetCounters();
  script = [{ ok: true, live: 9, sales: 1 }];   // live == applied (no config), sales 1 > lastSales 0
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.sales >= 1, 2_000, 'a sales pull');
  ok(pulls.sales >= 1, 'a sales flag ahead of lastSales pulls the distribution');
  ok(pulls.config === 0, 'pulls only the leg that moved (no config pull for a sale)');
  await waitFor(() => fetchCalls.some((c) => c.sales === 1), 2_000, 'the next request to carry sales=1');
  ok(fetchCalls.some((c) => c.sales === 1), 'a successful sales pull advances lastSales (next request carries it)');
  await stopAndSettle();

  // 4) A sales pull that THROWS must not advance lastSales — the next request still carries the old value, so the
  //    change is retried rather than lost.
  peer = true; applied = 9; lastServedLive = 9; salesThrows = true;
  resetCounters();
  script = [{ ok: true, live: 9, sales: 1 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.sales >= 2, 3_000, 'the sales pull to be retried');
  ok(fetchCalls.every((c) => c.sales === 0), 'a failed sales pull is retried (lastSales never advances past the unpulled change)');
  await stopAndSettle();
  salesThrows = false;

  // 5) A down doorbell (non-2xx) drops health so the old timers take over, and it is logged once.
  peer = true; applied = 1; lastServedLive = 1;
  resetCounters(); logLines.length = 0;
  script = [{ ok: false, status: 404 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => fetchCalls.length >= 1, 2_000, 'the first request');
  await sleep(50);
  ok(C.doorbellHealthy() === false, 'a down doorbell drops health (fallback timers resume)');
  ok(logLines.some((l) => /paused/.test(l)), 'a down doorbell is logged once');
  await stopAndSettle();

  // 6) stop ends the loop — no further requests after it is stopped.
  peer = true; applied = 0; lastServedLive = 0;
  script = [{ ok: true, live: 0, sales: 0 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await sleep(100);
  C.stopDoorbellClient();
  const n = fetchCalls.length;
  await sleep(300);
  ok(fetchCalls.length <= n + 1, 'stop ends the loop (at most one in-flight request finishes)');
  await stopAndSettle();

  // 7) backlog #5 — the tabs mirror is SEEDED once on connect (even when the cursor never moves), then not re-pulled
  //    while it stays put: a promoted peer must hold the open tabs even if none changed while it was up.
  peer = true; applied = 4; lastServedLive = 4;
  resetCounters();
  script = [{ ok: true, live: 4, sales: 0, tabs: 0 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.tabs >= 1, 2_000, 'the seed tabs pull');
  ok(pulls.tabs >= 1, 'the open-tabs mirror is seeded once on connect');
  await sleep(700);   // several more keepalives
  ok(pulls.tabs === 1, 'a settled tabs cursor is not re-pulled (seed once, then only on a change)');
  ok(pulls.config === 0 && pulls.sales === 0, 'seeding tabs pulls neither config nor sales');
  await stopAndSettle();

  // 8) A tab change (tabs cursor advances past the seeded value) → pullTabs again, and lastTabs advances so the next
  //    request carries it.
  peer = true; applied = 9; lastServedLive = 9;
  resetCounters();
  script = [{ ok: true, live: 9, sales: 0, tabs: 5 }, { ok: true, live: 9, sales: 0, tabs: 5 }, { ok: true, live: 9, sales: 0, tabs: 6 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.tabs >= 2, 3_000, 'a tabs re-pull after the cursor advanced');
  ok(pulls.tabs >= 2, 'a tabs cursor ahead of the seeded value re-pulls the mirror');
  await waitFor(() => fetchCalls.some((c) => c.tabs === 6), 2_000, 'the next request to carry tabs=6');
  ok(fetchCalls.some((c) => c.tabs === 6), 'a successful tabs pull advances lastTabs (next request carries it)');
  ok(pulls.sales === 0, 'a tab change does not pull sales');
  await stopAndSettle();

  // 9) A tabs pull that THROWS never advances lastTabs (and never marks the mirror seeded) — the snapshot is retried,
  //    so a crash-promoted peer cannot be left holding a half-missed mirror.
  peer = true; applied = 9; lastServedLive = 9; tabsThrows = true;
  resetCounters();
  script = [{ ok: true, live: 9, sales: 0, tabs: 2 }];
  C._resetDoorbellClient();
  C.startDoorbellClient(deps);
  await waitFor(() => pulls.tabs >= 2, 3_000, 'the tabs pull to be retried');
  ok(fetchCalls.every((c) => c.tabs === 0), 'a failed tabs pull is retried (lastTabs never advances past the unpulled snapshot)');
  await stopAndSettle();
  tabsThrows = false;

  Module._resolveFilename = origResolve;
  C._resetDoorbellClient();
  console.log('  Section B (peer loop): ok');
}

function w(name, src) {
  const p = path.join(tmp, name);
  fs.writeFileSync(p, src);
  return p;
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
clearInterval(keepLoopAlive);
console.log(`lan-doorbell: ${passed} checks passed`);
