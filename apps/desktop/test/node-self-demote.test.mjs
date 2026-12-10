// Reliability backlog #6 — SCOPE-SERVER-HANDOVER Slice A, gate 3: a decommissioned branch server
// stands itself down on reconnect instead of fighting the new one (split-brain).
//
// A branch server dies, the owner opens a handover window, a peer is promoted and becomes the
// branch's confirmed server. If the old box comes back — merely unplugged, not dead — it is still
// role 'node', still serving and still beaconing. Once it can reach the cloud again it must learn
// the cloud no longer names it and step down. The decision is the cloud's (one-server-per-branch);
// this proves the client half:
//
//   decideSelfDemote   (pure)          — yields ONLY when a DIFFERENT device is the confirmed
//                                        server with no handover window open; never on doubt.
//   nodeSelfDemoteTick (wired, shimmed) — a yielding node stops serving (which drops the beacon)
//                                        and becomes a till; a till makes no cloud call at all.
//
// Drives the REAL compiled dist/main nodeSelfDemote.js with its IO shimmed (deviceConfig /
// nodeServer / syncEngine / logFile), the same harness as node-tabs-mirror. The live two-node
// scenario is the Saturday rig.
//
// MUTATIONS TO CONFIRM BITE:
//   - decideSelfDemote drop the `handoverWindowOpen` guard       → "a takeover in flight is not demoted" fails
//   - decideSelfDemote use held === myDeviceId (not !==)          → "the zombie yields" fails (and "me is not demoted" wrongly demotes)
//   - decideSelfDemote drop the `!held` guard                    → "nobody else confirmed → keep serving" fails
//   - selfDemoteIfYielded stop/save when decide is false         → the "keep serving" B-cases' stop count fails
//   - selfDemoteIfYielded fetch before the node guard            → "a till makes no cloud call" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/node-self-demote.test.mjs

import fs from 'fs';
import os from 'os';
import path from 'path';
import Module from 'module';
import assert from 'assert';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swiftpos-selfdemote-'));

