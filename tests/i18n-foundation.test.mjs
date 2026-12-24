// Multilingual — phase 1, the foundation (docs/SCOPE-MULTILINGUAL.md).
//
// Owner, 2026-12-19/20: English + a second language chosen by the owner (Arabic first, Kiswahili; more later); a switch
// in the admin portal turns the feature on or off per client; the whole business can default to the second language
// while one till runs in English (or the other way round); each printout (customer receipt, kitchen ticket, dispatch
// ticket) prints in its own language.
//
// This suite pins: the rules (packages/core languages.ts), the translation engine (i18n.ts), the catalogues (every
// language carries every English key, with the same placeholders), and the wiring cloud → till → screen.
//
//   node tests/i18n-foundation.test.mjs        (needs packages/core built — ci-local builds the server first)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-20):
//   - secondLanguageIn ignores the admin switch                    → "the admin switch gates the second language" fails
//   - activeLanguage returns a stale choice                        → "a choice for a language no longer in force reads as the default" fails
//   - a key deleted from ar.ts                                     → "every language carries every English key" fails (and tsc)
//   - '{language}' renamed in one sw.ts entry                      → "a translation uses only English's placeholders" fails
//   - 'multilingual' added to controls.ts OWNER_POS_KEYS           → "the client cannot switch languages on" fails
//   - the feature-off refusal removed from routes/business.ts      → "the cloud refuses the settings while the switch is off" fails
//   - setLanguageSettings dropped from applyReferenceConfig        → "the till caches the three settings from a pull" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const L = require('@zaptill/core/languages');
const I = require('@zaptill/core/i18n');
const { CATALOGUES } = require('@zaptill/core/messages/all');
const MSG = require('@zaptill/core/messages/index');
const { POS_FEATURE_KEYS } = require('@zaptill/core/posFeatures');
const { settingTopic, CONFIG_KEYS } = require('@zaptill/core/syncTopics');

