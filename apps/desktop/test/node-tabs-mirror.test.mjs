// Reliability backlog #5 — the open-tabs MIRROR (so a promoted peer keeps the branch's floor orders).
//
// Promotion (tech:promoteToNode) only runs when the old server is UNREACHABLE (the A22 split-brain guard), so a promoted
// peer can't pull tabs at that moment — it must already hold them, the same way it already holds the roster. A desktop
// peer therefore keeps a read-only shadow of the branch's open tabs, fed by the LAN doorbell's `tabs` cursor. This proves:
//
//   nodeTabs.js         (real, pure)        — replaceBranchTabs writes a whole-branch snapshot verbatim (cart kept as the
//                                             node's stored JSON text, not re-encoded), replaces (drops charged/cleared
//                                             tabs), is branch-scoped, and is atomic; clearAllLocks frees inherited locks.
//   nodeTabsMirror.js   (real, shimmed IO)  — pullTabsOnce mirrors only for a peer, no-ops for a node / standalone / an
//                                             unreachable server, and never wipes the shadow on a failed pull.
//
// Drives the REAL compiled dist/main modules on a real better-sqlite3 (replaceBranchTabs needs .transaction, which
// node:sqlite lacks — skip cleanly if better-sqlite3 is unavailable). The live cross-till behaviour is the Saturday rig.
//
// MUTATIONS TO CONFIRM BITE:
//   - replaceBranchTabs JSON.stringify(cart) always            → "cart is kept verbatim" fails (double-encoded)
//   - drop the DELETE in replaceBranchTabs                     → "a charged/cleared tab is dropped" fails
//   - replaceBranchTabs deletes ALL rows (not WHERE branch)    → "another branch's tabs are untouched" fails
//   - pullTabsOnce writes even when fetch returns null          → "an unreachable server leaves the shadow" fails
//   - pullTabsOnce mirrors on a node device                     → "a node never mirrors" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/node-tabs-mirror.test.mjs

import fs from 'fs';
import os from 'os';
import path from 'path';
import Module from 'module';
import assert from 'assert';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swiftpos-tabsmirror-'));

