/**
 * branch-cert-fingerprint.test.mjs — SCOPE-SERVER-HANDOVER Slice B (reliability backlog #6).
 *
 * The cloud attests a branch's current server-certificate fingerprint so a peer can auto-re-pin a
 * promoted machine's fresh certificate (nodeFollow.ts). This covers the REAL compiled server code
 * against an in-memory PostgREST:
 *   - confirmServingRole(…, certFp): when the device is the branch's CONFIRMED server it writes the
 *     fingerprint to the branch, bumping the generation ONLY when it changes; a malformed value is
 *     ignored; a non-serving claim never attests.
 *   - readBranchServerFingerprint: reads the branch from the device's OWN row, is branch-scoped,
 *     and fails closed to {null, 0}.
 *
 * MUTATION CHECKS (rule 10):
 *   - attestBranchServerCert drop the `current === certFp` guard   → "re-confirming the same fp keeps generation" fails
 *   - attestBranchServerCert drop the 64-hex validation            → "a malformed fingerprint is ignored" fails
 *
 * Run (server built):  node tests/branch-cert-fingerprint.test.mjs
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
const { confirmServingRole, readBranchServerFingerprint } = require(path.join(DIST, 'lib/deviceRole.js'));

const B = 'biz-1', BR1 = 'branch-1', BR2 = 'branch-2';
const FP_A = 'a'.repeat(64), FP_B = 'b'.repeat(64);
const brFp = (id = BR1) => (mem.db.branches.find((r) => r.id === id) ?? {});
const seed = () => {
  mem.db = {
    branches: [
      { id: BR1, business_id: B, server_cert_fp: null, server_cert_fp_generation: 0 },
      { id: BR2, business_id: B, server_cert_fp: FP_B, server_cert_fp_generation: 7 },
    ],
    user_devices: [
      { id: 'row-srv', business_id: B, branch_id: BR1, device_id: 'srv', device_role: 'node', status: 'approved', role_confirmed_at: null, role_change_allowed_until: null },
    ],
  };
};

console.log('\nBranch server certificate fingerprint — cloud attestation (Slice B)\n');

await ok('a fresh branch server is confirmed and its fingerprint attested (generation 1)', async () => {
  seed();
  const v = await confirmServingRole(B, 'srv', 'node', FP_A);
  assert.equal(v.confirmed, true);
  assert.equal(brFp().server_cert_fp, FP_A);
  assert.equal(brFp().server_cert_fp_generation, 1);
  assert.equal(brFp().server_cert_fp_device, 'srv');
  assert.deepEqual(await readBranchServerFingerprint(B, 'srv'), { fingerprint: FP_A, generation: 1 });
});

await ok('re-confirming with the SAME fingerprint does not bump the generation', async () => {
  // srv is now confirmed; attest the same value again.
  const v = await confirmServingRole(B, 'srv', 'node', FP_A);
  assert.equal(v.confirmed, true);
  assert.equal(brFp().server_cert_fp_generation, 1, 'an unchanged fingerprint must not rotate the generation');
});

await ok('a CHANGED fingerprint rotates the value and bumps the generation', async () => {
  const v = await confirmServingRole(B, 'srv', 'node', FP_B);
  assert.equal(v.confirmed, true);
  assert.equal(brFp().server_cert_fp, FP_B);
  assert.equal(brFp().server_cert_fp_generation, 2);
});

await ok('a malformed fingerprint is ignored (never overwrites a good one)', async () => {
  await confirmServingRole(B, 'srv', 'node', 'not-a-valid-sha256');
  assert.equal(brFp().server_cert_fp, FP_B, 'a bad value must leave the attested fingerprint untouched');
  assert.equal(brFp().server_cert_fp_generation, 2);
});

await ok('a non-serving claim never attests', async () => {
  seed();
  const v = await confirmServingRole(B, 'srv', 'till', FP_A);
  assert.equal(v.confirmed, false);
  assert.equal(brFp().server_cert_fp, null, 'a till claim must not write a branch server fingerprint');
});

await ok('readBranchServerFingerprint reads the caller\'s OWN branch, scoped', async () => {
  seed();
  // srv is on BR1 (null fp); BR2 has FP_B — must NOT leak to srv.
  assert.deepEqual(await readBranchServerFingerprint(B, 'srv'), { fingerprint: null, generation: 0 });
});

await ok('an unknown device, or one with no branch, reads nothing', async () => {
  seed();
  assert.deepEqual(await readBranchServerFingerprint(B, 'ghost'), { fingerprint: null, generation: 0 });
  mem.db.user_devices.push({ id: 'row-x', business_id: B, branch_id: null, device_id: 'nobranch', device_role: 'node', status: 'approved' });
  assert.deepEqual(await readBranchServerFingerprint(B, 'nobranch'), { fingerprint: null, generation: 0 });
});

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
