// Reliability backlog #6 — SCOPE-SERVER-HANDOVER Slice D, gate 1: a promotion must be AUTHORISED
// (the owner decommissions the current server in the dashboard, opening a handover window) before a
// till may be promoted to the branch server. This stops an unplanned SECOND server (split-brain).
//
//   nodePromoteGate.js (pure)  — decidePromotionAllowed: allow when there is no confirmed server
//                                (first setup), when the cloud already names THIS machine, or when a
//                                handover window is open; refuse a DIFFERENT incumbent with no
//                                window; and ALLOW when the cloud can't be reached (today's
//                                behaviour — A22 guards the LAN, the Slice A self-demote backstops).
//   the wiring (source pins)   — tech.promoteToNode reads the status DIRECT from the cloud
//                                (fetchServingStatusDirect, not the gateway that routes through the
//                                very server that is down) and refuses before flipping the role; the
//                                cloud fleet carries roleConfirmedAt + handoverUntil; the Fleet page
//                                shows the server and offers "Hand over".
//
// The server side — authorise-handover opening the window, and confirmServingRole completing the
// handover — is proven in tests/device-role-confirmation.test.mjs and tests/serving-status-read.test.mjs.
//
// MUTATIONS TO CONFIRM BITE:
//   - decidePromotionAllowed return {ok:true} ignoring the incumbent → "a different incumbent, no window → refuse" fails
//   - decidePromotionAllowed drop the `incumbent !== myDeviceId` test → "the cloud already names THIS machine → allow" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/node-promote-gate.test.mjs

import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const src = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

if (!fs.existsSync(path.join(dist, 'nodePromoteGate.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ── Section A — the pure decision (decidePromotionAllowed), imported bare (no deps) ───────────────────────────────────
{
  const { decidePromotionAllowed } = await import(pathToFileURL(path.join(dist, 'nodePromoteGate.js')).href);
  const d = (serving, myDeviceId) => decidePromotionAllowed({ serving, myDeviceId });

  ok(d(null, 'ME').ok === true, 'the cloud could not be reached → allow (today\'s behaviour: A22 guards, self-demote backstops)');
  ok(d({ confirmedServerDeviceId: null, handoverWindowOpen: false }, 'ME').ok === true, 'no confirmed server yet (first setup) → allow');
  ok(d({ confirmedServerDeviceId: 'ME', handoverWindowOpen: false }, 'ME').ok === true, 'the cloud already names THIS machine → allow (idempotent)');
  ok(d({ confirmedServerDeviceId: 'OLD', handoverWindowOpen: true }, 'ME').ok === true, 'a different incumbent WITH an open handover window → allow');

  const refused = d({ confirmedServerDeviceId: 'OLD', handoverWindowOpen: false }, 'ME');
  ok(refused.ok === false, 'a different incumbent with NO window → refuse (decommission it first)');
  ok(refused.ok === false && refused.code === 'no_handover', '…with a no_handover code');
  ok(refused.ok === false && /dashboard/i.test(refused.reason), '…and a reason that points at the dashboard');

  console.log('  Section A (decision): ok');
}

// ── Section B — the wiring, pinned to source ──────────────────────────────────────────────────────────────────────────
{
  const tech = src('src/main/ipc/tech.ts');
  ok(/decidePromotionAllowed\(\{\s*\n?\s*serving: await fetchServingStatusDirect\(\),/.test(tech),
    'promoteToNode reads the status DIRECT from the cloud and routes it through the pure gate');
  ok(/if \(!gate\.ok\) return \{ ok: false, code: gate\.code, error: gate\.reason \};/.test(tech),
    'a refused gate returns before the role is flipped');
  // the gate must sit BEFORE the role flip
  const gateAt = tech.indexOf('decidePromotionAllowed');
  const flipAt = tech.indexOf("saveDeviceConfig({ device_role: 'node'");
  ok(gateAt > 0 && flipAt > 0 && gateAt < flipAt, 'the gate runs before device_role is set to node');

  const engine = src('src/main/syncEngine.ts');
  ok(/export async function fetchServingStatusDirect\(\)/.test(engine), 'the direct serving-status reader exists');
  ok(/globalThis\.fetch\(url, \{ headers: authHeaders\(\), signal: AbortSignal\.timeout\(6000\) \}\)/.test(engine)
     && engine.indexOf('fetchServingStatusDirect') < engine.indexOf('/api/devices/serving-status') + 4000,
    'it is a DIRECT cloud fetch (not the branch-server gateway that would route through the dead server)');

  const devices = src('../server/src/routes/devices.ts');
  ok(/roleConfirmedAt: d\.role_confirmed_at \?\? null/.test(devices) && /handoverUntil:\s*d\.role_change_allowed_until \?\? null/.test(devices),
    'the cloud fleet response carries roleConfirmedAt + handoverUntil');

  const fleet = src('../dashboard/src/pages/FleetPage.tsx');
  ok(/authoriseHandover\(d\.id/.test(fleet) && /\/api\/devices\/\$\{id\}\/authorise-handover/.test(fleet),
    'the Fleet page offers "Hand over" and calls the authorise-handover endpoint');
  ok(/isBranchServer\(d\) && !handoverOpen\(d\)/.test(fleet),
    'the Hand over button shows on the confirmed server only, and only while no window is already open');

  console.log('  Section B (wiring): ok');
}

console.log(`node-promote-gate: ${passed} checks passed`);
