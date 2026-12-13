/**
 * error-context.test.mjs — Observability Slice C: the server-side orchestration in lib/errorEvents.recordError.
 * Drives the COMPILED function (apps/server/dist) with a stubbed supabase.rpc, so the real shipped logic is tested,
 * not a copy.
 *
 *   cd apps/server && npm run build && cd ../.. && node --no-warnings tests/error-context.test.mjs
 *
 * WHY: recordError is two steps — record_error_event (211, upsert+increment) THEN record_error_context (213, enrich
 * with release + business). The ordering and the guards matter: context must run ONLY after the row exists, must be
 * skipped when there's nothing to add, and its failure must NOT latch the whole thing off (that latch is for 211's
 * table being absent, which is what the panel actually needs).
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - drop the `return` after an event error        → "a failed event does not call context" fails
 *   - call context regardless of release/business    → "nothing to add → only the event call" fails
 *   - latch `unavailable` on a context error         → "a context failure does not latch the panel off" fails
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'apps/server/dist');
if (!fs.existsSync(path.join(DIST, 'lib/errorEvents.js'))) { console.log('\nBuild the server first:\n  cd apps/server && npm run build\n'); process.exit(1); }
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-only';
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const { supabase } = require(path.join(DIST, 'lib/supabase.js'));
const { recordError, _resetErrorEvents } = require(path.join(DIST, 'lib/errorEvents.js'));

let pass = 0, fail = 0;
const ok = async (n, f) => { try { await f(); pass++; console.log(`  ok   ${n}`); } catch (e) { fail++; console.log(`  FAIL ${n}\n       ${e.message}`); } };

// Stub supabase.rpc: record every call, return whatever the current scenario set.
let calls = [];
let results = {};   // name -> { error } | undefined (ok)
const realRpc = supabase.rpc;
supabase.rpc = async (name, args) => { calls.push({ name, args }); return results[name] ?? { error: null }; };
const reset = (res = {}) => { calls = []; results = res; _resetErrorEvents(); };

const INPUT = { message: 'boom', stack: 'Error: boom\n at x', path: '/api/orders/42', method: 'POST', status: 500 };

try {
  console.log('\nrecordError — event then context\n');

  await ok('a successful event WITH context makes both calls, context carrying release + business', async () => {
    reset();
    await recordError(INPUT, { release: 'abc123def456', businessId: 'biz-7' });
    assert.deepEqual(calls.map((c) => c.name), ['record_error_event', 'record_error_context'], 'event first, then context');
    const ev = calls[0].args, cx = calls[1].args;
    assert.ok(ev.p_fingerprint && cx.p_fingerprint === ev.p_fingerprint, 'same fingerprint on both');
    assert.equal(cx.p_release, 'abc123def456');
    assert.equal(cx.p_business_id, 'biz-7');
    assert.equal(cx.p_at, ev.p_at, 'same timestamp as the event');
  });

  await ok('nothing to add (no release, no business) → only the event call', async () => {
    reset();
    await recordError(INPUT, {});
    assert.deepEqual(calls.map((c) => c.name), ['record_error_event'], 'no context call when there is nothing to enrich');
  });

  await ok('context runs when only a release is known (no business)', async () => {
    reset();
    await recordError(INPUT, { release: 'rel-only' });
    assert.deepEqual(calls.map((c) => c.name), ['record_error_event', 'record_error_context']);
    assert.equal(calls[1].args.p_release, 'rel-only');
    assert.equal(calls[1].args.p_business_id, null);
  });

  await ok('a failed event does NOT call context (no row to enrich)', async () => {
    reset({ record_error_event: { error: { message: 'boom upstream' } } });
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.deepEqual(calls.map((c) => c.name), ['record_error_event'], 'context skipped after an event error');
  });

  await ok('a missing table/RPC (211 not applied) latches the whole thing off', async () => {
    reset({ record_error_event: { error: { message: 'Could not find the function public.record_error_event' } } });
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.equal(calls.length, 1, 'tried once');
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.equal(calls.length, 1, 'latched — no further calls until a restart');
  });

  await ok('a context failure does NOT latch the panel off (211 is what it needs)', async () => {
    reset({ record_error_context: { error: { message: 'context boom (not a missing table)' } } });
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.equal(calls.length, 2, 'event + context both attempted');
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.equal(calls.length, 4, 'still recording — a context error did not latch');
  });

  await ok('a context MISSING (213 not applied on an older cloud) does not latch either', async () => {
    reset({ record_error_context: { error: { message: 'Could not find the function public.record_error_context' } } });
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    await recordError(INPUT, { release: 'r', businessId: 'b' });
    assert.equal(calls.filter((c) => c.name === 'record_error_event').length, 2, '211 keeps recording even when 213 is absent');
  });
} finally {
  supabase.rpc = realRpc;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
