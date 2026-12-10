// Reliability backlog #6 — SCOPE-SERVER-HANDOVER Slice B: a peer re-pins a promoted server's NEW
// certificate by itself, but ONLY when the cloud attests it.
//
// Today a till follows its server to a new ADDRESS only when the certificate is the SAME one it
// pinned (A501); a new certificate is refused until a human re-pins. After a failover the promoted
// machine presents a fresh certificate, so the cloud now attests the branch's current server
// fingerprint and a peer re-pins against it. This proves:
//
//   nodeCertAdopt.js (pure)              — decideCertAdoption: keep (same cert) / adopt (cloud vouches) /
//                                          refuse (cloud down, or candidate ≠ attested). Never trusts on doubt.
//   nodeFollow.js    (real, IO shimmed)  — the cloud-attested re-pin path: adopt a new cert the cloud
//                                          vouches for (re-pin + rearm the outbox, a new source of truth);
//                                          refuse when the cloud is down or the cert is not attested; do
//                                          nothing when no cloud reader is wired.
//
// Drives the REAL compiled dist/main modules with their IO shimmed (deviceConfig / lanTls / nodeClient /
// nodeIngest / nodeHealth / serverBeacon / logFile) and the cloud read + the beacon listen injected via
// FollowDeps. The live two-till failover is the Saturday rig.
//
// MUTATIONS TO CONFIRM BITE:
//   - decideCertAdoption return 'adopt' when cloudFp is null      → "the cloud being down refuses" fails
//   - decideCertAdoption drop the candidateFp===cloudFp check     → "a cert the cloud does not attest is refused" fails
//   - nodeFollow adopt without rearmNodeOutbox                     → "a promoted machine re-offers every row" fails
//   - nodeFollow skip the pinnedFetch health proof                → "a cert that fails the TLS proof is not adopted" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/node-cert-adopt.test.mjs

import fs from 'fs';
import os from 'os';
import path from 'path';
import Module from 'module';
import assert from 'assert';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swiftpos-certadopt-'));

