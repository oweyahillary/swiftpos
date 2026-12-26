// Multilingual — phase 5, part C: the text the server writes onto a client's screens, said in the client's language
// (docs/multilingual/PHASE5-AGENT-BRIEF.md).
//
// The cloud (and the desktop POS's main process) keeps writing its English — what an older screen, the Excel sheets and
// the tests read — and sends, beside it, the same sentence as a phrase (a key of a list under
// packages/core/src/words/server/screen/ and its values). The English is MADE from the phrase (say.ts inEnglish), so the
// two never say different things. The screens say the phrase in their language (@zaptill/ui/serverWords useServerSay /
// sayText); no phrase, or a key the build does not know: the words are looked for in the lists (a fixed note, a kind's
// name, a desktop refusal); nothing found: the English as it came. Arabic and Kiswahili: messages/server/screen.{ar,sw}.ts.
//
// Covered: the Analytics page (cards, summary, the "found" line, tiles, notes, branches, stock moves, "what sells
// together"), the Watch list's and Loss-alert settings' kinds of alert, Close Branch on the desktop (every line, warning
// and note main/branchClose.ts writes), and the desktop's { ok:false, error } refusals (sayText).
//
// This suite pins:
//   1. every screen list is registered (screen/index.ts, words/server/index.ts) under server.screen.<file>, once,
//   2. Arabic and Kiswahili carry every word (Arabic plurals six forms, Kiswahili one/other, no placeholder English does
//      not fill, a plural always counts {count}), and no "till" in any language,
//   3. the phrases, RUN: values, nested phrases, lists ("a, b and c" in the language), a count written "1,234" that still
//      picks the plural, `low`, and an unknown key → null (the screen shows the English),
//   4. the text matcher: every fixed sentence is found as itself; a technical error stays English,
//   5. the cloud and the main process make their English FROM the phrases and send them (run on the built server),
//   6. the wiring on the dashboard and the desktop, and that the word lists stay out of the start-up chunk.
//
//   node tests/i18n-server-screen.test.mjs   (after: node apps/server/node_modules/typescript/bin/tsc -p packages/core;
//                                              cd apps/server && npm run build)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-24):
//   - a key dropped from screen.sw.ts                                  → tsc refuses; "every word in every language" fails
//   - a Kiswahili word written "till"                                  → "every word in every language" fails
//   - say.ts without the Count box (count passed as a bare number)    → "a count is written 1,234" fails
//   - say.ts's list joined with ', ' instead of the language's words  → "a list is said in the language" fails
//   - say.ts throwing on an unknown key instead of null                → "an unknown key gives null" fails
//   - a desktop refusal reworded in main/ipc/dayClose.ts               → "every desktop refusal is main's own English" fails
//   - valueFound's line written as a template string again             → "the cloud's English is made from its phrase" fails
//   - `const line = …ov.close?.say` taken out of BranchCloseTab        → "Close Branch says main's lines" fails
//   - a `r.error ?? …` put back in a desktop manager screen            → "the desktop's refusals are said" fails
//   - serverWords.ts importing say.ts statically                       → "the word lists stay out of the start-up chunk" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadCore } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const DIST = process.env.SERVER_DIST || path.join(ROOT, 'apps/server/dist');
if (!fs.existsSync(path.join(DIST, 'lib/analyticsRules.js'))) { console.log('\nBuild the server first:\n  cd apps/server && npm run build\n'); process.exit(1); }

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const DIR = 'packages/core/src/words/server/screen';
const X = await loadCore('words/server/screen/index.ts');
const S = await loadCore('words/server/screen/say.ts');
const P = await loadCore('words/server/screen/phrase.ts');
const LOSS = await loadCore('words/server/screen/loss.ts');
const TERMS = await loadCore('analyticsTerms.ts');
const SERVER = await loadCore('words/server/index.ts');
const I = require('@zaptill/core/i18n');
const { CATALOGUES } = require('@zaptill/core/messages/all');
const R = require(path.join(DIST, 'lib/analyticsRules.js'));
const SETS = X.SCREEN_SETS;

const forms = (entry) => (typeof entry === 'string' ? [entry] : Object.values(entry));
const ar = I.createTranslator('ar', CATALOGUES), sw = I.createTranslator('sw', CATALOGUES), en = I.createTranslator('en', CATALOGUES);
const look = (t) => (k, v, e) => t.t(k, v, e);

