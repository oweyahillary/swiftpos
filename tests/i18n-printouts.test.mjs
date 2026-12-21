// Multilingual — phase 2, the printouts (docs/SCOPE-MULTILINGUAL.md §5.3).
//
// Owner, 2026-12-20: "the client should decide if the receipt should be english, arabic or both and each receipt should
// be independent i.e Customer can be english, dispatcher and kitchen arabic". Arabic prints as an IMAGE (a thermal
// printer's own font has no Arabic); Kiswahili as printer text; "both" = each line in English with the second language's
// words under it, values once.
//
//   node tests/i18n-printouts.test.mjs        (needs packages/core and shared/printing built — ci-local builds both)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-20):
//   - sealValue returns the value unsealed                 → "a value inside Arabic is sealed left to right" fails
//   - varsIn seals numbers too                             → "Arabic plural forms read the count" fails
//   - glossSay keeps every value                           → "both: the second language carries labels only" fails
//   - the English re-render dropped from drawThenQueue     → "a ticket whose drawing fails still prints, in English" fails
//   - an en.ts print.* word changed                        → "the catalogue's English is the printouts' English" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadTs } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const P = await loadTs('shared/printing/src/index.ts');   // from source: CI's offline suites build no dist
const { printoutLanguages } = require('@zaptill/core/printoutLanguages');
const { CATALOGUES } = require('@zaptill/core/messages/all');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const langs = (modes, second = 'ar') => printoutLanguages({ receipt: 'en', kitchen: 'en', dispatch: 'en', ...modes }, second, CATALOGUES);
const station = (kind, mm = 80) => kind === 'receipt' ? P.receiptPreset('r', 'POS', mm)
  : kind === 'kitchen' ? P.kitchenPreset(P.SAMPLE_KITCHEN, 'Kitchen', mm) : P.dispatchPreset(P.SAMPLE_DISPATCH, 'Dispatch', mm);
const render = (kind, languages, mm) => P.renderTicket({ order: P.sampleOrder, business: P.sampleBusiness, station: station(kind, mm), languages });
const bytes = (doc) => Buffer.from(P.toEscPos(doc, { cut: true })).toString('hex');
const scripts = (doc) => doc.blocks.filter((b) => b.kind === 'script');
const texts = (doc) => doc.blocks.filter((b) => b.kind === 'text').map((b) => b.text);

// ── The words ──────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('the catalogue\'s English is the printouts\' English (one set of words for the reviewer)', () => {
  for (const k of P.PRINT_WORD_KEYS) assert.equal(CATALOGUES.en[`print.${k}`], P.PRINT_WORDS_EN[k], k);
  const printKeys = Object.keys(CATALOGUES.en).filter((k) => k.startsWith('print.')).map((k) => k.slice(6)).sort();
  assert.deepEqual(printKeys, [...P.PRINT_WORD_KEYS].sort(), 'no print.* word the printouts do not use');
});
await ok('Kiswahili printout words are plain ASCII (the printer prints them in its own font)', () => {
  for (const [k, v] of Object.entries(CATALOGUES.sw)) {
    if (!k.startsWith('print.')) continue;
    for (const s of typeof v === 'string' ? [v] : Object.values(v)) assert.ok(/^[\x20-\x7e]*$/.test(s), `${k}: ${s}`);
  }
});
await ok('M-Pesa\'s "Buy Goods" is never translated (the customer looks for it in their M-Pesa menu)', () => {
  assert.ok(!P.PRINT_WORD_KEYS.some((k) => /buyGoods/i.test(k)));
  const doc = render('receipt', langs({ receipt: 'second' }));
  assert.ok(texts(doc).some((t) => /BUY GOODS:/.test(t)), 'printed as printer text');
});

// ── English stays the old paper ────────────────────────────────────────────────────────────────────────────────────
await ok('no languages, English chosen, or the switch off: every printout is byte for byte the English one', () => {
  for (const kind of ['receipt', 'kitchen', 'dispatch']) {
    const before = bytes(render(kind, undefined));
    assert.equal(bytes(render(kind, langs({}))), before, `${kind}: English chosen`);
    assert.equal(bytes(render(kind, langs({ [kind]: 'second' }, null))), before, `${kind}: no second language in force`);
  }
});