if (!fs.existsSync(path.join(dist, 'nodeTabs.js')) || !fs.existsSync(path.join(dist, 'nodeTabsMirror.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let Database;
try { Database = createRequire(import.meta.url)('better-sqlite3'); }
catch { console.log('node-tabs-mirror: SKIPPED (better-sqlite3 unavailable; replaceBranchTabs needs .transaction)'); process.exit(0); }

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const newDb = () => new Database(':memory:');
const tabsOf = (db, branch) => db.prepare(`SELECT * FROM node_tabs WHERE branch_id = ? ORDER BY id`).all(branch);

// A node snapshot row as GET /node/tabs lists it (TabRow + the computed `locked`); cart is the stored JSON TEXT.
const snap = (o) => ({
  id: o.id, branch_id: o.branch_id ?? 'B1', order_number: o.order_number ?? ('ORD-' + o.id),
  label: o.label ?? ('Table ' + o.id), order_type: o.order_type ?? 'dine_in', table_number: o.table_number ?? '',
  delivery_person: o.delivery_person ?? null, cart: o.cart ?? '[{"n":1}]', opened_by: o.opened_by ?? 'Jane',
  opened_at: o.opened_at ?? '2026-12-10T08:00:00.000Z', last_changed_by: o.last_changed_by ?? null,
  last_changed_at: o.last_changed_at ?? null, locked_by: o.locked_by ?? null, lock_expires: o.lock_expires ?? null,
  locked: o.locked ?? false,
});

// ── Section A — the pure persistence (nodeTabs.js, loaded bare) ──────────────────────────────────────────────────────
{
  const T = await import(pathToFileURL(path.join(dist, 'nodeTabs.js')).href);
  const db = newDb();
  T.ensureNodeTabs(db);

  // Seed a shadow: two tabs on B1 and one on B2 (another branch).
  T.replaceBranchTabs(db, 'B1', [snap({ id: 'a', cart: '[{"item":"fries","qty":2}]' }), snap({ id: 'b' })]);
  T.replaceBranchTabs(db, 'B2', [snap({ id: 'z', branch_id: 'B2' })]);
  ok(tabsOf(db, 'B1').length === 2, 'replaceBranchTabs writes the branch snapshot');
  ok(tabsOf(db, 'B2').length === 1, "another branch's tabs are a separate snapshot");

  // cart is kept verbatim — the node's stored JSON text, parsed once, must equal what we put in (never double-encoded).
  const a = tabsOf(db, 'B1').find((r) => r.id === 'a');
  ok(a.cart === '[{"item":"fries","qty":2}]', 'cart is kept verbatim (the stored JSON text, not re-encoded)');
  ok(JSON.parse(a.cart)[0].item === 'fries', 'the mirrored cart parses to the original (single-encoded)');

  // A fresh snapshot REPLACES: 'b' was charged/cleared (gone from the node), 'c' is new.
  T.replaceBranchTabs(db, 'B1', [snap({ id: 'a', cart: '[{"item":"fries","qty":3}]' }), snap({ id: 'c' })]);
  const ids = tabsOf(db, 'B1').map((r) => r.id);
  ok(ids.join(',') === 'a,c', 'a charged/cleared tab is dropped and a new one lands (the snapshot replaces)');
  ok(tabsOf(db, 'B1').find((r) => r.id === 'a').cart === '[{"item":"fries","qty":3}]', 'an edited tab mirrors its new cart');
  ok(tabsOf(db, 'B2').length === 1 && tabsOf(db, 'B2')[0].id === 'z', "another branch's tabs are untouched by a B1 replace");

  // An object cart (an older node, or a caller passing a value) is encoded exactly once as a fallback.
  T.replaceBranchTabs(db, 'B1', [snap({ id: 'a', cart: [{ item: 'cola' }] })]);
  ok(tabsOf(db, 'B1')[0].cart === '[{"item":"cola"}]', 'a non-string cart is encoded once (fallback)');

  // clearAllLocks frees inherited locks (promotion), leaving the tabs themselves intact.
  T.replaceBranchTabs(db, 'B1', [snap({ id: 'a', locked_by: 'dev-OTHER', lock_expires: '2099-01-01T00:00:00.000Z' })]);
  ok(tabsOf(db, 'B1')[0].locked_by === 'dev-OTHER', 'a mirrored tab keeps its lock columns');
  T.clearAllLocks(db);
  const cleared = tabsOf(db, 'B1')[0];
  ok(cleared.locked_by === null && cleared.lock_expires === null, 'clearAllLocks frees every lock (claimable at once)');
  ok(cleared.id === 'a' && cleared.order_number, 'clearAllLocks leaves the tab itself intact');

  db.close();
  console.log('  Section A (persistence): ok');
}

// ── Section B — the peer orchestration (nodeTabsMirror.js, IO shimmed) ───────────────────────────────────────────────
{
  const db = newDb();
  const T = await import(pathToFileURL(path.join(dist, 'nodeTabs.js')).href);
  T.ensureNodeTabs(db);
  globalThis.__mirrorDb = db;

  let cfg = { device_role: 'till', node_url: 'https://127.0.0.1:1', branch_id: 'B1' };
  let fetchResult = null;   // what fetchTabsFromNode returns
  globalThis.__mirrorCfg = () => cfg;
  globalThis.__mirrorFetch = async () => fetchResult;

  const w = (name, src) => { const p = path.join(tmp, name); fs.writeFileSync(p, src); return p; };
  const map = {
    './deviceConfig': w('deviceConfig.cjs', `module.exports = { getDeviceConfig: () => globalThis.__mirrorCfg(), isNodeRole: (r) => r === 'node' || r === 'office' };`),
    './nodeClient': w('nodeClient.cjs', `module.exports = { fetchTabsFromNode: async () => globalThis.__mirrorFetch() };`),
    './localDb': w('localDb.cjs', `module.exports = { getLocalDb: () => globalThis.__mirrorDb };`),
    './logFile': w('logFile.cjs', `module.exports = { logLine: () => {} };`),
  };
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    const fromDist = parent?.filename?.startsWith(dist);
    if (fromDist && map[req]) return map[req];
    return origResolve.call(this, req, parent, ...rest);
  };

  const M = await import(pathToFileURL(path.join(dist, 'nodeTabsMirror.js')).href);

  // A peer with a reachable server and a snapshot → mirrors it.
  cfg = { device_role: 'till', node_url: 'https://127.0.0.1:1', branch_id: 'B1' };
  fetchResult = [snap({ id: 'a' }), snap({ id: 'b' })];
  ok((await M.pullTabsOnce()) === true, 'a peer with a reachable server mirrors the tabs');
  ok(tabsOf(db, 'B1').length === 2, 'the mirror wrote the snapshot to the shadow');

  // An unreachable / refused server (null) → the shadow is left exactly as it was (never wiped).
  fetchResult = null;
  ok((await M.pullTabsOnce()) === false, 'an unreachable server is a no-op');
  ok(tabsOf(db, 'B1').length === 2, 'a failed pull leaves the existing shadow untouched (never wipes it)');

  // A node device never mirrors (it is the source of truth).
  cfg = { device_role: 'node', node_url: null, branch_id: 'B1' };
  fetchResult = [snap({ id: 'x' })];
  ok((await M.pullTabsOnce()) === false, 'a node never mirrors');
  ok(tabsOf(db, 'B1').length === 2, "a node's pullTabsOnce writes nothing");

  // A standalone till (no branch server) never mirrors.
  cfg = { device_role: 'till', node_url: null, branch_id: 'B1' };
  ok((await M.pullTabsOnce()) === false, 'a standalone till (no node_url) never mirrors');

  // An empty branch (all tabs charged/cleared) → the snapshot empties the shadow.
  cfg = { device_role: 'till', node_url: 'https://127.0.0.1:1', branch_id: 'B1' };
  fetchResult = [];
  ok((await M.pullTabsOnce()) === true, 'an empty snapshot still applies');
  ok(tabsOf(db, 'B1').length === 0, 'an empty branch empties the shadow');

  Module._resolveFilename = origResolve;
  db.close();
  console.log('  Section B (peer orchestration): ok');
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
console.log(`node-tabs-mirror: ${passed} checks passed`);