// ── 1. Registration ────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe word lists\n');
await ok('every screen list is registered in screen/index.ts under server.screen.<file>, once, and in words/server/index.ts', () => {
  const index = read(`${DIR}/index.ts`);
  const lists = fs.readdirSync(path.join(ROOT, DIR)).filter((x) => x.endsWith('.ts') && !['index.ts', 'say.ts', 'phrase.ts'].includes(x));
  assert.ok(lists.length >= 6, `only ${lists.length} lists`);
  for (const f of lists) {
    const m = read(`${DIR}/${f}`).match(/export const (\w+) = defineWords\(\s*'([\w.]+)'/);
    assert.ok(m, `${f}: no defineWords list`);
    assert.equal(m[2], `server.screen.${f.replace(/\.ts$/, '')}`, `${f}: the namespace is server.screen.<file>`);
    assert.ok(new RegExp(`SCREEN_SETS = \\[[^\\]]*\\b${m[1]}\\b`).test(index), `${m[1]} (${f}) is not in screen/index.ts`);
    assert.ok(SETS.some((s) => s.ns === m[2]), `${m[2]} missing from the built sets`);
  }
  const ns = SETS.map((s) => s.ns);
  assert.equal(new Set(ns).size, ns.length, 'two screen lists share a namespace');
  for (const s of SETS) assert.ok(SERVER.SERVER_WORD_SETS.some((x) => x.ns === s.ns), `${s.ns} is not in words/server/index.ts`);
  for (const l of ['ar', 'sw']) assert.match(read(`packages/core/src/messages/server/${l}.ts`), new RegExp(`\\.\\.\\.${l.toUpperCase()}_SERVER_SCREEN,`), `server/${l}.ts spreads the screen words`);
  assert.match(read('packages/core/src/messages/server/screen.ar.ts'), /AR_SERVER_SCREEN: Readonly<Record<ScreenKey, MessageEntry>>/, 'the catalogue is typed by ScreenKey');
});

// ── 2. The other languages ─────────────────────────────────────────────────────────────────────────────────────────
await ok('every word in every language: Arabic plurals six forms, Kiswahili one/other, English\'s placeholders only, no "till"', () => {
  let words = 0;
  for (const set of SETS) for (const [k, e] of Object.entries(set.en)) {
    const full = `${set.ns}.${k}`; words++;
    for (const f of forms(e)) assert.doesNotMatch(String(f), /\btill\b/i, `en ${full}: "till" on screen`);
    if (typeof e !== 'string') assert.ok(I.placeholdersOf(e).includes('count'), `en ${full}: a plural that counts nothing ({count})`);
    for (const lang of ['ar', 'sw']) {
      const t = CATALOGUES[lang][full];
      assert.ok(t !== undefined, `${lang} ${full}: missing`);
      for (const f of forms(t)) assert.ok(String(f).trim() || k === 'listSep', `${lang} ${full}: empty`);
      if (typeof e !== 'string') {
        assert.ok(typeof t !== 'string', `${lang} ${full}: English is plural, the translation is not`);
        const want = lang === 'ar' ? ['zero', 'one', 'two', 'few', 'many', 'other'] : ['one', 'other'];
        for (const w of want) assert.ok(t[w], `${lang} ${full}: plural form "${w}" missing`);
      }
      const extra = I.placeholdersOf(t).filter((p) => !I.placeholdersOf(e).includes(p));
      assert.deepEqual(extra, [], `${lang} ${full}: placeholder(s) English does not fill: ${extra}`);
      for (const f of forms(t)) assert.doesNotMatch(String(f), /\btill\b/i, `${lang} ${full}: "till" on screen`);
    }
  }
  assert.ok(words >= 300, `only ${words} screen words`);
});

// ── 3. Phrases, run ────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nSaying a phrase\n');
const c = (k, v) => P.phraseOf('server.screen.common', k, v);
await ok('values, a nested phrase, `low`; the English made from the phrase', () => {
  assert.equal(S.inEnglish(c('slot', { day: c('day_4'), from: '18:00', to: '21:00' })), 'Friday 18:00–21:00');
  assert.equal(S.sayPhrase(c('day_4'), look(en)), 'Friday');
  assert.notEqual(S.sayPhrase(c('day_4'), look(ar)), 'Friday');
  assert.equal(S.sayPhrase(c('day_4'), look(ar)), CATALOGUES.ar['server.screen.common.day_4']);
  assert.equal(S.inEnglish(P.lowered(c('day_4'))), 'friday');
});

await ok('a list is said in the language ("a, b and c"; Arabic and Kiswahili with their own words)', () => {
  const list = c('slot', { day: ['x', 'y', 'z'], from: '1', to: '2' });
  assert.equal(S.inEnglish(list), 'x, y and z 1–2');
  const arList = S.sayPhrase(list, look(ar)), swList = S.sayPhrase(list, look(sw));
  assert.ok(!arList.includes(' and '), `Arabic list: ${arList}`);
  assert.ok(!swList.includes(' and '), `Kiswahili list: ${swList}`);
  assert.equal(S.inEnglish(c('slot', { day: ['only'], from: '1', to: '2' })), 'only 1–2');
});

await ok('a count is written 1,234 and still picks the plural form', () => {
  assert.equal(S.inEnglish(c('nOrders', { count: 1 })), '1 order');
  assert.equal(S.inEnglish(c('nOrders', { count: 1234 })), '1,234 orders');
  assert.equal(S.inEnglish(c('nDays', { count: 2.46 })), '2.5 days');
  const two = S.sayPhrase(c('nDays', { count: 2 }), look(ar));
  assert.equal(two, CATALOGUES.ar['server.screen.common.nDays'].two.replace('{count}', '2'), 'Arabic picks its dual');
  assert.match(S.sayPhrase(c('nOrders', { count: 1234 }), look(sw)), /1,234/);
});

await ok('an unknown key gives null (a newer cloud: the screen shows the English); a non-phrase gives null', () => {
  assert.equal(S.sayPhrase({ k: 'server.screen.recs.fromTheFuture' }, look(ar)), null);
  assert.equal(S.sayPhrase(c('slot', { day: { k: 'server.screen.common.nope' }, from: '1', to: '2' }), look(ar)), null);
  assert.equal(S.sayPhrase(null, look(ar)), null);
  assert.throws(() => S.inEnglish({ k: 'server.screen.recs.fromTheFuture' }), /no screen word/);
});

// ── 4. Words found by their words ──────────────────────────────────────────────────────────────────────────────────
console.log('\nWords that came as words only\n');
await ok('every fixed sentence of the lists is found as itself and said', () => {
  const lost = [];
  let n = 0;
  for (const set of SETS) for (const [k, e] of Object.entries(set.en)) {
    if (S.PHRASE_ONLY.has(set.ns)) continue;   // a Watch-list message's pieces are said by their phrases only (lossMsg)
    if (typeof e !== 'string' || /\{\w+\}/.test(e) || e.trim().length < 4) continue;
    n++;
    const full = `${set.ns}.${k}`;
    const said = S.sayScreenText(e, look(ar));
    if (said !== CATALOGUES.ar[full]) {
      // the same English under two keys (a label for two kinds) says either — fine when the words agree
      const twin = SETS.some((s2) => Object.entries(s2.en).some(([k2, e2]) => e2 === e && CATALOGUES.ar[`${s2.ns}.${k2}`] === said));
      if (!twin) lost.push(`${full} → ${said}`);
    }
  }
  assert.deepEqual(lost, []);
  assert.ok(n >= 60, `only ${n} fixed sentences`);
});

await ok('a loss alert\'s kind and hint, the desktop\'s refusals and the analytics notes are found by their words', () => {
  const keys = LOSS.lossKindKeys('paid_voids', 'restaurant');
  assert.deepEqual(keys, { label: 'paid_voids.food', hint: 'paid_voids.hint.food' });
  for (const k of [keys.label, keys.hint]) assert.equal(S.sayScreenText(LOSS.lossEnglish(k), look(sw)), sw.t(`server.screen.loss.${k}`));
  assert.equal(LOSS.lossEnglish(LOSS.lossKindKeys('paid_voids', 'parking').hint), 'An attendant voids tickets that were already paid.');
  assert.equal(S.sayScreenText('Check the day\'s totals by payment method and tick that they are right before closing the branch.', look(ar)),
    CATALOGUES.ar['server.screen.desktop.totalsNotConfirmed']);
  assert.equal(S.sayScreenText(R.MOVE_BASIS ?? S.inEnglish({ k: 'server.screen.analytics.moveBasis' }), look(sw)), CATALOGUES.sw['server.screen.analytics.moveBasis']);
});

await ok('a technical error stays English (nothing found: the screen shows it as it came)', () => {
  for (const t of ['Request failed: 500', 'SQLITE_BUSY: database is locked', 'connect ECONNREFUSED 127.0.0.1:4100', 'Printer not found', '3 more', 'POS 7']) {
    assert.equal(S.sayScreenText(t, look(ar)), null, t);
  }
});

await ok('every desktop refusal is main\'s own English, word for word', () => {
  const src = ['apps/desktop/src/main']
    .flatMap(function walk(d) { return fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.ts$/.test(e.name) ? [`${d}/${e.name}`] : [])); })
    .map(read).join('\n').replace(/\\'/g, "'");
  const desk = SETS.find((s) => s.ns === 'server.screen.desktop').en;
  const text = read(`${DIR}/desktop.ts`);
  const refusals = text.slice(text.indexOf('the main process\'s refusals'));
  const missing = [];
  for (const [k, e] of Object.entries(desk)) {
    if (!new RegExp(`^\\s+${k}:`, 'm').test(refusals)) continue;
    if (!src.includes(e)) missing.push(`${k}: "${e}"`);
  }
  assert.deepEqual(missing, []);
});

