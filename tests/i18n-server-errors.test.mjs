// Multilingual — phase 5, part B: the cloud's refusals said in the client's language (docs/multilingual/PHASE5-AGENT-BRIEF.md).
//
// Owner, 2026-12-24: only what a client (owner, manager, cashier) reads; technical errors stay English. The cloud keeps
// answering in English with a code ({ error, code }); the screens say it. The words: packages/core/src/words/server/errors/
// (one list per area, keyed by the refusal's code, or CODE.<variant>; the desktop POS's own offline refusals and the
// screens' error display found by their words), Arabic and Kiswahili in messages/server/errors.{ar,sw}.ts. How a screen
// says one: words/server/errors/say.ts; the one error display per app: @zaptill/ui/serverErrors sayError, wired into the
// dashboard's lib/api.ts + lib/posError.ts (the web POS / Shop POS's POSAuthContext throws posError, the POS PIN pad
// says data.error with it) and the desktop renderer's lib/posApi.ts (every IPC call — the cloud's words passed on by the
// main process, the branch server's, the POS's own offline ones).
//
// This suite pins:
//   1. every refusal list is registered (errors/index.ts, words/server/index.ts) under server.errors.<file>, once,
//   2. Arabic and Kiswahili carry every word (Arabic plurals six forms, Kiswahili one/other, no placeholder English does
//      not fill),
//   3. every code a list names is a code the cloud sends, and every sentence is the cloud's (or the desktop's / the
//      screens') own English — so a reworded refusal is caught here instead of silently showing English,
//   4. the matcher, RUN: the code picks the sentence, the values carry across, the desktop's code-less words are found,
//      a {count} must be a number, a technical error stays English, and every sentence in the lists is found as itself,
//   5. the wiring on each app (the dashboard, the web POS / Shop POS, the desktop) and that the word lists stay out of the
//      start-up chunk (a dynamic import).
//
//   node tests/i18n-server-errors.test.mjs        (after: node apps/server/node_modules/typescript/bin/tsc -p packages/core)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-24):
//   - a key dropped from errors.sw.ts                                 → tsc refuses; "every word in every language" fails
//   - the English of 'ALREADY_REFUNDED' reworded in sale.ts           → "every sentence is the cloud's own English" fails
//   - the `code: 'INVALID_PIN'` taken off routes/auth.ts              → "every code is one the cloud sends" fails
//   - say.ts without the longest-match rule (first match wins)        → "the longest match wins" / "every sentence is found" fail
//   - say.ts without the number check on {count}                      → "a {count} must be a number" fails
//   - speakErrorsWith(sayError) dropped from lib/api.ts or main.tsx   → "the dashboard says…" / "the desktop says…" fail
//   - serverErrors.ts importing say.ts statically                     → "the word lists stay out of the start-up chunk" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadCore } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const DIR = 'packages/core/src/words/server/errors';
const E = await loadCore('words/server/errors/index.ts');
const S = await loadCore('words/server/errors/say.ts');
const SERVER = await loadCore('words/server/index.ts');
const I = require('@zaptill/core/i18n');
const { CATALOGUES } = require('@zaptill/core/messages/all');
const ALL_SETS = [...E.SERVER_CODE_SETS, ...E.SERVER_TEXT_SETS];

/** Every .ts under a folder (no node_modules / dist). */
function sources(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) { if (!['node_modules', 'dist', 'test', '__tests__'].includes(e.name)) walk(p); }
      else if (/\.tsx?$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}