// ── Each printout independent ──────────────────────────────────────────────────────────────────────────────────────
await ok('each printout in its own language: receipt English, kitchen Arabic, dispatch both', () => {
  const l = langs({ receipt: 'en', kitchen: 'second', dispatch: 'both' });
  assert.equal(scripts(render('receipt', l)).length, 0);
  assert.equal(bytes(render('receipt', l)), bytes(render('receipt', undefined)));
  const kitchen = render('kitchen', l);
  assert.ok(scripts(kitchen).length > 0 && scripts(kitchen).every((b) => b.lang === 'ar'));
  const dispatch = render('dispatch', l);
  assert.ok(texts(dispatch).some((t) => /Order  T1--5718/.test(t)), 'English line');
  assert.ok(scripts(dispatch).some((b) => b.parts.some((p) => p.text.includes('طلب'))), 'Arabic under it');
});
await ok('Kiswahili prints as printer text, no image', () => {
  const doc = render('receipt', langs({ receipt: 'second' }, 'sw'));
  assert.equal(scripts(doc).length, 0);
  assert.ok(texts(doc).some((t) => /^Jumla ndogo:\s+2,796\.61$/.test(t)));
  assert.ok(texts(doc).some((t) => /^Bidhaa\s+Idad\s+Kiasi$/.test(t)), 'a word longer than its column is cut, the columns stay');
});

// ── Arabic ─────────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('Arabic only: mirrored — labels at the right, amounts at the left', () => {
  const doc = render('receipt', langs({ receipt: 'second' }));
  const sub = scripts(doc).find((b) => b.parts.some((p) => p.text === 'المجموع الفرعي:'));
  assert.ok(sub, 'subtotal drawn');
  assert.deepEqual(sub.parts.map((p) => [p.x, p.anchor]), [[1, 'right'], [0, 'left']]);
  assert.equal(sub.parts[1].text, '2,796.61');
  assert.equal(sub.dir, 'rtl');
  assert.match(sub.fallback, /^SubTotal:\s+2,796\.61$/, 'its English twin, if nothing draws it');
});
await ok('a value inside Arabic is sealed left to right (no "5718--T1", no "000 000 0700")', () => {
  const doc = render('receipt', langs({ receipt: 'second' }));
  const bill = scripts(doc).find((b) => b.parts[0].text.startsWith('رقم الفاتورة'));
  assert.equal(bill.parts[0].text, 'رقم الفاتورة: \u2066T1--5718\u2069');
  assert.equal(P.sealValue('سفري'), 'سفري', 'an Arabic word is not sealed');
});
await ok('Arabic plural forms read the count ("5 أصناف", not "5 صنف")', () => {
  const doc = render('kitchen', langs({ kitchen: 'second' }));
  assert.ok(scripts(doc).some((b) => b.parts.some((p) => p.text === '5 أصناف للتحضير')));
});
await ok('both: the second language carries labels only — values printed once', () => {
  const doc = render('receipt', langs({ receipt: 'both' }));
  const glosses = scripts(doc);
  assert.ok(glosses.every((b) => b.fallback === null), 'a gloss prints nothing if undrawn');
  const all = glosses.flatMap((b) => b.parts.map((p) => p.text)).join(' | ').replace(/[\u2066\u2069]/g, '');   // the seal marks are invisible
  assert.ok(!/T1--5718|2,796|3,300|Amina/.test(all), all);
  assert.ok(/ضريبة القيمة المضافة \(16%\)/.test(all), 'a rate is part of the words');
  assert.ok(/النوع: سفري/.test(all), 'the order type in the second language');
});
await ok('undrawn, an Arabic printout sends its English twin — never "?????"', () => {
  const doc = render('receipt', langs({ receipt: 'second' }));
  const hex = bytes(doc);
  assert.ok(!Buffer.from(hex, 'hex').toString('latin1').includes('???'));
  assert.ok(Buffer.from(hex, 'hex').toString('latin1').includes('SubTotal:'));
});
await ok('drawn lines become images of the right size; a malformed one is refused', () => {
  const doc = render('kitchen', langs({ kitchen: 'second' }), 58);
  const reqs = P.scriptRequests(doc);
  assert.ok(reqs.every((r) => r.widthDots === 384), '58 mm = 384 dots');
  const fake = reqs.map((r) => ({ width: r.widthDots, height: 2, bytes: new Array(2 * r.widthDots / 8).fill(0) }));
  const drawn = P.withScriptRasters(doc, fake);
  assert.ok(!P.hasScriptBlocks(drawn) && drawn.blocks.filter((b) => b.kind === 'image').length === reqs.length);
  assert.throws(() => P.withScriptRasters(doc, fake.slice(1)), /drew/);
  assert.throws(() => P.withScriptRasters(doc, [{ ...fake[0], bytes: [1] }, ...fake.slice(1)]), /malformed/);
});
await ok('the drawing function runs on its own (the desktop sends its source to another process)', () => {
  const fn = new Function(`return (${P.SCRIPT_RASTER_SOURCE})`)();
  const calls = [];
  const ctx2d = { measureText: (t) => ({ width: t.length * 10 }), fillRect() {}, fillText: (t, x) => calls.push([t, x]),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) };
  const fakeDoc = { createElement: () => ({ getContext: () => ctx2d }) };
  const out = fn([{ parts: [{ text: 'الإجمالي:', x: 1, anchor: 'right' }, { text: '10.00', x: 0, anchor: 'left' }],
    dir: 'rtl', lang: 'ar', size: 'normal', bold: false, widthDots: 576 }], fakeDoc);
  assert.equal(out.length, 1);
  assert.equal(out[0].width, 576);
  assert.equal(out[0].bytes.length, 72 * out[0].height);
  assert.deepEqual(calls.map((c) => c[0]), ['الإجمالي:', '10.00']);
});