if (!fs.existsSync(path.join(dist, 'nodeCertAdopt.js')) || !fs.existsSync(path.join(dist, 'nodeFollow.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ── Section A — the pure decision (decideCertAdoption), imported bare (no deps) ──────────────────────────────────────
{
  const { decideCertAdoption } = await import(pathToFileURL(path.join(dist, 'nodeCertAdopt.js')).href);
  const d = (candidateFp, pinnedFp, cloudFp) => decideCertAdoption({ candidateFp, pinnedFp, cloudFp });

  ok(d('A', 'A', 'A') === 'keep', 'the same certificate → keep (A501 follows the address, no re-pin)');
  ok(d(null, 'A', 'B') === 'refuse', 'no candidate certificate → refuse');
  ok(d('B', null, 'B') === 'refuse', 'not pinned yet → refuse (the cloud-attested path is for a pinned till)');
  ok(d('B', 'A', null) === 'refuse', 'the cloud is unreachable / nothing attested → refuse (today\'s behaviour)');
  ok(d('B', 'A', 'B') === 'adopt', 'a new certificate the cloud attests → adopt');
  ok(d('B', 'A', 'C') === 'refuse', 'a new certificate the cloud does NOT attest → refuse (never trust an unvouched cert)');
  ok(d('A', 'A', 'B') === 'keep', 'same as the pin takes precedence even if the cloud shows another (no needless re-pin)');

  console.log('  Section A (decision): ok');
}

// ── Section B — the re-pin path (nodeFollow.followMovedServer, IO shimmed) ───────────────────────────────────────────
{
  // Controllable state the shims read.
  globalThis.__cfg = { device_role: 'till', node_url: 'http://10.0.0.9:4100', node_secret: 's', branch_id: 'B1' };
  globalThis.__pin = 'PIN_CERT';              // the certificate this till currently trusts
  globalThis.__heard = [];                    // what the beacon listen returns
  globalThis.__serverCert = { cert: 'NEW_CERT' };  // what readServerCert returns for a candidate
  globalThis.__healthOk = true;               // whether the pinnedFetch health proof succeeds
  globalThis.__saved = [];                    // saveDeviceConfig calls
  globalThis.__pins = [];                     // setTillPin calls
  globalThis.__rearms = 0;                    // rearmNodeOutbox calls

  // certFingerprint is the IDENTITY of the cert string here, so pinnedFp='PIN_CERT', candidateFp='NEW_CERT'.
  const w = (name, src) => { const p = path.join(tmp, name); fs.writeFileSync(p, src); return p; };
  const map = {
    './deviceConfig': w('deviceConfig.cjs',
      `module.exports = { getDeviceConfig: () => globalThis.__cfg, saveDeviceConfig: (p) => globalThis.__saved.push(p), isNodeRole: (r) => r === 'node' || r === 'office' };`),
    './lanTls': w('lanTls.cjs',
      `module.exports = {
         tillPin: () => globalThis.__pin,
         securityCode: (c) => c ? 'CODE(' + c + ')' : null,
         readServerCert: async () => globalThis.__serverCert,
         certDer: (c) => c ? Buffer.from(String(c)) : null,
         certFingerprint: (c) => c == null ? null : String(c),
         pinnedFetch: async () => ({ ok: globalThis.__healthOk, json: async () => ({ device_id: 'NEW-MACHINE' }), body: { cancel: async () => {} } }),
         setTillPin: (pem, opts) => globalThis.__pins.push({ pem, opts }),
       };`),
    './serverBeacon': w('serverBeacon.cjs', `module.exports = { listenForServers: async () => globalThis.__heard };`),
    './nodeClient': w('nodeClient.cjs', `module.exports = { nodeHeaders: () => ({}) };`),
    './nodeIngest': w('nodeIngest.cjs', `module.exports = { adoptNodeTarget: () => {}, nodeTargetKey: () => 'k', rearmNodeOutbox: () => { globalThis.__rearms++; } };`),
    './nodeHealth': w('nodeHealth.cjs', `module.exports = { channelState: () => ({ failures: 9 }), serverInfo: () => ({ device_id: 'OLD-MACHINE' }), noteServerInfo: () => {} };`),
    './logFile': w('logFile.cjs', `module.exports = { logLine: () => {} };`),
  };
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    const fromDist = parent?.filename?.startsWith(dist);
    if (fromDist && map[req]) return map[req];
    return origResolve.call(this, req, parent, ...rest);
  };

  const { followMovedServer, _resetFollow } = await import(pathToFileURL(path.join(dist, 'nodeFollow.js')).href);

  // A beacon for the PROMOTED machine: a new address with a NEW security code (≠ our pin's code).
  const promoted = { url: 'http://10.0.0.20:4100', ip: '10.0.0.20', port: 4100, business: null, server: null, fp: 'NEW-CODE' };
  const run = (fetchCloudFp) => followMovedServer({ force: true, now: 1_000_000, listen: async () => globalThis.__heard, fetchCloudFp });
  const reset = () => { globalThis.__saved = []; globalThis.__pins = []; globalThis.__rearms = 0; globalThis.__healthOk = true; globalThis.__serverCert = { cert: 'NEW_CERT' }; _resetFollow(); };

  // The cloud attests exactly the promoted machine's certificate → adopt, re-pin, rearm.
  reset();
  globalThis.__heard = [promoted];
  let r = await run(async () => ({ fingerprint: 'NEW_CERT' }));
  ok(r.outcome === 'adopted' && r.url === promoted.url, 'a new cert the cloud attests is adopted');
  ok(globalThis.__pins.length === 1 && globalThis.__pins[0].pem === 'NEW_CERT' && globalThis.__pins[0].opts?.confirmed === true, 're-pins the new certificate (cloud-attested → confirmed)');
  ok(globalThis.__saved.length === 1 && globalThis.__saved[0].node_url === promoted.url, 'points node_url at the promoted machine');
  ok(globalThis.__rearms === 1, 'a promoted machine is a new source of truth → re-offers every row (rearmNodeOutbox)');

  // The cloud is unreachable (null) → refuse, change nothing.
  reset();
  globalThis.__heard = [promoted];
  r = await run(async () => null);
  ok(r.outcome !== 'adopted' && globalThis.__pins.length === 0 && globalThis.__rearms === 0, 'the cloud being down refuses the new cert (nothing re-pinned)');

  // The cloud attests a DIFFERENT fingerprint than the candidate hands out → refuse.
  reset();
  globalThis.__heard = [promoted];
  r = await run(async () => ({ fingerprint: 'SOME_OTHER_CERT' }));
  ok(r.outcome !== 'adopted' && globalThis.__pins.length === 0, 'a cert the cloud does not attest is refused');

  // No cloud reader wired at all → the adopt path is skipped entirely (today's behaviour).
  reset();
  globalThis.__heard = [promoted];
  r = await run(undefined);
  ok(r.outcome !== 'adopted' && globalThis.__pins.length === 0, 'with no cloud reader injected, only the same-cert follow runs');

  // The cloud attests it, but the server fails the encrypted health proof → not adopted.
  reset();
  globalThis.__heard = [promoted];
  globalThis.__healthOk = false;
  r = await run(async () => ({ fingerprint: 'NEW_CERT' }));
  ok(r.outcome !== 'adopted' && globalThis.__pins.length === 0, 'a cert that fails the TLS health proof is not adopted, even when the cloud attests it');

  Module._resolveFilename = origResolve;
  console.log('  Section B (re-pin path): ok');
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
console.log(`node-cert-adopt: ${passed} checks passed`);
