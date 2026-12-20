// Multilingual — phase 2b, the POS screens in the cashier's language (docs/SCOPE-MULTILINGUAL.md).
//
// Owner, 2026-12-20: "go ahead with phase 2b" — every screen a cashier works in, on BOTH POS (desktop + web), reads its
// words from a word list (packages/core/src/words/*.ts, Arabic and Kiswahili in messages/screens.*.ts), so a POS set to
// the second language shows it everywhere, and Arabic lays out right to left.
//
// This suite pins:
//   1. every word list is registered (words/index.ts ALL_WORD_SETS — the catalogues and the foundation suite read it),
//   2. each moved screen reads its list, on both POS,
//   3. no English is left showing on a moved screen (scripts/i18n/find-screen-text.cjs; CSS classes and stored/code
//      values are not words),
//   4. what is RECORDED stays English (void / refund reasons — the audit trail and the reports read them),
//   5. the desktop M-Pesa prompt says its checks' words (phoneError / stkWords hand back word-list keys, not text).
//
//   node tests/i18n-screens.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-20):
//   - SHOP_WORDS dropped from ALL_WORD_SETS                        → "every word list is registered" fails
//   - '{w('cancel')}' in VoidModal put back to 'Cancel'           → "no English left on a moved screen" fails
//   - VOID_REASONS translated in place                            → "void and refund reasons are recorded in English" fails
//   - `{cw(words.title)}` back to `{words.title}` (desktop STK)     → "the desktop M-Pesa prompt says its checks' words" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadCore } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const D = 'apps/desktop/src/renderer/';
const W = 'apps/dashboard/src/pages/pos/';

/** The screens phase 2b moved, and the word list(s) each reads. */
const SCREENS = {
  [`${D}pages/POSPage.tsx`]: ['SALE_WORDS', 'TERMS_WORDS'],
  [`${W}CashierScreen.tsx`]: ['SALE_WORDS', 'WEB_SALE_WORDS', 'TERMS_WORDS'],
  [`${D}components/VariantModal.tsx`]: ['SALE_WORDS'],
  [`${D}pages/ShiftPanel.tsx`]: ['SHIFT_WORDS'],
  [`${W}ShiftModal.tsx`]: ['SHIFT_WORDS'],
  [`${D}components/NoteModal.tsx`]: ['DIALOG_WORDS'],
  [`${W}NoteModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/WeightModal.tsx`]: ['DIALOG_WORDS'],
  [`${W}WeightModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/KitchenVoidModal.tsx`]: ['DIALOG_WORDS'],
  [`${W}KitchenVoidModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/HeldOrdersModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/TablesView.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/TransferTableModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/OpenDrawerModal.tsx`]: ['DIALOG_WORDS'],
  [`${D}components/LockCurtain.tsx`]: ['DIALOG_WORDS'],
  [`${D}pages/PinPage.tsx`]: ['SIGNIN_WORDS'],
  [`${W}POSLoginScreen.tsx`]: ['SIGNIN_WORDS'],
  [`${W}POSPage.tsx`]: ['SIGNIN_WORDS'],
  [`${D}components/VoidModal.tsx`]: ['ORDER_WORDS'],
  [`${D}components/OrderDetailPanel.tsx`]: ['ORDER_WORDS'],
  [`${W}POSOrderHistoryTab.tsx`]: ['ORDER_WORDS', 'SALE_WORDS'],
  [`${D}components/MpesaStkPanel.tsx`]: ['MPESA_WORDS'],
  [`${W}MpesaStkPanel.tsx`]: ['MPESA_WORDS'],
  [`${D}components/MpesaReceivedPanel.tsx`]: ['MPESA_WORDS'],
  [`${W}MpesaReceivedList.tsx`]: ['MPESA_WORDS'],
  [`${W}POSDrawer.tsx`]: ['MPESA_WORDS'],
  [`${W}MinimartPOS.tsx`]: ['SHOP_WORDS'],
};

