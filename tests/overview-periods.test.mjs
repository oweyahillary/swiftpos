/**
 * overview-periods.test.mjs — the date windows behind the Overview's new "pick a day / period" control.
 *
 * Drives the REAL apps/dashboard/src/pages/overview/periods.ts (bundled with esbuild so its localDate import resolves),
 * with an injected `now` so the assertions are deterministic. Guards the window boundaries and the comparison window the
 * ▲/▼ delta uses — an off-by-one there would quietly show the wrong day's or week's numbers.
 *
 * MUTATION CHECK (by hand 2026-12-14): break comparisonRange (cFrom off by one) → the "last 7 days" compare assertion
 * fails; change last7 to -7 days → the from-boundary assertion fails. Reverted — all green.
 */
import assert from 'node:assert';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// esbuild is a dashboard dev-dep (not hoisted to the repo root), so resolve it from there.
const require = createRequire(path.join(ROOT, 'apps/dashboard/package.json'));
const { build } = require('esbuild');
const entry = path.join(ROOT, 'apps/dashboard/src/pages/overview/periods.ts');
const out = path.join(os.tmpdir(), `periods-${process.pid}-${Date.now()}.mjs`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });
const M = await import(pathToFileURL(out).href);
fs.rmSync(out, { force: true });

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log(`PASS  ${name}`); pass++; }
  catch (e) { console.log(`FAIL  ${name}\n      ${e.message}`); fail++; }
}

// A fixed "now": Monday 14 December 2026, 10:00 local. presetPeriods takes `now` so this is deterministic.
const now = new Date(2026, 11, 14, 10, 0, 0);
const byKey = Object.fromEntries(M.presetPeriods(now).map(p => [p.key, p]));

check('today is a single live day = 2026-12-14', () => {
  const t = byKey.today;
  assert.strictEqual(t.from, '2026-12-14');
  assert.strictEqual(t.to, '2026-12-14');
  assert.strictEqual(t.live, true);
});

check('yesterday is the prior single day, not live', () => {
  const y = byKey.yesterday;
  assert.strictEqual(y.from, '2026-12-13');
  assert.strictEqual(y.to, '2026-12-13');
  assert.strictEqual(y.live, false);
});

check('last 7 days = 2026-12-08 … 2026-12-14 inclusive (7 days)', () => {
  const w = byKey.last7;
  assert.strictEqual(w.from, '2026-12-08');
  assert.strictEqual(w.to, '2026-12-14');
  assert.strictEqual(M.periodDays(w), 7);
  assert.strictEqual(w.live, false);
});

check('last 30 days spans 30 inclusive days ending today', () => {
  const w = byKey.last30;
  assert.strictEqual(w.to, '2026-12-14');
  assert.strictEqual(w.from, '2026-11-15');
  assert.strictEqual(M.periodDays(w), 30);
});

check('this month = the 1st to today', () => {
  const w = byKey.month;
  assert.strictEqual(w.from, '2026-12-01');
  assert.strictEqual(w.to, '2026-12-14');
});

check('comparison window is the equal-length block immediately before', () => {
  // today (1 day) → the day before
  assert.deepStrictEqual(M.comparisonRange(byKey.today), { from: '2026-12-13', to: '2026-12-13' });
  // last 7 days (08–14) → the previous 7 days (01–07)
  assert.deepStrictEqual(M.comparisonRange(byKey.last7), { from: '2026-12-01', to: '2026-12-07' });
});

check('compare note matches the window length', () => {
  assert.strictEqual(M.compareNote(byKey.today), 'vs yesterday');
  assert.strictEqual(M.compareNote(byKey.yesterday), 'vs prev. day');
  assert.strictEqual(M.compareNote(byKey.last7), 'vs prev. 7d');
});

check('a picked past day is a single, non-live window', () => {
  const d = M.customDayPeriod('2026-12-10', now);
  assert.strictEqual(d.from, '2026-12-10');
  assert.strictEqual(d.to, '2026-12-10');
  assert.strictEqual(d.live, false);
  assert.deepStrictEqual(M.comparisonRange(d), { from: '2026-12-09', to: '2026-12-09' });
});

check('picking today via the date input is live', () => {
  assert.strictEqual(M.customDayPeriod('2026-12-14', now).live, true);
});

check('a custom range keeps its inclusive From–To and is not live', () => {
  const r = M.customRangePeriod('2026-12-08', '2026-12-12', now);
  assert.strictEqual(r.from, '2026-12-08');
  assert.strictEqual(r.to, '2026-12-12');
  assert.strictEqual(r.live, false);
  assert.strictEqual(M.periodDays(r), 5);
  // its compare window is the equal-length block immediately before (03–07)
  assert.deepStrictEqual(M.comparisonRange(r), { from: '2026-12-03', to: '2026-12-07' });
  assert.strictEqual(M.compareNote(r), 'vs prev. 5d');
});

check('a custom range is order-normalised (From after To is swapped)', () => {
  const r = M.customRangePeriod('2026-12-12', '2026-12-08', now);
  assert.strictEqual(r.from, '2026-12-08');
  assert.strictEqual(r.to, '2026-12-12');
});

check('a single-day custom range that is today is live', () => {
  const r = M.customRangePeriod('2026-12-14', '2026-12-14', now);
  assert.strictEqual(r.from, '2026-12-14');
  assert.strictEqual(r.to, '2026-12-14');
  assert.strictEqual(r.live, true);
  // a past single-day range is not live
  assert.strictEqual(M.customRangePeriod('2026-12-10', '2026-12-10', now).live, false);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