// ── 5. The cloud and main send phrases, and their English is made from them ───────────────────────────────────────
console.log('\nThe cloud\'s and main\'s English, made from the phrases\n');
await ok('the cloud\'s English is made from its phrase (valueFound run; daysLeft; together; the advice)', () => {
  const rec = (kind, extra = {}) => ({ kind, impact: 100, impactPer: 'month', impactKind: 'gain', warning: false, ...extra });
  const many = Array.from({ length: 1234 }, () => rec('promote'));
  const f = R.valueFound(many);
  assert.equal(f.line, S.inEnglish(f.lineSay));
  assert.match(f.line, /^This period: 1,234 things to act on/);
  assert.equal(S.sayPhrase(f.lineSay, look(ar)).includes('1,234'), true);
  assert.equal(R.daysLeftText(1), S.inEnglish(R.daysLeftPhrase(1)));
  assert.equal(R.daysLeftText(1), 'about 1 day');
  const tp = R.togetherPhrase({ aName: 'Chips', bName: 'Soda', together: 40, aOrders: 60, share: 0.66 });
  assert.match(S.inEnglish(tp), /Chips/);
  const adv = TERMS.togetherAdvicePhrases('restaurant', 'Chips', 'Soda');
  assert.equal(TERMS.togetherAdvice('restaurant', 'Chips', 'Soda').title, S.inEnglish(adv.title));
});

