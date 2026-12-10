/**
 * android-till-idempotency.test.mjs — ZapTill for Android, Till stage 2 offline replay, the two idempotency hardenings
 * (docs/RELIABILITY-BACKLOG.md #3, #4). This RUNS the real apps/android/src/shop/replay.ts (bundled with esbuild,
 * Capacitor stubbed) over the real @zaptill/core buffer rules, so a regression in the shipped path is caught.
 *
 *   node --no-warnings tests/android-till-idempotency.test.mjs
 *
 * RUNS:
 *   A  ackFromStatus (pure): 2xx ok · 409+ORDER_NUMBER_CONFLICT on an ORDER renumber (on a dependent: a plain failed) ·
 *      409 without the code failed · 5xx/408/401/429/0 retry · other 4xx failed.
 *   B  Crack 1 (batch atomicity): a void is HELD (pending, not parked) while its order only retried this pass, then lands
 *      once the order does — a dependent is never stranded 'failed' because its order had not reached the server yet.
 *   C  Crack 2 (renumber): a 409 ORDER_NUMBER_CONFLICT re-numbers the order (fresh order_number, same idempotency_key) and
 *      resends in the same drain; a server that refuses every number parks the order after MAX_TRIES rather than spinning.
 *   D  cloudSender: reads the server's { code } out of the JSON body so a 409 becomes a renumber (Capacitor stubbed).
 *   E  STRESS — 20 clients × 3 tills (60 offline buffers, ~1200 captured writes) drained against a model cloud that
 *      enforces the two real unique indexes (business_id, idempotency_key) and (business_id, branch_id, order_number) and
 *      404s a dependent whose order is not in yet. Induces cross-till number collisions and transient 5xx blips, then
 *      asserts: every sale lands exactly once, nothing is double-counted, no dependent is stranded, every collision is
 *      re-numbered and resolved, and nothing is parked.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - ackFromStatus mapping 409 to 'failed' again           → A "a 409 ORDER_NUMBER_CONFLICT on an order is a renumber"
 *   - runReplay dropping the holdDependentsForOrder call     → B "the void is held (pending), not parked 'failed'"
 *   - runReplay dropping the renumber branch                 → C "the collided order is re-numbered and lands"
 *   - the stress drain without either fix                    → E "no dependent is stranded" / "every sale landed once"
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

// ── bundle the replay module (Capacitor stubbed; the tested path takes an injected sender / renumber) ─────────────────
function requireFrom(dirs, name) {
  for (const d of dirs) { try { return createRequire(path.join(ROOT, d, 'package.json'))(name); } catch { /* next */ } }
  throw new Error(`cannot resolve ${name}`);
}
const esbuild = requireFrom(['apps/android', 'apps/dashboard', 'apps/server'], 'esbuild');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'till-idem-'));
// cloudSender does `await import('@capacitor/core')`; the stub answers from globalThis.__capResp so D can script it.
fs.writeFileSync(path.join(tmp, 'stub-capacitor-core.cjs'),
  `module.exports = { registerPlugin: () => ({}), Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
     CapacitorHttp: { request: async () => (globalThis.__capResp ?? { status: 0, data: null }) } };`);
fs.writeFileSync(path.join(tmp, 'entry.ts'), `
  export { runReplay, ackFromStatus, cloudSender } from ${JSON.stringify(path.join(ROOT, 'apps/android/src/shop/replay.ts'))};
  export { enqueue, InMemoryBuffer } from ${JSON.stringify(path.join(ROOT, 'apps/android/src/shop/buffer.ts'))};
`);
esbuild.buildSync({
  entryPoints: [path.join(tmp, 'entry.ts')], bundle: true, format: 'cjs', platform: 'node',
  outfile: path.join(tmp, 'out.cjs'),
  alias: {
    '@zaptill/core': path.join(ROOT, 'packages/core/src'),
    '@capacitor/core': path.join(tmp, 'stub-capacitor-core.cjs'),
  },
  resolveExtensions: ['.ts', '.tsx', '.js', '.json'],
  define: { 'import.meta.env': JSON.stringify({ VITE_API_URL: 'https://dev-api.zaptill.co.ke' }) },
  logLevel: 'silent',
});
const M = createRequire(import.meta.url)(path.join(tmp, 'out.cjs'));