if (!fs.existsSync(path.join(dist, 'nodeSelfDemote.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// Shim nodeSelfDemote's boundary modules (it imports these at module load).
globalThis.__sdCfg = null;
globalThis.__sdStatus = null;
globalThis.__sdStops = 0;
globalThis.__sdSaved = [];
globalThis.__sdFetches = 0;

const w = (name, src) => { const p = path.join(tmp, name); fs.writeFileSync(p, src); return p; };
const map = {
  './deviceConfig': w('deviceConfig.cjs',
    `module.exports = {
       getDeviceConfig: () => globalThis.__sdCfg,
       saveDeviceConfig: (p) => globalThis.__sdSaved.push(p),
       isNodeRole: (r) => r === 'node' || r === 'office',
     };`),
  './nodeServer': w('nodeServer.cjs', `module.exports = { stopNodeServer: () => { globalThis.__sdStops++; } };`),
  './syncEngine': w('syncEngine.cjs', `module.exports = { fetchServingStatus: async () => { globalThis.__sdFetches++; return globalThis.__sdStatus; } };`),
  './logFile': w('logFile.cjs', `module.exports = { logLine: () => {} };`),
};
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  const fromDist = parent?.filename?.startsWith(dist);
  if (fromDist && map[req]) return map[req];
  return origResolve.call(this, req, parent, ...rest);
};

const M = await import(pathToFileURL(path.join(dist, 'nodeSelfDemote.js')).href);
const status = (o) => ({ branchId: 'B1', confirmedServerDeviceId: null, handoverWindowOpen: false, ...o });

// ── Section A — the pure decision (decideSelfDemote) ─────────────────────────────────────────────────────────────────
{
  const d = (localRole, myDeviceId, s) => M.decideSelfDemote({ localRole, myDeviceId, status: s });

  ok(d('till', 'me', status({ confirmedServerDeviceId: 'other' })) === false, 'a plain till never self-demotes (it is not serving)');
  ok(d('node', 'me', null) === false, 'no authoritative answer (null) → keep serving');
  ok(d('node', 'me', status({ confirmedServerDeviceId: null })) === false, 'nobody else confirmed → keep serving');
  ok(d('node', 'me', status({ confirmedServerDeviceId: 'me' })) === false, 'the cloud still names me → keep serving');
  ok(d('node', 'me', status({ confirmedServerDeviceId: 'other', handoverWindowOpen: true })) === false,
    'a takeover in flight (handover window open) is not demoted — the just-promoted box must not yield before its own confirm lands');
  ok(d('node', 'me', status({ confirmedServerDeviceId: 'other', handoverWindowOpen: false })) === true,
    'the zombie yields: a DIFFERENT device is the confirmed server and no window is open');
  ok(d('node', null, status({ confirmedServerDeviceId: 'other' })) === false, 'no local device id → cannot compare → keep serving (fail-safe)');
  ok(d('office', 'me', status({ confirmedServerDeviceId: 'other' })) === true, 'an office server yields exactly like a node (isNodeRole covers both)');

  console.log('  Section A (decision): ok');
}

// ── Section B — the wired tick (nodeSelfDemoteTick, shimmed IO) ──────────────────────────────────────────────────────
{
  const reset = () => { globalThis.__sdStops = 0; globalThis.__sdSaved = []; globalThis.__sdFetches = 0; };

  // A node the cloud no longer names → stand down: stop serving (drops the beacon) and become a till.
  reset();
  globalThis.__sdCfg = { device_role: 'node', device_id: 'me' };
  globalThis.__sdStatus = status({ confirmedServerDeviceId: 'other', handoverWindowOpen: false });
  ok((await M.nodeSelfDemoteTick()) === true, 'a node the cloud moved away from stands itself down');
  ok(globalThis.__sdStops === 1, 'standing down stops the server (stopNodeServer also drops the beacon)');
  ok(globalThis.__sdSaved.length === 1 && globalThis.__sdSaved[0].device_role === 'till', 'it becomes a plain till');

  // A till makes NO cloud call — the node guard comes before fetchServingStatus.
  reset();
  globalThis.__sdCfg = { device_role: 'till', device_id: 'me' };
  globalThis.__sdStatus = status({ confirmedServerDeviceId: 'other' });
  ok((await M.nodeSelfDemoteTick()) === false, 'a till never self-demotes');
  ok(globalThis.__sdFetches === 0, 'a till makes no cloud call (the node guard is first)');
  ok(globalThis.__sdStops === 0, 'a till stops nothing');

  // A node that cannot get an answer (offline / error → null) keeps serving; it never wipes itself on doubt.
  reset();
  globalThis.__sdCfg = { device_role: 'node', device_id: 'me' };
  globalThis.__sdStatus = null;
  ok((await M.nodeSelfDemoteTick()) === false, 'a node with no cloud answer keeps serving');
  ok(globalThis.__sdFetches === 1 && globalThis.__sdStops === 0, 'it asked the cloud but stopped nothing (fail-safe on a blip)');

  // A node the cloud still names keeps serving.
  reset();
  globalThis.__sdCfg = { device_role: 'node', device_id: 'me' };
  globalThis.__sdStatus = status({ confirmedServerDeviceId: 'me' });
  ok((await M.nodeSelfDemoteTick()) === false, 'a node the cloud still names keeps serving');
  ok(globalThis.__sdStops === 0, 'the only server never stops itself');

  // A promotion in flight (handover window open, cloud still shows the old incumbent) → keep serving.
  reset();
  globalThis.__sdCfg = { device_role: 'node', device_id: 'me' };
  globalThis.__sdStatus = status({ confirmedServerDeviceId: 'other', handoverWindowOpen: true });
  ok((await M.nodeSelfDemoteTick()) === false, 'a node does not yield while a handover window is open');
  ok(globalThis.__sdStops === 0, 'a takeover in flight never trips a self-demote');

  console.log('  Section B (wired tick): ok');
}

Module._resolveFilename = origResolve;
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
console.log(`node-self-demote: ${passed} checks passed`);