await ok('the rules send the phrases beside the English (analyticsRules, lossAlertRules, branchClose)', () => {
  const rules = read('apps/server/src/lib/analyticsRules.ts');
  assert.match(rules, /function said\(title: Phrase, why: Phrase, assumption: Phrase\)/);
  assert.match(rules, /line: lineSay \? inEnglish\(lineSay\) : null, lineSay,/);
  assert.doesNotMatch(rules, /`This period: /, 'a line written as a template again');
  const loss = read('apps/server/src/lib/lossAlertRules.ts');
  assert.match(loss, /lossKindKeys/); assert.match(loss, /lossNeedsKeys/);
  const bc = read('apps/desktop/src/main/branchClose.ts');
  assert.match(bc, /const say = \(p: Phrase\): string => \{ const en = inEnglish\(p\); out\.say\[en\] = p; return en; \};/);
  assert.match(read('apps/desktop/src/renderer/lib/posApi.ts'), /say\?: Record<string, Phrase>;/);
});

// ── 6. The wiring ─────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe screens\n');
await ok('the dashboard\'s Analytics, Watch list and Loss-alert settings say the cloud\'s words (useServerSay)', () => {
  for (const [f, pins] of [
    ['apps/dashboard/src/pages/analytics/AnalyticsPage.tsx', [/say\(r\.title, r\.say\?\.title\)|say\(\w+\.title, \w+\.say\?\.title\)/]],
    ['apps/dashboard/src/pages/analytics/areas.tsx', [/useServerSay\(\)/]],
    ['apps/dashboard/src/pages/analytics/together.tsx', [/useServerSay\(\)/]],
    ['apps/dashboard/src/pages/WatchListPage.tsx', [/say\(a\.label\)/]],
    ['apps/dashboard/src/pages/settings/LossAlertsTab.tsx', [/say\(k\.label\)/, /say\(k\.hint\)/]],
  ]) {
    const src = read(f);
    assert.match(src, /import \{[^}]*useServerSay[^}]*\} from '@zaptill\/ui\/serverWords'/, `${f}: no useServerSay`);
    for (const p of pins) assert.match(src, p, `${f}: ${p}`);
  }
});

await ok('Close Branch says main\'s lines (its phrases), and the cannot-close refusal with them', () => {
  const t = read('apps/desktop/src/renderer/pages/BranchCloseTab.tsx');
  assert.match(t, /const line = \(s: string\) => say\(s, ov\.close\?\.say\?\.\[s\]\);/);
  assert.match(t, /\{blockers\.map\(b => <p key=\{b\}>· \{line\(b\)\}<\/p>\)\}/);
  assert.match(t, /<span>\{line\(x\.warning\)\}\.<\/span>/);
  assert.match(t, /\{line\(h\.label\)\} — \{h\.note \? line\(h\.note\)/);
  assert.match(t, /k: 'server\.screen\.desktop\.cannotCloseYet'/);
});

await ok('the desktop\'s refusals are said (sayText) — no { ok:false, error } shown as it came on a manager or POS screen', () => {
  const ENGLISH_ONLY = new Set(['TechPage.tsx', 'InstallPage.tsx', 'PrinterSettingsModal.tsx', 'PrinterSetupScreen.tsx', 'AttendanceDevicesPanel.tsx']);
  const bad = [];
  for (const d of ['apps/desktop/src/renderer/pages', 'apps/desktop/src/renderer/components']) {
    for (const f of fs.readdirSync(path.join(ROOT, d)).filter((x) => x.endsWith('.tsx') && !ENGLISH_ONLY.has(x))) {
      const src = read(`${d}/${f}`);
      src.split('\n').forEach((l, i) => { if (/\b\w+\.error \?\? /.test(l) && !/sayText|sayError/.test(l)) bad.push(`${d}/${f}:${i + 1}`); });
    }
  }
  assert.deepEqual(bad, []);
  for (const f of ['ManageTabs.tsx', 'MenuWorkbench.tsx']) assert.match(read(`apps/desktop/src/renderer/pages/${f}`), /\{sayText\(offline\.message\)\}/, `${f}: the offline banner`);
  assert.match(read('apps/desktop/src/renderer/pages/DayCloseTab.tsx'), /\{c\.notes \? sayText\(c\.notes\) : w\('serverRefused'\)\}/);
  assert.match(read('apps/desktop/src/renderer/main.tsx'), /void loadScreenWords\(\);/);
});

await ok('the word lists stay out of the start-up chunk (a dynamic import; English until they load)', () => {
  const ui = read('packages/ui/src/serverWords.ts');
  assert.doesNotMatch(ui, /^import [^\n]*words\/server\/screen\/say/m, 'a static import puts every screen word in the POS\'s start-up chunk');
  assert.match(ui, /import\('@zaptill\/core\/words\/server\/screen\/say'\)/);
  assert.match(ui, /if \(!speak\) \{ void loadScreenWords\(\); return english; \}/);
  assert.match(ui, /if \(lang === BASE_LANGUAGE \|\| !english\) return english;/, 'an English screen shows the English');
  assert.match(read('packages/ui/package.json'), /"\.\/serverWords": "\.\/src\/serverWords\.ts"/);
  // the cloud's rules and main import the builders and the English maker, never the other languages
  for (const f of ['apps/server/src/lib/analyticsRules.ts', 'apps/desktop/src/main/branchClose.ts']) assert.doesNotMatch(read(f), /messages\/(all|server\/screen)/, f);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