const orderRow  = (over = {}) => ({ id: over.id ?? 'o1', orderUuid: over.orderUuid ?? 'O1', kind: 'order', req: { method: 'POST', path: '/api/orders', body: over.body ?? { uuid: 'O1', idempotency_key: 'O1', order_number: 'ORD-A' } }, state: 'pending', tries: over.tries ?? 0 });
const voidRow   = (over = {}) => ({ id: over.id ?? 'v1', orderUuid: over.orderUuid ?? 'O1', kind: 'void', req: { method: 'POST', path: `/api/orders/${over.orderUuid ?? 'O1'}/void`, body: {} }, state: 'pending', tries: over.tries ?? 0 });

const run = async () => {

  console.log('\nA. ackFromStatus (pure)');
  eq('2xx is ok', M.ackFromStatus(orderRow(), 201).result, 'ok');
  eq('a 409 ORDER_NUMBER_CONFLICT on an order is a renumber', M.ackFromStatus(orderRow(), 409, 'ORDER_NUMBER_CONFLICT').result, 'renumber');
  eq('a 409 ORDER_NUMBER_CONFLICT on a dependent is NOT a renumber (only an order carries a number)', M.ackFromStatus(voidRow(), 409, 'ORDER_NUMBER_CONFLICT').result, 'failed');
  eq('a 409 without the code is a plain failed', M.ackFromStatus(orderRow(), 409).result, 'failed');
  eq('a 503 is a retry', M.ackFromStatus(orderRow(), 503).result, 'retry');
  eq('a 408 is a retry', M.ackFromStatus(orderRow(), 408).result, 'retry');
  eq('a 401 is a retry (renew the session, never drop the sale)', M.ackFromStatus(orderRow(), 401).result, 'retry');
  eq('a 429 is a retry', M.ackFromStatus(orderRow(), 429).result, 'retry');
  eq('no answer (0) is a retry', M.ackFromStatus(orderRow(), 0).result, 'retry');
  eq('a 400 is a failed (a validation refusal, surfaced)', M.ackFromStatus(orderRow(), 400).result, 'failed');
  eq('a 404 is a failed (held into a retry only when its order is in flight — see B)', M.ackFromStatus(voidRow(), 404).result, 'failed');

  console.log('\nB. Crack 1 — a void is held while its order is still in flight');
  {
    const store = new M.InMemoryBuffer();
    await M.enqueue(store, { method: 'POST', path: '/api/orders', body: { uuid: 'B1', order_number: 'N-B1' } });
    await M.enqueue(store, { method: 'POST', path: '/api/orders/B1/void', body: {} });
    // The order 503s the first time (a transport blip), so its void 404s ("order not found yet") in the same batch.
    let orderAttempts = 0;
    const sender = async (r) => {
      if (r.kind === 'order') { orderAttempts++; return M.ackFromStatus(r, orderAttempts === 1 ? 503 : 201); }
      return M.ackFromStatus(r, 404);   // the model: no order yet → 404 (a bare "Order not found")
    };
    const first = await M.runReplay(store, sender);
    const v1 = (await store.all()).find((r) => r.kind === 'void');
    ok('the void is held (pending), not parked \'failed\'', v1.state === 'pending', `state=${v1.state} tries=${v1.tries}`);
    ok('nothing is stuck after the first pass', first.stuck === 0, JSON.stringify(first));

    // Reconnect: the order is sent before the void in the same batch, so the void now finds it and both land (2xx).
    const landed = async (r) => M.ackFromStatus(r, 200);
    await M.runReplay(store, landed);
    const rowsAfter2 = await store.all();
    ok('after reconnect every row is synced (the sale and its void both kept)', rowsAfter2.every((r) => r.state === 'synced'), JSON.stringify(rowsAfter2.map((r) => [r.kind, r.state])));
  }

  console.log('\nC. Crack 2 — a collided order is re-numbered and resends');
  {
    const store = new M.InMemoryBuffer();
    await M.enqueue(store, { method: 'POST', path: '/api/orders', body: { uuid: 'C1', order_number: 'DUP' } });
    // The server refuses the taken number once, then accepts whatever fresh number the renumber mints.
    const sender = async (r) => {
      const n = r.req.body.order_number;
      return M.ackFromStatus(r, n === 'DUP' ? 409 : 201, n === 'DUP' ? 'ORDER_NUMBER_CONFLICT' : undefined);
    };
    let renumberedTo = null;
    const res = await M.runReplay(store, sender, new Date().toISOString(), { renumber: () => { renumberedTo = 'ORD-FRESH'; return renumberedTo; } });
    const row = (await store.all())[0];
    eq('exactly one renumber happened', res.renumbered, 1);
    ok('the order landed (synced) after re-numbering', row.state === 'synced', JSON.stringify(row));
    ok('the order_number was rewritten away from the taken one', row.req.body.order_number === 'ORD-FRESH', row.req.body.order_number);
    eq('the idempotency_key is unchanged (still deduped)', row.req.body.idempotency_key, 'C1');
    ok('nothing is stuck', res.stuck === 0);
  }
  {
    // A server that refuses EVERY number must not spin: the order parks after MAX_TRIES.
    const store = new M.InMemoryBuffer();
    await M.enqueue(store, { method: 'POST', path: '/api/orders', body: { uuid: 'C2', order_number: 'X' } });
    const alwaysConflict = async (r) => M.ackFromStatus(r, 409, 'ORDER_NUMBER_CONFLICT');
    let n = 0;
    const res = await M.runReplay(store, alwaysConflict, new Date().toISOString(), { renumber: () => `X${++n}` });
    const row = (await store.all())[0];
    ok('a perpetual collision parks the order (surfaced), never spins', row.state === 'failed' && res.stuck === 1, `${row.state} stuck=${res.stuck} renumbered=${res.renumbered}`);
    ok('it gave up within MAX_TRIES re-numbers', res.renumbered < 5, `renumbered=${res.renumbered}`);
  }

  console.log('\nD. cloudSender reads the server { code } (Capacitor stubbed)');
  {
    const sender = M.cloudSender(async () => ({ token: 't', deviceId: 'd' }));
    globalThis.__capResp = { status: 409, data: { code: 'ORDER_NUMBER_CONFLICT' } };
    eq('a 409 with the code becomes a renumber for an order', (await sender(orderRow())).result, 'renumber');
    globalThis.__capResp = { status: 201, data: { orderId: 'x' } };
    eq('a 201 becomes ok', (await sender(orderRow())).result, 'ok');
    globalThis.__capResp = { status: 503, data: null };
    eq('a 503 becomes retry', (await sender(orderRow())).result, 'retry');
    delete globalThis.__capResp;
  }

  console.log('\nE. STRESS — 20 clients × 3 tills, idempotency under collisions and blips');
  {
    const BUSINESSES = 20, TILLS = 3, ORDERS = 10;

    // The model cloud: the two real unique indexes, idempotent dedup, and a dependent that 404s until its order is in.
    const makeCloud = (flaky) => {
      const orders = new Map();    // `${biz}:${idemKey}` -> true  (the (business_id, idempotency_key) index)
      const numbers = new Map();   // `${biz}:${branch}:${number}` -> idemKey  (the (business_id, branch_id, order_number) index)
      const attempts = new Map();  // create attempts per key (for the transient blip)
      const ops = [];              // applied dependents (void/payment/refund/order_op)
      let creates = 0;
      const norm = (p) => { let s = p.split('?')[0]; if (s.startsWith('/api')) s = s.slice(4); return s; };
      const handle = (biz, branch, r) => {
        const p = norm(r.req.path), body = r.req.body || {};
        if (p === '/orders') {
          const key = `${biz}:${body.idempotency_key}`;
          const a = (attempts.get(key) || 0) + 1; attempts.set(key, a);
          if (flaky.has(body.idempotency_key) && a <= 2) return { status: 503 };   // two blips, then it recovers
          if (orders.has(key)) return { status: 200 };                             // idempotent duplicate (same key)
          const numKey = `${biz}:${branch}:${body.order_number}`;
          if (numbers.has(numKey) && numbers.get(numKey) !== body.idempotency_key) return { status: 409, code: 'ORDER_NUMBER_CONFLICT' };
          numbers.set(numKey, body.idempotency_key);
          orders.set(key, true); creates++;
          return { status: 201 };
        }
        const m = p.match(/^\/orders\/([^/]+)\/([\w-]+)$/);
        if (m) {
          if (!orders.has(`${biz}:${m[1]}`)) return { status: 404 };   // order not in yet
          ops.push(`${biz}:${m[1]}:${m[2]}`);
          return { status: 200 };
        }
        return { status: 200 };   // a standalone write (not exercised here)
      };
      return { orders, numbers, ops, handle, creates: () => creates };
    };

    const flaky = new Set();
    const tills = [];
    let expectedOrders = 0, expectedDeps = 0;

    for (let b = 0; b < BUSINESSES; b++) {
      const branch = `BR${b}`;
      for (let t = 0; t < TILLS; t++) {
        const store = new M.InMemoryBuffer();
        for (let i = 0; i < ORDERS; i++) {
          const uuid = `O-${b}-${t}-${i}`;
          // Crack 2 fuel: tills 1 and 2 both mint the SAME number for order i=2 in the same branch — a real cross-till
          // collision. Till 1 claims it first (round-robin), till 2 gets the 409 and re-numbers.
          const number = (i === 2 && (t === 1 || t === 2)) ? `DUP-${b}` : `N-${b}-${t}-${i}`;
          await M.enqueue(store, { method: 'POST', path: '/api/orders', body: { uuid, order_number: number } });
          expectedOrders++;
          // Crack 1 fuel: order i=1 is flaky (two 5xx blips) AND carries a void rung up right after it — the void must be
          // held through the blips, not stranded.
          if (i === 1) { flaky.add(uuid); await M.enqueue(store, { method: 'POST', path: `/api/orders/${uuid}/void`, body: {} }); expectedDeps++; }
          else if (i === 2) { await M.enqueue(store, { method: 'POST', path: `/api/orders/${uuid}/pay`, body: { amount: 100 } }); expectedDeps++; }
          else if (i % 2 === 0) { await M.enqueue(store, { method: 'POST', path: `/api/orders/${uuid}/pay`, body: { amount: 50 } }); expectedDeps++; }
          else { await M.enqueue(store, { method: 'POST', path: `/api/orders/${uuid}/refund`, body: { amount: 25 } }); expectedDeps++; }
        }
        tills.push({ b, t, branch, store });
      }
    }

    const cloud = makeCloud(flaky);
    let renumberedTotal = 0, freshN = 0;
    const freshNumber = () => `FRESH-${++freshN}`;   // deterministic + guaranteed unique, so the assertions never flake

    // Drain round-robin (till 0, 1, 2 per business, in order) until every buffer is empty of pending rows — the shape of
    // tablets reconnecting and pushing. A renumber resolves inside one runReplay; a blip clears across a couple of rounds.
    const pendingLeft = async () => {
      let n = 0;
      for (const till of tills) n += (await till.store.all()).filter((r) => r.state !== 'synced' && !(r.state === 'failed' && r.tries >= 5)).length;
      return n;
    };
    let rounds = 0;
    do {
      for (const till of tills) {
        const sender = async (r) => { const resp = cloud.handle(till.b, till.branch, r); return M.ackFromStatus(r, resp.status, resp.code); };
        const res = await M.runReplay(till.store, sender, new Date().toISOString(), { renumber: freshNumber });
        renumberedTotal += res.renumbered;
      }
      rounds++;
    } while ((await pendingLeft()) > 0 && rounds < 15);

    // ── invariants ────────────────────────────────────────────────────────────────────────────────────────────────
    ok(`drained in ${rounds} rounds (< 15 — no spin)`, rounds < 15);
    ok('nothing left pending or stuck in any buffer', (await pendingLeft()) === 0);

    let allSynced = true, parked = 0, badNumbers = 0;
    const seenNumbers = new Map();   // `${biz}:${branch}` -> Set(order_number) to re-check per-branch uniqueness client-side
    for (const till of tills) {
      for (const r of await till.store.all()) {
        if (r.state !== 'synced') allSynced = false;
        if (r.state === 'failed' && r.tries >= 5) parked++;
        if (r.kind === 'order') {
          const k = `${till.b}:${till.branch}`;
          if (!seenNumbers.has(k)) seenNumbers.set(k, new Set());
          const set = seenNumbers.get(k);
          if (set.has(r.req.body.order_number)) badNumbers++;   // two sales share a display number in one branch
          set.add(r.req.body.order_number);
        }
      }
    }
    ok('every buffered row is synced (no sale or dependent left behind)', allSynced);
    ok('no row is parked for a manager (the happy path leaves nothing stuck)', parked === 0);
    eq('no two sales in a branch share a display number', badNumbers, 0);

    eq('the cloud holds exactly one row per distinct sale (no double-count)', cloud.orders.size, expectedOrders);
    eq('every create that landed was a real create (duplicates/renumbers did not inflate it)', cloud.creates(), expectedOrders);
    eq('every dependent (void / payment / refund) was applied exactly once', cloud.ops.length, expectedDeps);
    ok(`collisions were re-numbered and resolved (renumbered=${renumberedTotal})`, renumberedTotal === BUSINESSES, `expected ${BUSINESSES}`);

    console.log(`     (${expectedOrders} sales + ${expectedDeps} dependents across ${tills.length} tills; ${renumberedTotal} re-numbered)`);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
};

run().catch((e) => { console.error(e); process.exit(1); });