let pass = 0, fail = 0;
const ok = (n, fn) => { try { fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };
const has = (src, re, msg) => assert.ok(re.test(src), msg ?? `expected ${re}`);
const lacks = (src, re, msg) => assert.ok(!re.test(src), msg ?? `did not expect ${re}`);

// ── The languages ───────────────────────────────────────────────────────────────────────────────────────────────────
ok('launch set: English, Arabic (first after English, right to left), Kiswahili', () => {
  assert.deepEqual(L.LANGUAGES.map((l) => l.code), ['en', 'ar', 'sw']);
  assert.equal(L.dirOf('ar'), 'rtl');
  assert.equal(L.dirOf('sw'), 'ltr');
  assert.equal(L.dirOf('xx'), 'ltr', 'an unknown code reads left to right');
  assert.equal(L.languageInfo('ar').latinScript, false, 'Arabic prints as an image, not printer text');
  assert.deepEqual(L.secondLanguageChoices().map((l) => l.code), ['ar', 'sw'], 'English is never the second language');
});

ok('second language: only a language ZapTill has; "" = none; English refused', () => {
  assert.equal(L.secondLanguageSettingValue('ar'), 'ar');
  assert.equal(L.secondLanguageSettingValue(' AR '), 'ar');
  assert.equal(L.secondLanguageSettingValue(''), '');
  assert.equal(L.secondLanguageSettingValue('none'), '');
  assert.equal(L.secondLanguageSettingValue('en'), null);
  assert.equal(L.secondLanguageSettingValue('fr'), null, 'no French catalogue → refused');
  assert.equal(L.secondLanguageOf(''), null);
  assert.equal(L.secondLanguageOf('garbled'), null);
});

ok('the admin switch gates the second language', () => {
  assert.equal(L.secondLanguageIn({ multilingual: true }, 'ar'), 'ar');
  assert.equal(L.secondLanguageIn({ multilingual: false }, 'ar'), null, 'switch off → English only, setting kept');
  assert.equal(L.secondLanguageIn({}, 'ar'), null);
  assert.equal(L.secondLanguageIn(null, 'ar'), null);
  assert.equal(L.secondLanguageIn({ multilingual: true }, ''), null);
});

ok('default screen language: English unless the owner says the second', () => {
  assert.equal(L.defaultLanguageSettingValue('second'), 'second');
  assert.equal(L.defaultLanguageSettingValue('ar'), null, 'stored as a mode, never a code');
  assert.equal(L.defaultLanguageOf(undefined), 'en');
  assert.equal(L.defaultLanguageOf('nonsense'), 'en');
});

ok('a screen shows its own choice, else the business default ("the whole system can be in arabic")', () => {
  assert.equal(L.activeLanguage(null, 'ar', 'second'), 'ar', 'no choice → the business default');
  assert.equal(L.activeLanguage(null, 'ar', 'en'), 'en');
  assert.equal(L.activeLanguage('en', 'ar', 'second'), 'en', 'one till runs in English while the business is in Arabic');
  assert.equal(L.activeLanguage('ar', 'ar', 'en'), 'ar', 'and the other way round');
  assert.equal(L.activeLanguage('ar', null, 'second'), 'en', 'no second language in force → English');
});

ok('a choice for a language no longer in force reads as the default', () => {
  assert.equal(L.activeLanguage('sw', 'ar', 'en'), 'en');
  assert.equal(L.activeLanguage('sw', 'ar', 'second'), 'ar');
});

ok('the toggle flips English ⇄ the second language', () => {
  assert.equal(L.toggledLanguage('en', 'ar'), 'ar');
  assert.equal(L.toggledLanguage('ar', 'ar'), 'en');
  assert.equal(L.toggledLanguage('en', null), 'en');
});

ok('printouts: each its own mode, refused when not one of the three', () => {
  assert.deepEqual(L.PRINT_DOCUMENTS, ['receipt', 'kitchen', 'dispatch']);
  assert.equal(L.printLanguagesSettingValue({ receipt: 'en', kitchen: 'second', dispatch: 'both' }),
    JSON.stringify({ receipt: 'en', kitchen: 'second', dispatch: 'both' }));
  assert.equal(L.printLanguagesSettingValue('{"kitchen":"second"}'), JSON.stringify({ receipt: 'en', kitchen: 'second', dispatch: 'en' }),
    'a printout left out is English');
  assert.equal(L.printLanguagesSettingValue({ receipt: 'arabic' }), null);
  assert.equal(L.printLanguagesSettingValue({ invoice: 'en' }), null, 'an unknown printout is refused');
  assert.equal(L.printLanguagesSettingValue('[]'), null);
  assert.deepEqual(L.printLanguagesStored(null), { receipt: 'en', kitchen: 'en', dispatch: 'en' }, 'absent = today\'s English printouts');
});

ok('printouts: customer English, kitchen and dispatch in the second language — never an empty half', () => {
  const modes = { receipt: 'en', kitchen: 'second', dispatch: 'both' };
  assert.deepEqual(L.printLanguagesFor('receipt', modes, 'ar'), ['en']);
  assert.deepEqual(L.printLanguagesFor('kitchen', modes, 'ar'), ['ar']);
  assert.deepEqual(L.printLanguagesFor('dispatch', modes, 'ar'), ['en', 'ar']);
  assert.deepEqual(L.printLanguagesFor('kitchen', modes, null), ['en'], 'no second language in force → English');
});

// ── The engine ──────────────────────────────────────────────────────────────────────────────────────────────────────
ok('engine: placeholders, English fallback, the key itself last', () => {
  const cat = { en: { hi: 'Hello {name}', only: 'English only' }, ar: { hi: 'مرحبا {name}' } };
  const ar = I.createTranslator('ar', cat);
  assert.equal(ar.t('hi', { name: 'Amina' }), 'مرحبا Amina');
  assert.equal(ar.t('only'), 'English only', 'a word not translated yet shows in English');
  assert.equal(ar.t('missing.key'), 'missing.key');
  assert.equal(ar.dir, 'rtl');
  assert.equal(I.createTranslator('xx', cat).lang, 'en', 'a language without a catalogue speaks English');
  assert.equal(I.interpolate('{a} {b}', { a: 1 }), '1 {b}', 'an unknown placeholder stays visible');
});

ok('engine: plurals by Intl.PluralRules — Arabic uses its six forms', () => {
  const en = I.createTranslator('en', CATALOGUES), ar = I.createTranslator('ar', CATALOGUES);
  assert.equal(en.t('common.items', { count: 1 }), '1 item');
  assert.equal(en.t('common.items', { count: 3 }), '3 items');
  assert.equal(ar.t('common.items', { count: 0 }), 'لا عناصر');
  assert.equal(ar.t('common.items', { count: 1 }), 'عنصر واحد');
  assert.equal(ar.t('common.items', { count: 2 }), 'عنصران');
  assert.equal(ar.t('common.items', { count: 5 }), '5 عناصر');
  assert.equal(ar.t('common.items', { count: 11 }), '11 عنصرًا');
  assert.equal(ar.t('common.items', { count: 100 }), '100 عنصر');
});

// ── The catalogues ──────────────────────────────────────────────────────────────────────────────────────────────────
// Multilingual phase 2b: the POS screens' English lives in their word lists (core/words/*.ts, imported only by their
// screens — the start-up chunk stays small); the other languages carry those keys in their catalogues (screens.*.ts).
// Phase 4: the back office's lists (core/words/office/**) are English the same way.
const { ALL_WORD_SETS } = require('@zaptill/core/words/index');
const { OFFICE_WORD_SETS } = require('@zaptill/core/words/office/index');
// Phase 5: the words the cloud writes for a client (core/words/server/**: refusals by code, emails, notifications).
const { SERVER_WORD_SETS } = require('@zaptill/core/words/server/index');
const SCREEN_EN = Object.fromEntries([...ALL_WORD_SETS, ...OFFICE_WORD_SETS, ...SERVER_WORD_SETS].flatMap((set) => Object.entries(set.en).map(([k, v]) => [`${set.ns}.${k}`, v])));
const ENGLISH = { ...CATALOGUES.en, ...SCREEN_EN };
const enKeys = Object.keys(ENGLISH).sort();

ok('every language in the list has a catalogue, and every catalogue a language', () => {
  assert.deepEqual(Object.keys(CATALOGUES).sort(), L.LANGUAGES.map((l) => l.code).sort());
});

ok('every language carries every English key — and no other', () => {
  for (const [code, cat] of Object.entries(CATALOGUES)) {
    if (code === 'en') continue;
    assert.deepEqual(Object.keys(cat).sort(), enKeys, `${code}: keys differ from English`);
  }
  const twice = Object.keys(SCREEN_EN).filter((k) => k in CATALOGUES.en);
  assert.deepEqual(twice, [], 'a screen word is in en.ts as well as its word list');
});

ok('a translation uses only English\'s placeholders; no empty words; plurals have "other"', () => {
  for (const [code, cat] of Object.entries(CATALOGUES)) {
    if (code === 'en') continue;
    for (const k of enKeys) {
      const entry = cat[k];
      const enEntry = ENGLISH[k];
      // English plural → the translation is plural too. A translation MAY be plural where English is plain, when English
      // counts something ({count}): Arabic needs its six forms for "{count} bags" even where English prints one form.
      if (typeof enEntry !== 'string') assert.ok(typeof entry !== 'string', `${code} ${k}: English is plural, the translation is not`);
      if (typeof entry !== 'string') assert.ok(I.placeholdersOf(enEntry).includes('count'), `${code} ${k}: plural forms where English counts nothing`);
      if (typeof entry !== 'string') assert.ok(typeof entry.other === 'string' && entry.other, `${code} ${k}: a plural needs "other"`);
      const forms = typeof entry === 'string' ? [entry] : Object.values(entry);
      for (const f of forms) assert.ok(String(f).trim(), `${code} ${k}: empty`);
      const extra = I.placeholdersOf(entry).filter((p) => !I.placeholdersOf(enEntry).includes(p));
      assert.deepEqual(extra, [], `${code} ${k}: placeholder(s) English does not fill: ${extra}`);
    }
  }
});

ok('each language has a name in every language (the toggle and the owner\'s list)', () => {
  for (const l of L.LANGUAGES) assert.ok(enKeys.includes(`lang.name.${l.code}`), `lang.name.${l.code} missing`);
});

// ── The admin switch ────────────────────────────────────────────────────────────────────────────────────────────────
ok('the admin portal lists the switch (posFeatures)', () => {
  assert.ok(POS_FEATURE_KEYS.includes(L.MULTILINGUAL_FEATURE));
});

ok('the client cannot switch languages on (not an owner POS option)', () => {
  const controls = read('apps/server/src/routes/controls.ts');
  const owner = controls.match(/OWNER_POS_KEYS\s*=\s*\[([^\]]*)\]/)?.[1] ?? '';
  assert.ok(owner, 'OWNER_POS_KEYS not found');
  lacks(owner, /multilingual/, 'multilingual must stay ZapTill\'s switch');
  lacks(read('apps/dashboard/src/pages/settings/OwnerControls.tsx').match(/POS_OPTION_KEYS\s*=\s*\[([^\]]*)\]/)?.[1] ?? '', /multilingual/);
});