/** A folder's code as one text, with the escapes a string literal uses undone (\' → '). */
const corpus = (dirs) => dirs.flatMap(sources).map(read).join('\n').replace(/\\'/g, "'").replace(/\\"/g, '"');
// The cloud's code, and the core rules it words its refusals with (stockGate's sold-out words, posFeatures' cash reason).
const SERVER_SRC = corpus(['apps/server/src']) + (read('packages/core/src/stockGate.ts') + read('packages/core/src/posFeatures.ts')).replace(/\\'/g, "'");
const DESKTOP_SRC = corpus(['apps/desktop/src/main']);
const DISPLAY_SRC = (read('apps/dashboard/src/lib/posError.ts') + read('apps/dashboard/src/lib/api.ts') + read('apps/dashboard/src/context/POSAuthContext.tsx')
  + read('apps/desktop/src/renderer/lib/posApi.ts')).replace(/\\'/g, "'");
const forms = (entry) => (typeof entry === 'string' ? [entry] : Object.values(entry));
const fragments = (form) => form.split(/\{\w+\}/).map((f) => f.trim()).filter((f) => f.length >= 4);

// Sentences the cloud builds from parts ("order" + " was" / "s were"): the parts each must be found.
const COMPOSED = {
  'server.errors.shift.UNPAID_KITCHEN_ORDERS': [' sent to the kitchen and not paid (', 'Charge them, or have a manager void them, before ending the shift.'],
  'server.errors.sale.SOLD_OUT': [' is sold out.', ' Remove it from the order to continue.'],
  'server.errors.sale.SOLD_OUT.few': ['Only ${own} of ${name} left.', ' Remove it from the order to continue.'],
  'server.errors.sale.SOLD_OUT.part': [' is sold out (an item in it is out of stock).', ' Remove it from the order to continue.'],
  'server.errors.sale.SOLD_OUT.partFew': [': not enough stock left of an item in it.', ' Remove it from the order to continue.'],
  'server.errors.sale.VOID_WINDOW_EXPIRED.minutes': ['Orders can only be voided within ', ' of the sale — refund it instead', ' minute'],
  'server.errors.sale.VOID_WINDOW_EXPIRED.hours': ['Orders can only be voided within ', ' of the sale — refund it instead', ' hour'],
  'server.errors.payment.PAYMENT_MISMATCH': ['Payment legs sum to ', ' but the amount due is ', '(total ', ' + tip '],
  'server.errors.access.CLOUD_ACCESS_PAUSED': ['Your ZapTill cloud access is paused. Call ', ' to renew.'],
  'server.errors.access.BRANCH_PAUSED': ["This branch's cloud access is paused. Call 0717 675 635 to renew."],
  'server.errors.access.CLOUD_SUBSCRIPTION_ENDED': ["This business's ", 'ZapTill cloud subscription has ended', '. The POS keeps selling and keeps its sales; they are sent when it is renewed. Call or WhatsApp ZapTill on '],
  'server.errors.access.CLOUD_SUBSCRIPTION_ENDED.trial': ["This business's ", 'ZapTill cloud trial has ended', '. The POS keeps selling and keeps its sales; they are sent when it is renewed. Call or WhatsApp ZapTill on '],
  'server.errors.stock.MORE_THAN_HELD': [': only ${held} at this branch.'],
  'server.errors.stock.MORE_THAN_HELD.hidden': [': not enough stock at this branch.'],
  'server.errors.stock.NOT_COUNTING': ["'This count has been handed in for review.'"],
  'server.errors.stock.NOT_COUNTING.closed': ["'This count is closed.'"],
  'server.errors.pos.pinLockedMinutes': ['Too many wrong PINs on this POS. Try again in ${when}.', ' minutes'],
  'server.errors.pos.pinLockedSeconds': ['Too many wrong PINs on this POS. Try again in ${when}.', ' seconds'],
  'server.errors.pos.offlineSession': ['You signed in while offline. Menu, staff and settings changes are saved on the cloud — once the POS is online they ', 'unlock by themselves (or lock the POS and sign in again). Selling is not affected.'],
  'server.errors.pos.voidPinNotRecognised': ['That PIN was not recognised. Enter the PIN of someone who may ${kind} sales (or the owner) on duty.'],
  'server.errors.pos.refundPinNotRecognised': ['That PIN was not recognised. Enter the PIN of someone who may ${kind} sales (or the owner) on duty.'],
  'server.errors.pos.voidSelf': ['Offline, someone else must approve this ${kind} — enter the PIN of another manager (or the owner) on duty.'],
  'server.errors.pos.refundSelf': ['Offline, someone else must approve this ${kind} — enter the PIN of another manager (or the owner) on duty.'],
  'server.errors.pos.noVoidRight': ["'Your role does not void sales.'"],
  'server.errors.pos.noRefundRight': ["'Your role does not refund sales.'"],
};

// ── 1. Registration ────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe word lists\n');
await ok('every refusal list is registered in errors/index.ts under server.errors.<file>, once, and in words/server/index.ts', async () => {
  const index = read(`${DIR}/index.ts`);
  for (const f of fs.readdirSync(path.join(ROOT, DIR)).filter((x) => x.endsWith('.ts') && !['index.ts', 'say.ts'].includes(x))) {
    const m = read(`${DIR}/${f}`).match(/export const (\w+) = defineWords\(\s*'([\w.]+)'/);
    assert.ok(m, `${f}: no defineWords list`);
    assert.equal(m[2], `server.errors.${f.replace(/\.ts$/, '')}`, `${f}: the namespace is server.errors.<file>`);
    assert.ok(new RegExp(`_SETS = \\[[^\\]]*\\b${m[1]}\\b`).test(index), `${m[1]} (${f}) is not in errors/index.ts`);
    assert.ok(ALL_SETS.some((s) => s.ns === m[2]), `${m[2]} missing from the built sets`);
  }
  const ns = ALL_SETS.map((s) => s.ns);
  assert.equal(new Set(ns).size, ns.length, 'two refusal lists share a namespace');
  for (const s of ALL_SETS) assert.ok(SERVER.SERVER_WORD_SETS.some((x) => x.ns === s.ns), `${s.ns} is not in words/server/index.ts SERVER_WORD_SETS`);
  assert.match(read('packages/core/src/messages/index.ts'), /Record<MessageKey \| ScreenKey \| OfficeKey \| ServerKey, MessageEntry>/, 'the Catalogue type refuses a missing server word');
  for (const l of ['ar', 'sw']) assert.match(read(`packages/core/src/messages/${l}.ts`), new RegExp(`\\.\\.\\.${l.toUpperCase()}_SERVER,`), `${l}.ts spreads the server words`);
});

await ok('a code list\'s keys are codes (CODE or CODE.<variant>); a words-only list\'s keys are not', () => {
  for (const s of E.SERVER_CODE_SETS) for (const k of Object.keys(s.en)) assert.match(k, /^[A-Za-z0-9_]+(\.[a-zA-Z0-9]+)?$/, `${s.ns}.${k}`);
  for (const s of E.SERVER_TEXT_SETS) for (const k of Object.keys(s.en)) assert.match(k, /^[a-z][a-zA-Z]+$/, `${s.ns}.${k}`);
});

// ── 2. The other languages ─────────────────────────────────────────────────────────────────────────────────────────
await ok('every word in every language: Arabic plurals six forms, Kiswahili one/other, only English\'s placeholders', () => {
  let words = 0;
  for (const set of ALL_SETS) for (const [k, en] of Object.entries(set.en)) {
    const full = `${set.ns}.${k}`; words++;
    for (const lang of ['ar', 'sw']) {
      const t = CATALOGUES[lang][full];
      assert.ok(t !== undefined, `${lang} ${full}: missing`);
      for (const f of forms(t)) assert.ok(String(f).trim(), `${lang} ${full}: empty`);
      if (typeof en !== 'string') {
        assert.ok(typeof t !== 'string', `${lang} ${full}: English is plural, the translation is not`);
        const want = lang === 'ar' ? ['zero', 'one', 'two', 'few', 'many', 'other'] : ['one', 'other'];
        for (const w of want) assert.ok(t[w], `${lang} ${full}: plural form "${w}" missing`);
      }
      const extra = I.placeholdersOf(t).filter((p) => !I.placeholdersOf(en).includes(p));
      assert.deepEqual(extra, [], `${lang} ${full}: placeholder(s) English does not fill: ${extra}`);
      for (const f of forms(t)) assert.doesNotMatch(String(f), /\btill\b/i, `${lang} ${full}: "till" on screen`);
    }
  }
  assert.ok(words >= 100, `only ${words} refusals`);
});

// ── 3. The cloud's own codes and words ────────────────────────────────────────────────────────────────────────────
console.log('\nThe cloud\'s own codes and words\n');
await ok('every code a list names is one the cloud sends', () => {
  const missing = [];
  for (const s of E.SERVER_CODE_SETS) for (const k of Object.keys(s.en)) {
    const code = k.split('.')[0];
    if (!new RegExp(`code:\\s*'${code}'`).test(SERVER_SRC)) missing.push(`${s.ns}.${k}`);
  }
  assert.deepEqual(missing, []);
});

await ok('every sentence is the cloud\'s (or the desktop\'s, or the error display\'s) own English, word for word', () => {
  const missing = [];
  for (const [sets, src, where] of [[E.SERVER_CODE_SETS, SERVER_SRC, 'apps/server/src'], [[E.SERVER_TEXT_SETS[0]], DESKTOP_SRC, 'apps/desktop/src/main'], [[E.SERVER_TEXT_SETS[1]], DISPLAY_SRC, 'the error display']]) {
    for (const s of sets) for (const [k, en] of Object.entries(s.en)) {
      const full = `${s.ns}.${k}`;
      const parts = COMPOSED[full] ?? forms(en).flatMap(fragments);
      for (const p of parts) if (!src.includes(p)) missing.push(`${full}: "${p}" not in ${where}`);
    }
  }
  assert.deepEqual(missing, []);
});

// ── 4. The matcher, run ───────────────────────────────────────────────────────────────────────────────────────────
console.log('\nSaying a refusal\n');
const ar = I.createTranslator('ar', CATALOGUES), sw = I.createTranslator('sw', CATALOGUES), en = I.createTranslator('en', CATALOGUES);
const say = (t, text, code) => S.sayServerError(text, code, (k, v, e) => t.t(k, v, e));

await ok('the code picks the sentence and the screen says it (Arabic, Kiswahili; English as it came)', () => {
  assert.equal(say(ar, 'That order has already been refunded', 'ALREADY_REFUNDED'), 'تم استرداد هذا الطلب مسبقًا');
  assert.equal(say(sw, 'That order has already been refunded', 'ALREADY_REFUNDED'), 'Pesa ya oda hiyo tayari imerejeshwa');
  assert.equal(say(en, 'That order has already been refunded', 'ALREADY_REFUNDED'), 'That order has already been refunded');
  // OWNER_ONLY has many sentences: the words pick which.
  assert.equal(say(ar, 'Only the owner can add a partner.', 'OWNER_ONLY'), 'لا يضيف شريكًا إلا المالك.');
});

await ok('the values the cloud filled in carry across', () => {
  assert.equal(say(ar, 'Coke 500ml is sold out. Remove it from the order to continue.', 'SOLD_OUT'), 'نفد Coke 500ml. احذفه من الطلب للمتابعة.');
  assert.equal(say(sw, 'Credit limit exceeded. Available: 120.00, required: 450.00', 'CREDIT_LIMIT_EXCEEDED'), 'Kikomo cha mkopo kimepitwa. Kilichopo: 120.00, kinachohitajika: 450.00');
  assert.equal(say(ar, '3 orders were sent to the kitchen and not paid (#12, #13, #14). Charge them, or have a manager void them, before ending the shift.', 'UNPAID_KITCHEN_ORDERS'),
    'أُرسلت 3 طلبات إلى المطبخ ولم تُدفع (#12, #13, #14). حصّلها، أو اطلب من مدير إلغاءها، قبل إنهاء الوردية.');
});

await ok('no code (the desktop passes on only words): found by the words, the longest match wins', () => {
  assert.equal(S.matchServerError('Order is already voided')?.key, 'server.errors.sale.ALREADY_VOIDED', 'not "Order is already {status}"');
  assert.equal(S.matchServerError('Order is already completed', 'ORDER_NOT_OPEN')?.key, 'server.errors.sale.ORDER_NOT_OPEN.pay');
  assert.equal(say(ar, 'No open shift'), 'لا توجد وردية مفتوحة');                                      // the desktop's own, offline
  assert.equal(say(sw, 'Too many wrong PINs on this POS. Try again in 15 minutes.'), 'PIN nyingi zisizo sahihi kwenye POS hii. Jaribu tena baada ya dakika 15.');
});

await ok('a {count} must be a number ("1 hour 30 minutes" is said without the length, never with English inside)', () => {
  assert.equal(S.matchServerError('Orders can only be voided within 30 minutes of the sale — refund it instead', 'VOID_WINDOW_EXPIRED')?.key, 'server.errors.sale.VOID_WINDOW_EXPIRED.minutes');
  assert.equal(S.matchServerError('Orders can only be voided within 1 hour 30 minutes of the sale — refund it instead', 'VOID_WINDOW_EXPIRED')?.key, 'server.errors.sale.VOID_WINDOW_EXPIRED');
  assert.doesNotMatch(say(ar, 'Orders can only be voided within 1 hour 30 minutes of the sale — refund it instead', 'VOID_WINDOW_EXPIRED'), /hour|minute/);
});

await ok('a technical error stays English (a 500, a bad request, a database failure, an unknown code)', () => {
  for (const [text, code] of [['Request failed: 500'], ['Failed to load staff'], ['branch_id is required'], ['Could not sign you in right now — please try again'], ['duplicate key value violates unique constraint', 'DB_UNAVAILABLE'], ['', 'ALREADY_REFUNDED']]) {
    assert.equal(say(ar, text, code), text);
  }
});

await ok('every sentence in the lists is found as itself (none shadowed by another)', () => {
  const sample = (form) => form.replace(/\{(\w+)\}/g, (_, n) => (n === 'count' ? '7' : `«${n}»`));
  const lost = [];
  for (const set of ALL_SETS) for (const [k, en] of Object.entries(set.en)) {
    const full = `${set.ns}.${k}`;
    const code = E.SERVER_CODE_SETS.includes(set) ? k.split('.')[0] : null;
    for (const f of forms(en)) {
      const hit = S.matchServerError(sample(f), code);
      const same = hit && (hit.key === full || JSON.stringify(hit.english) === JSON.stringify(en));
      if (!same) lost.push(`${full} → ${hit?.key ?? 'nothing'}`);
    }
  }
  assert.deepEqual(lost, []);
});

// ── 5. The wiring ─────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe error display on each app\n');
const ui = read('packages/ui/src/serverErrors.ts');
await ok('one error display: the translated screen showing decides the language (i18n.tsx pageSpeech); English pages stay English', () => {
  const i18n = read('packages/ui/src/i18n.tsx');
  assert.match(i18n, /export function pageSpeech\(\)[\s\S]*?const top = pageClaims\[pageClaims\.length - 1\];\s*return top \? \{ lang: top\.lang, lookup: top\.words\.current \} : null;/);
  assert.match(i18n, /const claim = \{ id: nextClaim\+\+, lang, dir, words \};/, 'a claim carries its screen\'s words');
  assert.match(ui, /const page = pageSpeech\(\);\s*if \(!page \|\| page\.lang === BASE_LANGUAGE \|\| !english\) return english;/);
  assert.match(read('packages/ui/package.json'), /"\.\/serverErrors": "\.\/src\/serverErrors\.ts"/);
});

await ok('the word lists stay out of the start-up chunk (a dynamic import; English until they load)', () => {
  assert.doesNotMatch(ui, /^import [^\n]*words\/server\/errors\/say/m, 'a static import puts every refusal in the POS\'s start-up chunk');
  assert.match(ui, /import\('@zaptill\/core\/words\/server\/errors\/say'\)/);
  assert.match(ui, /if \(!speak\) \{ void loadErrorWords\(\); return english; \}/);
});

await ok('the dashboard says every refusal through it (lib/api.ts, lib/posError.ts) and keeps the English on `english`', () => {
  const api = read('apps/dashboard/src/lib/api.ts'), pe = read('apps/dashboard/src/lib/posError.ts');
  assert.match(api, /speakErrorsWith\(sayError\);\s*void loadErrorWords\(\);/);
  assert.match(api, /new Error\(fieldErrors \|\| sayRefusal\(json\.error \|\| `Request failed: \$\{res\.status\}`, json\.code\)\)/);
  assert.match(api, /err\.english = fieldErrors \|\| json\.error;/);
  assert.match(api, /new Error\(sayRefusal\(errBody\.error \?\? `Request failed: 401`, errBody\.code\)\)/);
  assert.match(pe, /const err = new Error\(sayRefusal\(message, code\)\) as PosError;\s*err\.english = message;/);
});

await ok('the web POS / Shop POS: the POS client throws posError, the PIN pad says the cloud\'s words', () => {
  const pos = read('apps/dashboard/src/context/POSAuthContext.tsx');
  assert.match(pos, /if \(!res\.ok\) throw posError\(json, res\.status\);/);
  assert.match(pos, /throw new Error\(sayRefusal\('Session expired — please log in again'\)\);/);
  const login = read('apps/dashboard/src/pages/pos/POSLoginScreen.tsx');
  assert.match(login, /triggerError\(data\.error \? sayError\(data\.error, data\.code\) : w\('loginFailed'\)\);/);
  assert.doesNotMatch(login, /(setError|triggerError)\(data\.error \?\?/, 'a refusal shown as it came');
});

await ok('the desktop says every IPC refusal through it (posApi spokenError; main.tsx hands in the speaker)', () => {
  const api = read('apps/desktop/src/renderer/lib/posApi.ts');
  assert.match(api, /result\.catch\(\(err: unknown\) => \{ throw spokenError\(err\); \}\)/);
  assert.doesNotMatch(api, /throw new Error\(humaniseError\(err\)\)/);
  assert.match(api, /const english = humaniseError\(raw\);[\s\S]*?said = speakError\(english\);[\s\S]*?err\.english = english;/);
  assert.doesNotMatch(api.split('\n').filter((l) => /^import /.test(l)).join('\n'), /^import (?!type )/m, 'posApi.ts imports values (the offline-session test runs it in plain node)');
  assert.match(read('apps/desktop/src/renderer/main.tsx'), /speakErrorsWith\(sayError\);\s*void loadErrorWords\(\);/);
});

await ok('code that reads a refusal\'s words reads the English, not the screen\'s', () => {
  assert.match(read('apps/desktop/src/renderer/components/VoidModal.tsx'), /const english = e\?\.english \?\? msg;[\s\S]*?isWindowClosed\(english\)[\s\S]*?reverseErrorMessage\(msg, [\s\S]*?, english\);/);
  assert.match(read('apps/desktop/src/renderer/lib/voidRefund.ts'), /\.test\(String\(english \?\? msg\)\)/);
  assert.match(read('apps/desktop/src/renderer/components/LockCurtain.tsx'), /\/not recognised\|invalid pin\/i\.test\(String\(e\?\.english \?\? msg\)\)/);
  assert.match(read('apps/desktop/src/renderer/pages/ShiftPanel.tsx'), /String\(e\?\.english \?\? msg\)\.includes\(DRAWER_COUNT_WARNING\)/);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
