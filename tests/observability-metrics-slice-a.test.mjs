/**
 * observability-metrics-slice-a.test.mjs — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4):
 * the watchdog's load/sync numbers, kept as a time series in public.metrics (migration 210) and charted on
 * the admin System page.
 *
 *   node --no-warnings tests/observability-metrics-slice-a.test.mjs
 *
 * WHY: the watchdog already measures p95 answer time, event-loop delay, DB ping and request/error counts
 * every ~10 min, then throws them away after a yes/no overload decision — so there is no trend to look at,
 * and no sync-lag SLI. buildMetricRows (pure) turns one reading + the fleet's last-sync times into the rows
 * to store. This test drives that pure function directly and pins the wiring (collector, read allow-list,
 * route gate + mount).
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - buildMetricRows emitting a row for a null value (p95Ms/loopLagMs/dbPingMs) → "a null load value makes no row" fails
 *   - buildMetricRows using (lastSync - now) instead of (now - lastSync)        → "sync lag is seconds since last sync" fails
 *   - buildMetricRows skipping the fleet p95 row                                → "a fleet sync-lag p95 row is emitted" fails
 *   - buildMetricRows ignoring excludeBusiness (counting a locked till)          → "an excluded business gets no per-device row" / "the fleet p95 ignores excluded devices" fail
 *   - metrics.ts dropping the lapsed/unwatched exclusion (sampler counts locked) → "the sampler reuses the alert path's lock/licence exclusion" fails
 *   - buildMetricRows emitting a resource row for a null value (host load)        → "a null resource value makes no row" fails
 *   - metrics.ts not passing readProcess() to buildMetricRows                     → "the sampler stores the server/host resources" fails
 *   - p95 index off by one (Math.floor instead of ceil-1)                        → "p95 matches requestLoad's index" fails
 *   - readSeries not allow-listing against METRIC_KEYS (metrics.ts)             → "readSeries allow-lists the metric key" fails
 *   - the /admin/metrics mount placed AFTER the catch-all /admin (index.ts)      → "metrics mounts before the /admin catch-all" fails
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

const M = bundle('obs-metrics', 'apps/server/src/lib/metricsSample.ts');

const NOW = Date.parse('2026-12-10T12:00:00Z');
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();

const run = () => {
  console.log('\np95 (pure) — the same index watchdogCounters.requestLoad uses');
  ok('empty → null', M.p95([]) === null);
  ok('single → that value', M.p95([5]) === 5);
  ok('p95 matches requestLoad\'s index (10 items → the 10th)', M.p95([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) === 10);
  ok('p95 matches requestLoad\'s index (20 items → the 19th)', M.p95([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) === 19);

  console.log('\nbuildMetricRows (pure) — cloud-wide load rows');
  {
    const rows = M.buildMetricRows({ requests: 42, p95Ms: 120, loopLagMs: 8, dbPingMs: 30, errors: 2 }, [], NOW);
    const by = Object.fromEntries(rows.map((r) => [r.metric, r]));
    ok('a row per finite load value', by['server.requests']?.value === 42 && by['server.p95_ms']?.value === 120
      && by['server.loop_lag_ms']?.value === 8 && by['server.db_ping_ms']?.value === 30 && by['server.errors']?.value === 2);
    ok('cloud-wide rows carry no business/device', rows.every((r) => r.businessId === null && r.deviceId === null));
  }
  {
    const rows = M.buildMetricRows({ requests: 0, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, [], NOW);
    const keys = rows.map((r) => r.metric);
    ok('a null load value makes no row (a gap is honest; a 0 would be a lie)',
      !keys.includes('server.p95_ms') && !keys.includes('server.loop_lag_ms') && !keys.includes('server.db_ping_ms'), keys.join(','));
    ok('requests/errors still recorded at 0 (a real count)', keys.includes('server.requests') && keys.includes('server.errors'));
  }

  console.log('\nbuildMetricRows (pure) — per-device sync lag + fleet p95');
  {
    const devices = [
      { deviceId: 'd-recent', businessId: 'biz-1', lastSyncAt: iso(60_000) },     // 60 s ago
      { deviceId: 'd-stale', businessId: 'biz-2', lastSyncAt: iso(3_600_000) },   // 1 h ago
      { deviceId: 'd-never', businessId: 'biz-3', lastSyncAt: null },             // never synced — skipped
      { deviceId: 'd-bad', businessId: 'biz-4', lastSyncAt: 'not-a-date' },       // unparseable — skipped
    ];
    const rows = M.buildMetricRows({ requests: 1, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, devices, NOW);
    const lag = rows.filter((r) => r.metric === 'sync.lag_seconds');
    ok('one sync-lag row per device that has synced (the other two skipped)', lag.length === 2, `got ${lag.length}`);
    const recent = lag.find((r) => r.deviceId === 'd-recent');
    ok('sync lag is seconds since last sync (now − lastSync)', recent?.value === 60, String(recent?.value));
    ok('a per-device row carries its business and device', recent?.businessId === 'biz-1' && recent?.deviceId === 'd-recent');
    const fleet = rows.find((r) => r.metric === 'sync.lag_p95_seconds');
    ok('a fleet sync-lag p95 row is emitted (cloud-wide)', !!fleet && fleet.businessId === null && fleet.deviceId === null);
    ok('the fleet p95 is the p95 of the device lags', fleet?.value === M.p95([60, 3600]));
  }
  {
    const rows = M.buildMetricRows({ requests: 1, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, [], NOW);
    ok('no fleet p95 row when no device has synced', !rows.some((r) => r.metric === 'sync.lag_p95_seconds'));
  }

  console.log('\nbuildMetricRows (pure) — a locked / unlicensed business is not counted (A581/A627)');
  {
    const devices = [
      { deviceId: 'd-live',   businessId: 'biz-live',   lastSyncAt: iso(60_000) },           // a paying client's POS, 60 s behind
      { deviceId: 'd-locked', businessId: 'biz-locked', lastSyncAt: iso(8 * 86_400_000) },   // a LOCKED client's POS, 8 days behind — off the cloud on purpose
    ];
    const rows = M.buildMetricRows({ requests: 1, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, devices, NOW, new Set(['biz-locked']));
    const lag = rows.filter((r) => r.metric === 'sync.lag_seconds');
    ok('an excluded business gets no per-device row (its POS is not "behind")', lag.length === 1 && lag[0].deviceId === 'd-live', `got ${lag.map((r) => r.deviceId).join(',')}`);
    const fleet = rows.find((r) => r.metric === 'sync.lag_p95_seconds');
    ok('the fleet p95 ignores excluded devices (one locked POS does not read as the whole fleet 8 d behind)', fleet?.value === 60, String(fleet?.value));
  }

  console.log('\nbuildMetricRows (pure) — server/host resource rows');
  {
    const proc = { rssBytes: 123_456_789, heapUsedBytes: 23_456_789, uptimeSeconds: 3600, hostLoad1: 0.42, hostMemUsedPct: 61.5 };
    const rows = M.buildMetricRows({ requests: 0, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, [], NOW, new Set(), proc);
    const by = Object.fromEntries(rows.map((r) => [r.metric, r]));
    ok('a cloud-wide row per finite resource value', by['server.rss_bytes']?.value === 123_456_789 && by['server.heap_used_bytes']?.value === 23_456_789
      && by['server.uptime_seconds']?.value === 3600 && by['host.load1']?.value === 0.42 && by['host.mem_used_pct']?.value === 61.5);
    ok('resource rows carry no business/device', ['server.rss_bytes', 'server.heap_used_bytes', 'server.uptime_seconds', 'host.load1', 'host.mem_used_pct']
      .every((k) => by[k] && by[k].businessId === null && by[k].deviceId === null));
  }
  {
    const proc = { rssBytes: 100, heapUsedBytes: null, uptimeSeconds: 10, hostLoad1: null, hostMemUsedPct: null };
    const keys = M.buildMetricRows({ requests: 0, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, [], NOW, new Set(), proc).map((r) => r.metric);
    ok('a null resource value makes no row (host load on a platform without one)',
      !keys.includes('host.load1') && !keys.includes('server.heap_used_bytes') && !keys.includes('host.mem_used_pct'), keys.join(','));
    ok('finite resource values are still recorded', keys.includes('server.rss_bytes') && keys.includes('server.uptime_seconds'));
  }
  {
    const rows = M.buildMetricRows({ requests: 1, p95Ms: null, loopLagMs: null, dbPingMs: null, errors: 0 }, [], NOW);
    ok('no resource rows when no proc reading is passed', !rows.some((r) => r.metric === 'server.rss_bytes' || r.metric.startsWith('host.')), rows.map((r) => r.metric).join(','));
  }

  console.log('\nMETRIC_KEYS (the read allow-list)');
  ok('exactly the twelve keys this slice writes', new Set(M.METRIC_KEYS).size === 12
    && ['server.requests', 'server.p95_ms', 'server.loop_lag_ms', 'server.db_ping_ms', 'server.errors', 'sync.lag_seconds', 'sync.lag_p95_seconds',
        'server.rss_bytes', 'server.heap_used_bytes', 'server.uptime_seconds', 'host.load1', 'host.mem_used_pct'].every((k) => M.METRIC_KEYS.includes(k)),
    M.METRIC_KEYS.join(','));

  console.log('\nwiring (source pins)');
  {
    const wd = read('apps/server/src/jobs/watchdog.ts');
    ok('watchdog imports the collector', /import\s*\{[^}]*sampleAndStore[^}]*pruneMetrics[^}]*\}\s*from\s*'\.\.\/lib\/metrics'/.test(wd));
    ok('watchdog persists the load sample each run', /await sampleAndStore\(\{\s*\.\.\.load,\s*errors:/.test(wd));
    ok('watchdog prunes (bounded retention)', /pruneMetrics\(\)/.test(wd));
    ok('the load reading is captured once (takeLoopLag is not read twice)',
      (wd.match(/takeLoopLag\(\)/g) || []).length === 1, 'takeLoopLag resets the counter — reading it twice would halve the lag');
  }
  {
    const m = read('apps/server/src/lib/metrics.ts');
    ok('metrics.ts writes the metrics table', /\.from\('metrics'\)/.test(m) && /\.insert\(/.test(m));
    ok('metrics.ts prunes by ts', /\.delete\(\)\s*\.lt\('ts'/.test(m));
    ok('readSeries allow-lists the metric key', /METRIC_KEYS\.includes\(metric\)/.test(m));
    ok('the fleet read is scoped to recently-active devices', /last_seen_at/.test(m) && /ACTIVE_WINDOW_DAYS/.test(m));
    ok('the sampler reuses the alert path\'s lock/licence exclusion (A581/A627)',
      /lapsedBusinessIds\(/.test(m) && /desktopOnlyUnwatchedIds\(/.test(m) && /buildMetricRows\([^;]*excludeBusiness/.test(m));
    ok('the sampler stores the server/host resources (readProcess passed to buildMetricRows)',
      /function readProcess\(/.test(m) && /process\.memoryUsage\(\)/.test(m) && /buildMetricRows\([^;]*readProcess\(\)\)/.test(m));
  }
  {
    const r = read('apps/server/src/routes/metricsAdmin.ts');
    ok('the route is super-admin only', /router\.use\(requireAdmin,\s*requireSuperAdmin\)/.test(r));
    ok('the series route validates the metric against the allow-list', /METRIC_KEYS\.includes\(metric\)/.test(r));
  }
  {
    const idx = read('apps/server/src/routes/index.ts');
    const mount = idx.indexOf("router.use('/admin/metrics'");
    const catchAll = idx.indexOf("router.use('/admin',");
    ok('metrics route is imported and mounted', mount > 0 && /import metricsAdminRoutes\s+from '\.\/metricsAdmin'/.test(idx));
    ok('metrics mounts before the /admin catch-all', mount > 0 && catchAll > 0 && mount < catchAll, `mount=${mount} catchAll=${catchAll}`);
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};

run();
assert.ok(true);
