/**
 * serving-status-read.test.mjs — SCOPE-SERVER-HANDOVER Slice A, gate 3 (reliability backlog #6).
 *
 * A decommissioned branch server that reconnects must stand itself down rather than fight the
 * branch's new server. The decision is the client's; the cloud supplies the FACTS, read-only, via
 * GET /api/devices/serving-status → deviceRole.readServingStatus → servingStatus.computeServingStatus.
 * This covers both:
 *   - computeServingStatus (pure): which device the cloud confirms, and whether a handover window
 *     is open (a takeover in flight — the newcomer must not be demoted on "someone else is confirmed").
 *   - readServingStatus (real, against an in-memory PostgREST): the branch is read from the device's
 *     OWN row, the serving set is approved node/office ONLY, it is branch-scoped, and it fails closed.
 *
 * MUTATION CHECKS (rule 10):
 *   - computeServingStatus ignore the window (always false)        → "an open handover window is reported" fails
 *   - computeServingStatus use `<` for the now comparison          → the open/closed window cases swap and fail
 *   - readServingStatus drop `.in('device_role', [node, office])`  → "a till with a stray confirm is ignored" fails
 *   - readServingStatus drop `.eq('status','approved')`            → "a pending node is ignored" fails
 *   - readServingStatus drop the branch `.eq`                      → "another branch's server does not leak" fails
 *
 * Run (server built):  cd apps/server && npm run build  &&  node tests/serving-status-read.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { installMemDb } from './lib-memdb.mjs';
import assert from 'node:assert';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.SERVER_DIST || path.join(ROOT, 'apps/server/dist');
let pass = 0, fail = 0;
const ok = async (n, f) => { try { await f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${String(e.stack ?? e.message).split('\n').slice(0, 4).join('\n      ')}`); } };
if (!fs.existsSync(path.join(DIST, 'lib/servingStatus.js')) || !fs.existsSync(path.join(DIST, 'lib/deviceRole.js'))) {
  console.log('\nBuild the server first:\n  cd apps/server && npm run build\n'); process.exit(1);
}
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-only';
process.env.JWT_SECRET = randomBytes(24).toString('hex');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const { supabase } = require(path.join(DIST, 'lib/supabase.js'));
const mem = installMemDb(supabase);
const { computeServingStatus } = require(path.join(DIST, 'lib/servingStatus.js'));
const { readServingStatus } = require(path.join(DIST, 'lib/deviceRole.js'));

const B = 'biz-1', BR1 = 'branch-1', BR2 = 'branch-2';
const future = new Date(Date.now() + 30 * 60_000).toISOString();
const past = new Date(Date.now() - 1_000).toISOString();
const dev = (o) => ({ business_id: B, branch_id: BR1, device_role: 'node', status: 'approved',
  role_confirmed_at: null, role_change_allowed_until: null, ...o });

console.log('\nServing-status read — the cloud facts a branch server self-demotes on\n');

// ── computeServingStatus (pure) ──────────────────────────────────────────────────────────────
await ok('no branch → nothing known (empty facts)', () => {
  assert.deepEqual(computeServingStatus(null, []), { branchId: null, confirmedServerDeviceId: null, handoverWindowOpen: false });
});
await ok('a confirmed server with no window → named, window closed', () => {
  const s = computeServingStatus(BR1, [{ device_id: 'S', role_confirmed_at: past, role_change_allowed_until: null }]);
  assert.equal(s.confirmedServerDeviceId, 'S');
  assert.equal(s.handoverWindowOpen, false);
});
await ok('an OPEN handover window on the confirmed server is reported', () => {
  const s = computeServingStatus(BR1, [{ device_id: 'S', role_confirmed_at: past, role_change_allowed_until: future }]);
  assert.equal(s.handoverWindowOpen, true, 'a takeover in flight must be visible so the newcomer is not demoted');
});
await ok('an EXPIRED handover window is closed', () => {
  const s = computeServingStatus(BR1, [{ device_id: 'S', role_confirmed_at: past, role_change_allowed_until: past }]);
  assert.equal(s.handoverWindowOpen, false);
});
await ok('no confirmed row → no server named', () => {
  const s = computeServingStatus(BR1, [{ device_id: 'S', role_confirmed_at: null, role_change_allowed_until: null }]);
  assert.equal(s.confirmedServerDeviceId, null);
});

// ── readServingStatus (real, in-memory DB) ────────────────────────────────────────────────────
await ok('reads the branch from the caller\'s own row and names the branch\'s confirmed server', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),
    dev({ device_id: 'other', role_confirmed_at: past }),
  ] };
  const s = await readServingStatus(B, 'me');
  assert.deepEqual(s, { branchId: BR1, confirmedServerDeviceId: 'other', handoverWindowOpen: false });
});

await ok('an open handover window flows through from the DB', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),
    dev({ device_id: 'other', role_confirmed_at: past, role_change_allowed_until: future }),
  ] };
  const s = await readServingStatus(B, 'me');
  assert.equal(s.handoverWindowOpen, true);
});

await ok('a device with no branch → empty facts (unconfirmable)', async () => {
  mem.db = { user_devices: [dev({ device_id: 'me', branch_id: null })] };
  assert.deepEqual(await readServingStatus(B, 'me'), { branchId: null, confirmedServerDeviceId: null, handoverWindowOpen: false });
});

await ok('an unknown device → empty facts', async () => {
  mem.db = { user_devices: [dev({ device_id: 'me', role_confirmed_at: past })] };
  assert.deepEqual(await readServingStatus(B, 'ghost'), { branchId: null, confirmedServerDeviceId: null, handoverWindowOpen: false });
});

await ok('only approved node/office count — a till with a stray confirm is ignored', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),
    dev({ device_id: 'tillX', device_role: 'till', role_confirmed_at: past }),   // not a serving role
  ] };
  const s = await readServingStatus(B, 'me');
  assert.equal(s.confirmedServerDeviceId, null, 'a till is never the branch server, whatever its columns say');
});

await ok('a pending (unapproved) confirmed node is ignored', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),
    dev({ device_id: 'pend', status: 'pending', role_confirmed_at: past }),
  ] };
  assert.equal((await readServingStatus(B, 'me')).confirmedServerDeviceId, null);
});

await ok('another branch\'s confirmed server does not leak in', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),                                                    // BR1, unconfirmed
    dev({ device_id: 'br2srv', branch_id: BR2, role_confirmed_at: past }),       // BR2's server
  ] };
  const s = await readServingStatus(B, 'me');
  assert.equal(s.branchId, BR1);
  assert.equal(s.confirmedServerDeviceId, null, 'BR1 has no confirmed server; BR2\'s must not appear');
});

await ok('an office machine confirms the branch exactly like a node', async () => {
  mem.db = { user_devices: [
    dev({ device_id: 'me' }),
    dev({ device_id: 'officeSrv', device_role: 'office', role_confirmed_at: past }),
  ] };
  assert.equal((await readServingStatus(B, 'me')).confirmedServerDeviceId, 'officeSrv');
});

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