// ── Wiring: both POS ───────────────────────────────────────────────────────────────────────────────────────────────
await ok('desktop: each sale\'s printouts in the owner\'s languages; drawn in a hidden window; English if drawing fails', () => {
  // Phase 3: the bridge reads the languages once (it also decides whether to read the menu's second names) and hands them on.
  has(read('apps/desktop/src/main/escposBridge.ts'), /const languages = tillPrintLanguages\(\);[\s\S]*\n\s*languages,\s+\/\/ multilingual/);
  const pw = read('apps/desktop/src/main/print/printWorker.ts');
  has(pw, /if \(hasScriptBlocks\(doc\)\) \{\s*drawing\.push\(station\.name\);/);
  has(pw, /const english = \(\) => renderTicket\(\{ \.\.\.base, station: resolved, languages: undefined \}\);/);
  has(pw, /catch \(err\) \{[\s\S]{0,200}enqueue\(toEscPos\(english\(\), escOpts\)\);/);
  has(pw, /renderTicket\(\{ \.\.\.base, languages: tillPrintLanguages\(\) \}\)/, 'the test print shows the chosen language');
  const win = read('apps/desktop/src/main/print/scriptRasterWindow.ts');
  has(win, /sandbox: true, nodeIntegration: false, contextIsolation: true/);
  has(win, /JSON\.stringify\(requests\)/, 'printed text is data, never code');
  has(win, /if \(others\.length === 0\) drop\(\);/, 'never keeps the app open');
});
await ok('web POS / Android: the same printouts, drawn on the page\'s canvas; English if drawing fails', () => {
  has(read('apps/dashboard/src/lib/buildReceiptOrder.ts'), /languages:\s+extra\.languages,/);
  for (const f of ['lib/printRouted.ts', 'lib/reprintReceipt.ts', 'pages/pos/PaymentModal.tsx']) has(read(`apps/dashboard/src/${f}`), /languages:\s*webPrintLanguages\(\)/, f);
  lacks(read('apps/dashboard/src/lib/buildReceiptOrder.ts'), /^import (?!type)/m, 'import-free: the Node tests load it as it is');
  const entry = read('scripts/escpos-renderer/entry.ts');
  has(entry, /let doc = renderTicket\(\{ \.\.\.ctx, languages \}\);\s*try \{ doc = rasterizeScriptsSync\(doc\); \}/);
  has(entry, /catch \(err\) \{[^\n]*doc = renderTicket\(ctx\); \}/);
  has(read('apps/dashboard/src/lib/posLanguageCache.ts'), /printLanguages: printLanguagesStored\(init\.printLanguages\),/);
});

function has(src, re, msg) { assert.ok(re.test(src), msg ?? `expected ${re}`); }
function lacks(src, re, msg) { assert.ok(!re.test(src), msg ?? `did not expect ${re}`); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
