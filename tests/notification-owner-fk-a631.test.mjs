/**
 * notification-owner-fk-a631.test.mjs — 2026-12-18: a real prod business reported that automated emails arrived but the
 * in-app bell never showed anything. Root cause: every owner-addressed notification wrote `user_id: businesses.owner_id`,
 * but the two columns reference DIFFERENT tables —
 *
 *     businesses.owner_id    FOREIGN KEY → auth.users(id)     (the Supabase auth account)
 *     notifications.user_id  FOREIGN KEY → public.users(id)   (the app's staff/owner row)
 *
 * and no public.users row carries the auth id (both onboarding paths give the owner's users row its OWN uuid; there is no
 * trigger mirroring auth → public). So the insert failed the FK (23503) and was dropped — silently in dailySummary, logged
 * but discarded in the rest — while the email (sent on a separate path) still went out. The A451 machinery already maps the
 * owner to their users row by sign-in email; resolveOwnerUserId (lib/ownerBusiness.ts) exposes it. The fix routes every
 * owner-addressed notification through it, and makes the branch-operational stock alerts business-/branch-wide (user_id
 * null) so the owner AND the branch manager both see them (register A74).
 *
 * The earlier test fixtures masked this because they set businesses.owner_id === users.id — which never happens in prod.
 *
 * MUTATIONS TO CONFIRM BITE: put `user_id: biz.owner_id` back in any owner-notification insert → "no owner-addressed
 * notification may use the auth id" fails; drop a resolveOwnerUserId call → "owner-only notifiers resolve the users row"
 * fails; set a low-stock insert back to owner_id → "stock alerts are branch-wide" fails.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRV = path.join(ROOT, 'apps/server/src');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let pass = 0, fail = 0;
const ok = (n, f) => { try { f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${e.message}`); } };

// ── 1. The root-cause invariant: the two columns reference different tables ───────────────────────────────────────────
ok('the FK trap is real: businesses.owner_id → auth.users, notifications.user_id → public.users', () => {
  const baseline = read('migrations/00_baseline.sql');
  assert.match(baseline, /businesses_owner_id_fkey[\s\S]{0,120}REFERENCES auth\.users\(id\)/,
    'businesses.owner_id must reference auth.users — that is why it is NOT a valid notifications.user_id');
  assert.match(baseline, /notifications_user_id_fkey[\s\S]{0,120}REFERENCES public\.users\(id\)/,
    'notifications.user_id must reference public.users');
});

// ── 2. No owner-addressed notification anywhere on the server may key user_id to the auth id ─────────────────────────
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile() && e.name.endsWith('.ts')) out.push(p);
  }
  return out;
}
ok('no owner-addressed notification may use the auth id (user_id: …owner_id)', () => {
  const offenders = [];
  for (const file of walk(SRV)) {
    const src = fs.readFileSync(file, 'utf8');
    // `user_id:` whose value, up to the next comma / brace / newline, mentions owner_id. Catches biz.owner_id,
    // business?.owner_id ?? null, (biz as any)?.owner_id, etc.
    if (/user_id:\s*[^,\n}]*owner_id/.test(src)) offenders.push(path.relative(ROOT, file));
  }
  assert.deepEqual(offenders, [], `these still write the auth id into notifications.user_id: ${offenders.join(', ')}`);
});

// ── 3. The owner-only notifiers resolve the owner's public.users row ──────────────────────────────────────────────────
for (const rel of [
  'apps/server/src/jobs/dailySummary.ts',
  'apps/server/src/jobs/lossAlerts.ts',
  'apps/server/src/lib/changeApply.ts',
  'apps/server/src/lib/ownerNotice.ts',
  'apps/server/src/routes/branches.ts',
]) {
  ok(`owner-only notifier resolves the users row: ${rel.split('/').slice(-1)[0]}`, () => {
    const src = read(rel);
    assert.match(src, /resolveOwnerUserId/, 'must resolve the owner via resolveOwnerUserId, not use businesses.owner_id');
  });
}

// ── 4. dailySummary no longer discards the insert error (the silent drop that hid this for so long) ───────────────────
ok('dailySummary checks the in-app insert error', () => {
  const src = read('apps/server/src/jobs/dailySummary.ts');
  assert.match(src, /const \{ error: nErr \} = await supabase\.from\('notifications'\)\.insert/,
    'the daily-summary insert must capture and log its error');
});

// ── 5. Stock alerts are branch-wide (owner + branch manager both see them), not owner-addressed ───────────────────────
ok('stock alerts are branch-wide (user_id null), reaching the owner and the branch manager', () => {
  const src = read('apps/server/src/jobs/lowStockChecker.ts');
  const inserts = src.split(/\.insert\(\{/).slice(1).map((b) => b.slice(0, 900));
  const notifInserts = inserts.filter((b) => /type:\s*(item\.alertType|'low_stock')/.test(b));
  assert.ok(notifInserts.length >= 2, 'expected the product and ingredient low-stock inserts');
  for (const block of notifInserts) {
    assert.match(block, /user_id:\s*null/, 'a low-stock notification must be branch-wide (user_id null)');
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