/** Shown but not words to translate: values the code compares or stores (a fallback cashier name, a key), brand names. */
const NOT_WORDS = new Set([
  'Enter', 'Escape', 'Backspace', 'Other', 'ZapTill', 'Unknown', 'Cashier', 'Table', 'Parking', 'Reports', 'Receipt',
  'Fuel', 'Item', 'Void / Refund', 'Void', 'your@email.com', 'st2.…', '&nbsp;·&nbsp;', '&nbsp;',
]);
const isClassOrCode = (t) => /^[a-z0-9:/\[\].%#()!-]+( [a-z0-9:/\[\].%#()!-]+)*$/.test(t)   // CSS classes, ids
  || /^\s*\[data-/.test(t) || /^(rgb|var|rgba)\(/.test(t) || /^\d/.test(t) || t.includes('${');

await ok('every word list is registered in ALL_WORD_SETS', async () => {
  const files = fs.readdirSync(path.join(ROOT, 'packages/core/src/words')).filter((f) => f.endsWith('.ts') && !['define.ts', 'index.ts'].includes(f));
  const { ALL_WORD_SETS } = await loadCore('words/index.ts');
  const index = read('packages/core/src/words/index.ts');
  for (const f of files) {
    const src = read(`packages/core/src/words/${f}`);
    const m = src.match(/export const (\w+) = defineWords\(\s*'([\w.]+)'/);
    assert.ok(m, `${f}: no defineWords list`);
    assert.ok(new RegExp(`ALL_WORD_SETS[^;]*\\b${m[1]}\\b`).test(index), `${m[1]} (${f}) is not in ALL_WORD_SETS`);
    assert.ok(ALL_WORD_SETS.some((s) => s.ns === m[2]), `${m[2]} missing from the built ALL_WORD_SETS`);
  }
  const ns = ALL_WORD_SETS.map((s) => s.ns);
  assert.equal(new Set(ns).size, ns.length, 'two word lists share a namespace');
});

await ok('a plural in English is a plural in every language (Arabic: all six forms)', async () => {
  const { ALL_WORD_SETS } = await loadCore('words/index.ts');
  const { AR_SCREENS } = await loadCore('messages/screens.ar.ts');
  const { SW_SCREENS } = await loadCore('messages/screens.sw.ts');
  for (const set of ALL_WORD_SETS) {
    for (const [k, en] of Object.entries(set.en)) {
      if (typeof en === 'string') continue;
      const key = `${set.ns}.${k}`;
      const ar = AR_SCREENS[key], sw = SW_SCREENS[key];
      assert.ok(ar && typeof ar === 'object', `${key}: Arabic is not a plural`);
      for (const f of ['zero', 'one', 'two', 'few', 'many', 'other']) assert.ok(typeof ar[f] === 'string', `${key}: Arabic lacks '${f}'`);
      assert.ok(sw && typeof sw === 'object' && sw.one && sw.other, `${key}: Kiswahili lacks one/other`);
    }
  }
});

await ok('each moved screen reads its word list (both POS)', () => {
  for (const [file, sets] of Object.entries(SCREENS)) {
    const src = read(file);
    assert.match(src, /from '@zaptill\/ui\/i18n'/, `${file}: no useWords import`);
    for (const set of sets) assert.match(src, new RegExp(`useWords\\(${set}\\)`), `${file}: does not read ${set}`);
  }
});

await ok('no English left showing on a moved screen', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/i18n/find-screen-text.cjs'), ...Object.keys(SCREENS).map((f) => path.join(ROOT, f))],
    { encoding: 'utf8', cwd: ROOT });
  const left = [];
  for (const line of out.split('\n')) {
    const m = line.match(/^(.*?):(\d+)\s+\[[^\]]+\]\s+([\s\S]*)$/);
    if (!m) continue;
    const text = m[3].trim();
    if (!text || NOT_WORDS.has(text) || isClassOrCode(text)) continue;
    left.push(`${path.relative(ROOT, m[1]).replace(/\\/g, '/')}:${m[2]} ${text.slice(0, 80)}`);
  }
  assert.deepEqual(left, [], `English still on screen:\n  ${left.join('\n  ')}`);
});

await ok('void and refund reasons are recorded in English (only the screen translates them)', () => {
  const v = read(`${D}components/VoidModal.tsx`);
  for (const r of ['Customer changed mind', 'Wrong items ordered', 'Duplicate order', 'Test order', 'Item returned', 'Wrong order given',
    'Quality complaint', 'Charged twice', 'Order not delivered']) assert.ok(v.includes(`'${r}'`), `VoidModal: '${r}' is no longer the recorded value`);
  assert.match(v, /posApi\.order\.refund\(order\.id, finalReason\.trim\(\)/, 'the refund sends the English reason');
  assert.match(v, /\{w\(REASON_KEY\[r\] \?\? 'other'\)\}/, 'the reason buttons show the screen words');
  const h = read(`${W}POSOrderHistoryTab.tsx`);
  assert.match(h, /REFUND_REASONS\.map\(r =>[\s\S]{0,200}setRefundReason\(r\)/, 'web history records the English reason');
  assert.match(h, /\{w\(REASON_KEY\[r\] \?\? 'other'\)\}/, 'web history shows the screen words');
});

await ok("the desktop M-Pesa prompt says its checks' words (keys are not text)", () => {
  const s = read(`${D}components/MpesaStkPanel.tsx`);
  assert.match(s, /useWords\(CUSTOMER_WORDS\)/);
  assert.match(s, /setError\(cw\(pErr\)\)/, 'phoneError gives a word-list key — say it');
  assert.match(s, /\{cw\(words\.title\)\}/, 'stkWords gives a word-list key — say it');
  assert.ok(!/\{words\.title\}/.test(s), 'a raw stkWords key is shown');
});

await ok("the desktop carries only its own words (the web POS's sale words sit apart — the 460 kB start-up chunk)", () => {
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []);
  const users = walk('apps/desktop/src').filter((f) => /words\/saleWeb/.test(read(f)));
  assert.deepEqual(users, [], 'a desktop file imports the web POS\'s own words');
  assert.match(read(`${W}CashierScreen.tsx`), /const ww = useWords\(WEB_SALE_WORDS\);/);
});

await ok('money stays left-to-right inside Arabic text', () => {
  for (const f of [`${D}components/OrderDetailPanel.tsx`, `${W}MpesaStkPanel.tsx`, `${W}POSOrderHistoryTab.tsx`]) {
    assert.match(read(f), /dir="ltr"/, `${f}: amounts lack dir="ltr"`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