// ── The cloud ───────────────────────────────────────────────────────────────────────────────────────────────────────
const biz = read('apps/server/src/routes/business.ts');
ok('the cloud admits the three keys for settings.business and reads them back', () => {
  has(biz, /BUSINESS_SETTING_KEYS[\s\S]*?SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY, PRINT_LANGUAGES_KEY[\s\S]*?\]\);/);
  has(biz, /READABLE_SETTING_KEYS[\s\S]*?SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY, PRINT_LANGUAGES_KEY[\s\S]*?\]\);/);
});
ok('the cloud refuses the settings while the switch is off, and checks each value', () => {
  // Owner 2026-12-21: the second language is ZapTill's (admin portal, lib/secondLanguage.ts) — the owner's route refuses it.
  has(biz, /if \(key === SECOND_LANGUAGE_KEY\) \{\s*res\.status\(403\)/);
  has(biz, /key === DEFAULT_LANGUAGE_KEY \|\| key === PRINT_LANGUAGES_KEY \|\| key === BUSINESS_NAME_SECOND_KEY \|\| key === BUSINESS_NAME_ORDER_KEY\)\s*\{[\s\S]{0,400}businessPosFeatures\(req\.businessId\)\)\[MULTILINGUAL_FEATURE[\s\S]{0,40}!== true[\s\S]{0,200}ADMIN_ONLY_FEATURE/);
  has(biz, /defaultLanguageSettingValue\(value\)[\s\S]{0,240}printLanguagesSettingValue\(value\)/);
  const lib = read('apps/server/src/lib/secondLanguage.ts');
  has(lib, /businessPosFeatures\(businessId\)\)\[MULTILINGUAL_FEATURE[\s\S]{0,40}!== true[\s\S]{0,200}ADMIN_ONLY_FEATURE/);
  has(lib, /const clean = secondLanguageSettingValue\(raw\);/);
});

const pos = read('apps/server/src/routes/pos.ts');
ok('pos/init sends the three settings as stored', () => {
  has(pos, /SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY, PRINT_LANGUAGES_KEY,/);
  has(pos, /secondLanguage: secondLanguageOf\(receiptText\[SECOND_LANGUAGE_KEY\]\) \?\? '',/);
  has(pos, /defaultLanguage: defaultLanguageOf\(receiptText\[DEFAULT_LANGUAGE_KEY\]\),/);
  has(pos, /printLanguages: printLanguagesStored\(receiptText\[PRINT_LANGUAGES_KEY\]\),/);
});

ok('the change log: each key\'s topic (migration 151\'s rules) carries its pos/init field', () => {
  assert.equal(settingTopic(L.SECOND_LANGUAGE_KEY), 'setup');
  assert.equal(settingTopic(L.DEFAULT_LANGUAGE_KEY), 'setup');
  assert.equal(settingTopic(L.PRINT_LANGUAGES_KEY), 'look');
  assert.ok(CONFIG_KEYS.setup.includes('secondLanguage') && CONFIG_KEYS.setup.includes('defaultLanguage'));
  assert.ok(CONFIG_KEYS.look.includes('printLanguages'));
  // The SQL side of the same rule (migration 151): receipt_* → look, an unlisted key → setup.
  const m151 = read('migrations/151_sync_changes.sql');
  has(m151, /starts_with\(p_key, 'receipt_'\)[\s\S]{0,120}THEN 'look'/);
  has(m151, /ELSE 'setup'/);
});

// ── The desktop till ────────────────────────────────────────────────────────────────────────────────────────────────
ok('the till caches the three settings from a pull (cloud or branch server)', () => {
  const se = read('apps/desktop/src/main/syncEngine.ts');
  has(se, /setLanguageSettings\(\{ secondLanguage: c\.secondLanguage, defaultLanguage: c\.defaultLanguage, printLanguages: c\.printLanguages,\s*businessNameSecond: c\.businessNameSecond, businessNameOrder: c\.businessNameOrder \}\)/);
  has(se, /secondLanguage: typeof _j\.secondLanguage === 'string'/);
  const dc = read('apps/desktop/src/main/deviceConfig.ts');
  has(dc, /const second = secondLanguageIn\(getPosFeatures\(\), getState\(SECOND_LANGUAGE_STATE_KEY\)\);\s*return \{\s*second,/, 'the till applies the admin switch itself');
});

ok('a branch server relays the three settings to its tablets', () => {
  const rb = read('apps/desktop/src/main/referenceBundle.ts');
  for (const f of ['secondLanguage', 'defaultLanguage', 'printLanguages']) {
    has(rb, new RegExp(`${f}: rows\\.config\\.${f} \\?\\? null`), `${f} not relayed`);
    has(rb, new RegExp(`${f}: (typeof pi\\.${f}|pi\\.${f} &&)`), `${f} not read from the node`);
  }
  has(rb, /key = 'second_language'/); has(rb, /key = 'default_language'/); has(rb, /key = 'print_languages'/);
  const dc = read('apps/desktop/src/main/deviceConfig.ts');
  has(dc, /SECOND_LANGUAGE_STATE_KEY = 'second_language'/); has(dc, /DEFAULT_LANGUAGE_STATE_KEY = 'default_language'/);
  has(dc, /PRINT_LANGUAGES_STATE_KEY = 'print_languages'/);
});

ok('the till\'s screens get the settings over IPC and keep the TILL\'s own choice', () => {
  has(read('apps/desktop/src/main/ipc/branchSettings.ts'), /handle\('pos:languages', async \(\) => getLanguageSettings\(\)\)/);
  has(read('apps/desktop/src/main/ipcSchemas.ts'), /'pos:languages':\s+NO_PAYLOAD/);
  has(read('apps/desktop/src/main/preload.ts'), /languages: \(\)\s+=> ipcRenderer\.invoke\('pos:languages'\)/);
  const tl = read('apps/desktop/src/renderer/components/TillLanguages.tsx');
  // Round 2: the language follows the signed-in cashier (useLanguagePerson), the device's choice before anyone signs in.
  // Phase 4: the POS provider names no person; OfficeLanguages (the manager screens) does — its own surface.
  const posProvider = tl.match(/<I18nProvider surface="pos"[^>]*>/)?.[0] ?? '';
  assert.ok(posProvider && !/person=/.test(posProvider), 'TillLanguages names no person: the signed-in cashier does (useLanguagePerson)');
  assert.match(tl, /<I18nProvider surface="office" second=\{second\} businessDefault=\{businessDefault\} person=\{person\}[^>]*>/, 'the manager screens keep the person\'s own back-office choice');   // phase 5 A: + remembered / onChoose
  has(read('apps/desktop/src/renderer/App.tsx'), /useLanguagePerson\(staff\?\.staff\?\.id \?\? null\)/);
  has(tl, /onCatalogueChanged\(load\)/, 'follows the owner\'s change without a restart');
  has(read('apps/desktop/src/renderer/App.tsx'), /<TillLanguages><AppScreens \/>/);
  has(read('apps/desktop/src/renderer/pages/POSPage.tsx'), /<LanguageToggle testId="pos-language-toggle"/);
});

// ── The web ─────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('the web: the dashboard by user, the web POS / Shop POS by device — sibling providers', () => {
  const app = read('apps/dashboard/src/App.tsx');
  has(app, /<PosLanguages>\s*<POSAuthProvider>/);
  has(app, /<DashboardLanguages>\s*<PermissionsProvider>/);
  const lp = read('apps/dashboard/src/context/LanguageProviders.tsx');
  has(lp, /person=\{user\?\.id \?\? null\}/);
  has(lp, /secondLanguageIn\(flags, map\[SECOND_LANGUAGE_KEY\]\)/);
  has(lp, /<I18nProvider surface="pos" second=\{state\.second\} businessDefault=\{state\.defaultLanguage\}>/);
  has(read('apps/dashboard/src/context/POSAuthContext.tsx'), /useLanguagePerson\(session\?\.staffId \?\? null\)/);
  has(read('apps/dashboard/src/pages/pos/cashier/usePOSData.ts'), /rememberPosLanguages\(init as any\)/);
  has(read('apps/dashboard/src/pages/pos/CashierScreen.tsx'), /<LanguageToggle testId="webpos-language-toggle"/);
  has(read('apps/dashboard/src/components/DashboardLayout.tsx'), /<LanguageToggle testId="nav-language-toggle"/);
  has(read('apps/dashboard/src/components/MobileShell.tsx'), /<LanguageToggle testId="mobile-language-toggle"/);
});

