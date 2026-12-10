/**
 * branch-node-secret.test.mjs — SCOPE-SERVER-HANDOVER Slice C (reliability backlog #6).
 *
 * The branch's shared /node/* LAN access code (X-Node-Secret) is a cloud-held, establish-once branch
 * fact, so a promoted or brand-new replacement server ADOPTS the branch's code instead of minting a
 * divergent one that would force every POS to be re-keyed. This drives the REAL compiled server code
 * (claimBranchNodeSecret) against an in-memory PostgREST:
 *   - the branch already holds a code → it is returned (adopt), whoever asks, never overwritten.
 *   - the branch holds none and a SERVING device asks → the presented code is established
 *     (first-writer-wins) and returned.
 *   - a non-serving device (a till) can never establish the branch code.
 *   - a malformed code is refused; the branch is read from the caller's OWN row (scoped).
 *
 * MUTATION CHECKS (rule 10):
 *   - drop the `isNodeRole` gate in claimBranchNodeSecret     → "a till can never establish…" fails
 *   - move the adopt early-return AFTER the isNodeRole gate   → "a till still ADOPTS an established code" fails
 * (The first-writer-wins `.is('node_secret', null)` conditional update is proven at the SQL level,
 *  against real PGlite, in scripts/test-migration-209.mjs — a sequential in-memory DB cannot stage
 *  the concurrent-read race it guards.)
 *
 * Run (server built):  node tests/branch-node-secret.test.mjs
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
if (!fs.existsSync(path.join(DIST, 'lib/deviceRole.js'))) { console.log('\nBuild the server first:\n  cd apps/server && npm run build\n'); process.exit(1); }
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-only';
process.env.JWT_SECRET = randomBytes(24).toString('hex');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const { supabase } = require(path.join(DIST, 'lib/supabase.js'));
const mem = installMemDb(supabase);
const { claimBranchNodeSecret } = require(path.join(DIST, 'lib/deviceRole.js'));

const B = 'biz-1', BR1 = 'branch-1', BR2 = 'branch-2';
const CODE_A = 'ABCD-2345-EFGH-6789', CODE_B = 'JKMN-7777-PQRS-8888';
const br = (id = BR1) => (mem.db.branches.find((r) => r.id === id) ?? {});
const seed = () => {
  mem.db = {
    branches: [
      { id: BR1, business_id: B, node_secret: null },                 // no code yet
      { id: BR2, business_id: B, node_secret: CODE_B },               // another branch already has one
    ],
    user_devices: [
      { id: 'row-srv',  business_id: B, branch_id: BR1, device_id: 'srv',  device_role: 'node', status: 'approved' },
      { id: 'row-srv2', business_id: B, branch_id: BR1, device_id: 'srv2', device_role: 'node', status: 'approved' },
      { id: 'row-till', business_id: B, branch_id: BR1, device_id: 'till', device_role: 'till', status: 'approved' },
    ],
  };
};

console.log('\nBranch LAN access code — cloud-held, establish-once (Slice C)\n');

await ok('a serving device establishes the branch code when none exists, and gets it back', async () => {
  seed();
  const r = await claimBranchNodeSecret(B, 'srv', CODE_A);
  assert.deepEqual(r, { secret: CODE_A });
  assert.equal(br().node_secret, CODE_A);
  assert.equal(br().node_secret_device, 'srv');
});

await ok('a second serving device ADOPTS the established code (does NOT overwrite)', async () => {
  // srv established CODE_A above; srv2 presents its own different code and must receive CODE_A.
  const r = await claimBranchNodeSecret(B, 'srv2', CODE_B);
  assert.deepEqual(r, { secret: CODE_A }, 'the branch code is adopted, never replaced');
  assert.equal(br().node_secret, CODE_A, 'a second server does not overwrite the branch code');
  assert.equal(br().node_secret_device, 'srv', 'the establisher is unchanged');
});

await ok('a till can never establish the branch code (serving devices only)', async () => {
  seed();   // BR1 code null again
  const r = await claimBranchNodeSecret(B, 'till', CODE_A);
  assert.deepEqual(r, { secret: null });
  assert.equal(br().node_secret, null, 'a till must not write the branch LAN code');
});

await ok('a till still ADOPTS an already-established code (read is open to the branch)', async () => {
  seed();
  br().node_secret = CODE_A; br().node_secret_device = 'srv';   // already set
  const r = await claimBranchNodeSecret(B, 'till', 'anything');
  assert.deepEqual(r, { secret: CODE_A });
});

await ok('a malformed code is refused and never written', async () => {
  seed();
  for (const bad of ['', 'short', 'has spaces here', 'x'.repeat(100), 'lowercase-abcd-efgh']) {
    const r = await claimBranchNodeSecret(B, 'srv', bad);
    assert.deepEqual(r, { secret: null }, `"${bad}" must be refused`);
  }
  assert.equal(br().node_secret, null, 'a bad value must not establish the branch code');
});

await ok('the branch is read from the caller\'s OWN row, scoped (no cross-branch leak)', async () => {
  seed();
  // srv is on BR1 (null); BR2 holds CODE_B. srv must get BR1's (null → establishes its own), never BR2's.
  const r = await claimBranchNodeSecret(B, 'srv', CODE_A);
  assert.deepEqual(r, { secret: CODE_A });
  assert.equal(br(BR2).node_secret, CODE_B, 'the other branch is untouched');
});

await ok('an unknown device, or one with no branch, gets nothing', async () => {
  seed();
  assert.deepEqual(await claimBranchNodeSecret(B, 'ghost', CODE_A), { secret: null });
  mem.db.user_devices.push({ id: 'row-x', business_id: B, branch_id: null, device_id: 'nobranch', device_role: 'node', status: 'approved' });
  assert.deepEqual(await claimBranchNodeSecret(B, 'nobranch', CODE_A), { secret: null });
});

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
