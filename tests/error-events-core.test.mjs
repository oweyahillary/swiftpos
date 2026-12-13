/**
 * error-events-core.test.mjs — in-house error details (docs/SCOPE-OBSERVABILITY.md): the PURE fingerprinting
 * behind public.error_events (migration 211), driven directly, plus the wiring pins.
 *
 *   node --no-warnings tests/error-events-core.test.mjs
 *
 * WHY: the whole point is that the SAME fault collapses to ONE row that counts up (a failing route can't flood the
 * table) while genuinely different faults stay apart — so the fingerprint must fold volatile ids/numbers but keep
 * what distinguishes one bug from another. And the privacy promise (only message/stack/path/method/status; the
 * query string dropped; the stack truncated) has to actually hold.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - normalizeMessage not folding numbers        → "two ids collapse to one fingerprint" fails
 *   - normalizePath not dropping the query string → "the query string is never kept" fails
 *   - buildErrorFields not truncating the stack   → "the stack is truncated" fails
 *   - the error handler recording on 413/CORS too  → "only the 500 branch records" fails
 *   - recordError not latching the table-missing   → "recordError stops after the table is missing" fails
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };

function requireFrom(dirs, name) {
  for (const d of dirs) { try { return createRequire(path.join(ROOT, d, 'package.json'))(name); } catch { /* next */ } }
  throw new Error(`cannot resolve ${name}`);
}
const esbuild = requireFrom(['apps/server', 'apps/dashboard', 'apps/android'], 'esbuild');

function bundle(tag, entryTs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  fs.writeFileSync(path.join(tmp, 'entry.ts'), `export * from ${JSON.stringify(path.join(ROOT, entryTs))};\n`);
  esbuild.buildSync({
    entryPoints: [path.join(tmp, 'entry.ts')], bundle: true, format: 'cjs', platform: 'node',
    outfile: path.join(tmp, 'out.cjs'), resolveExtensions: ['.ts', '.tsx', '.js', '.json'], logLevel: 'silent',
  });
  return createRequire(import.meta.url)(path.join(tmp, 'out.cjs'));
}

const E = bundle('err-core', 'apps/server/src/lib/errorEventsCore.ts');