ok('Settings › Business › Languages: only with the switch; kitchen row only for food service', () => {
  const s = read('apps/dashboard/src/pages/settings/LanguagesSection.tsx');
  has(s, /setFeatureOn\(f\?\.\[MULTILINGUAL_FEATURE\] === true\)/);
  has(s, /if \(!featureOn\) return null;/);
  has(s, /isFoodService\(business\?\.type\) \? \['receipt', 'kitchen', 'dispatch'\] : \['receipt', 'dispatch'\]/);
  has(read('apps/dashboard/src/pages/settings/BusinessProfileTab.tsx'), /<LanguagesSection settings=\{settings\} onToast=\{showToast\} \/>/);
});

ok('the toggle: nothing without a second language; names the target in its own language', () => {
  const ui = read('packages/ui/src/i18n.tsx');
  has(ui, /if \(!second\) return null;/);
  has(ui, /languageInfo\(target\)\?\.native/);
  has(ui, /root\.dir = top \? top\.dir : 'ltr';/, 'a translated screen mirrors the page for Arabic (usePageLanguage; tests/i18n-surfaces.test.mjs)');
  has(read('packages/ui/package.json'), /"\.\/i18n": "\.\/src\/i18n\.tsx"/);
});

// ── Start-up size: English ships with the screen, every other language loads when first shown ─────────────────────
ok('the screens\' catalogue module holds English only; each other language is its own chunk', () => {
  const idx = read('packages/core/src/messages/index.ts');
  lacks(idx, /import \{ (ar|sw) \}/, 'no other language imported up front (the POS\'s 460 kB start-up budget)');
  assert.deepEqual(Object.keys(MSG.BASE_CATALOGUES), ['en']);
  assert.deepEqual(Object.keys(MSG.CATALOGUE_LOADERS).sort(), L.LANGUAGES.map((l) => l.code).sort(), 'a loader per language');
  const ui = read('packages/ui/src/i18n.tsx');
  has(ui, /from '@zaptill\/core\/messages\/index'/);
  lacks(ui, /messages\/all/, 'the screens never pull every language');
  has(ui, /const lang = catalogues\[wanted\] \? wanted : BASE_LANGUAGE;/, 'no English words laid out right to left while Arabic loads');
});
const loaded = await Promise.all(L.LANGUAGES.map((l) => MSG.loadCatalogue(l.code)));
ok('each language loads the same words the tests check', () => {
  L.LANGUAGES.forEach((l, i) => assert.equal(loaded[i], CATALOGUES[l.code], l.code));
});
const none = await MSG.loadCatalogue('xx');
ok('a language ZapTill has no words for loads nothing (the screen stays English)', () => assert.equal(none, null));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
