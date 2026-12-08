// The Try ZapTill demo (/try/): every step can be done (a tap point or a scan button), every picture it shows exists,
// and its words keep the owner's rules: "point of sale", never "till"; no price of ZapTill itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { TRY_TRADES, framesUsed, tapFor } from '../src/lib/tryDemo.ts';

const taps = JSON.parse(readFileSync(new URL('../src/lib/try.generated.json', import.meta.url), 'utf8'));
const pub = (p) => new URL(`../public${p}`, import.meta.url);

test('a shop, a restaurant and a petrol station each have a demo', () => {
  assert.deepEqual(TRY_TRADES.map((t) => t.id).sort(), ['fuel', 'grill', 'shop']);
});

test('every step has somewhere to tap inside the screen, or a scan button', () => {
  for (const t of TRY_TRADES) {
    t.steps.forEach((s, k) => {
      const at = tapFor(t, k, taps);
      if (s.scan) return assert.equal(at, null, `${t.id} step ${k + 1}`);
      assert.ok(at, `${t.id} step ${k + 1} has no tap point`);
      assert.ok(at.x > 0 && at.x < 1280 && at.y > 0 && at.y < 800, `${t.id} step ${k + 1} taps off the screen`);
    });
  }
});

test('every picture the demo shows is in public/try', () => {
  for (const t of TRY_TRADES) {
    for (const f of framesUsed(t)) assert.ok(existsSync(pub(`/try/${t.id}-${String(f).padStart(2, '0')}.webp`)), `${t.id} frame ${f}`);
    assert.ok(existsSync(pub(`/try/slip-${t.id}.webp`)), `${t.id} slip`);
    assert.ok(existsSync(pub(t.mark)), `${t.id} mark`);
  }
});

test('the words say point of sale, never till, and quote no ZapTill price', () => {
  for (const t of TRY_TRADES) {
    const words = [t.label, t.business, t.slipAlt, t.slipTitle, ...t.steps.flatMap((s) => [s.say, s.scan ?? '', ...(s.log ?? [])])].join(' \n ');
    assert.ok(!/\btill(s|'s)?\b/i.test(words), `${t.id} says "till"`);
    assert.ok(!/ZapTill[^.]*KES|per month|a year|setup fee/i.test(words), `${t.id} quotes a price of ZapTill`);
  }
});