const run = () => {
  console.log('\nnormalizeMessage — volatile parts fold out');
  ok('numbers fold to a placeholder', E.normalizeMessage('order 123 failed') === E.normalizeMessage('order 456 failed'),
    `${E.normalizeMessage('order 123 failed')} vs ${E.normalizeMessage('order 456 failed')}`);
  ok('uuids fold out', E.normalizeMessage('no row 11111111-1111-4111-8111-111111111111') === E.normalizeMessage('no row 22222222-2222-4222-8222-222222222222'));
  ok('quoted values fold out', E.normalizeMessage('column "abc" missing') === E.normalizeMessage('column "xyz" missing'));
  ok('different wording stays different', E.normalizeMessage('timeout talking to Supabase') !== E.normalizeMessage('null is not an object'));

  console.log('\nnormalizePath — query dropped, ids folded');
  ok('the query string is never kept (no token leaks)', E.normalizePath('/api/orders?token=secret123') === '/api/orders',
    E.normalizePath('/api/orders?token=secret123'));
  ok('the hash fragment is dropped too', E.normalizePath('/api/orders#frag') === '/api/orders');
  ok('a numeric id segment folds to :id', E.normalizePath('/api/orders/42/items') === '/api/orders/:id/items');
  ok('a uuid segment folds to :id', E.normalizePath('/api/orders/11111111-1111-4111-8111-111111111111') === '/api/orders/:id');
  ok('null path → null', E.normalizePath(null) === null && E.normalizePath(undefined) === null);

  console.log('\nbuildErrorFields — the stored row');
  {
    const a = E.buildErrorFields({ message: 'order 1 failed', path: '/api/orders/1', method: 'post', status: 500 });
    const b = E.buildErrorFields({ message: 'order 2 failed', path: '/api/orders/2', method: 'POST', status: 500 });
    ok('two ids collapse to one fingerprint', a.fingerprint === b.fingerprint, `${a.fingerprint} vs ${b.fingerprint}`);
    ok('the method is upper-cased', a.method === 'POST');
    const c = E.buildErrorFields({ message: 'order 1 failed', path: '/api/orders/1', method: 'POST', status: 404 });
    ok('a different status is a different fingerprint', a.fingerprint !== c.fingerprint);
    const d = E.buildErrorFields({ message: 'totally different', path: '/api/orders/1', method: 'POST', status: 500 });
    ok('a different message is a different fingerprint', a.fingerprint !== d.fingerprint);
  }
  {
    const big = E.buildErrorFields({ message: 'x'.repeat(2000), stack: 's'.repeat(99999) });
    ok('the message is truncated', big.message.length <= 500, String(big.message.length));
    ok('the stack is truncated', big.stack.length <= 4000, String(big.stack.length));
    ok('the fingerprint is 8 hex chars', /^[0-9a-f]{8}$/.test(big.fingerprint), big.fingerprint);
  }
  {
    const f = E.buildErrorFields({ message: 'boom' });   // no path/method/status/stack
    ok('a bare error still fingerprints (nulls where absent)', typeof f.fingerprint === 'string' && f.path === null && f.method === null && f.status === null && f.stack === null);
  }
  ok('hash is stable and dependency-free', E.hash('abc') === E.hash('abc') && E.hash('abc') !== E.hash('abd'));

  console.log('\nwiring (source pins)');
  {
    const idx = read('apps/server/src/index.ts');
    ok('the global error handler records the fault', /void recordError\(\s*\{\s*message: err\.message/.test(idx));
    ok('the fault is tagged with its release and affected business (213)', /release: buildInfo\(\)\.commit,\s*businessId: req\.businessId/.test(idx));
    ok('only the 500 branch records (413 / CORS return before it)', idx.indexOf('void recordError(') > idx.indexOf("err.message.startsWith('CORS:')"));
    ok('the path is stored without its query string', /\.split\('\?'\)\[0\][^;]*method: req\.method/.test(idx) || /path: \(req\.originalUrl \|\| req\.url \|\| ''\)\.split\('\?'\)\[0\]/.test(idx));
  }
  {
    const ev = read('apps/server/src/lib/errorEvents.ts');
    ok('recordError uses the atomic upsert RPC', /\.rpc\('record_error_event'/.test(ev));
    ok('recordError stops after the table is missing (latch)', /unavailable\s*=\s*true/.test(ev) && /if \(unavailable\) return/.test(ev));
    ok('pruneErrors drops by last_seen', /\.from\('error_events'\)[\s\S]*\.delete\(\)[\s\S]*\.lt\('last_seen'/.test(ev));
  }
  {
    const r = read('apps/server/src/routes/errorsAdmin.ts');
    ok('the errors route is super-admin only', /router\.use\(requireAdmin,\s*requireSuperAdmin\)/.test(r));
  }
  {
    const index = read('apps/server/src/routes/index.ts');
    const mount = index.indexOf("router.use('/admin/errors'");
    const catchAll = index.indexOf("router.use('/admin',");
    ok('errors route is imported and mounted', mount > 0 && /import errorsAdminRoutes\s+from '\.\/errorsAdmin'/.test(index));
    ok('errors mounts before the /admin catch-all', mount > 0 && catchAll > 0 && mount < catchAll, `mount=${mount} catchAll=${catchAll}`);
  }
  {
    const wd = read('apps/server/src/jobs/watchdog.ts');
    ok('the watchdog prunes errors on the hourly gate', /pruneErrors\(\)/.test(wd));
  }
  {
    const page = read('apps/admin/src/SystemPage.tsx');
    ok('the System page mounts the errors panel', /<ErrorsPanel req=\{req\}/.test(page));
    ok('the panel reads the admin errors route', /req\("GET", "\/errors/.test(page));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};

run();
assert.ok(true);
