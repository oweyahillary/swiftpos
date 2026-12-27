/**
 * i18n-android-device — the Android app's setup and device screens speak the tablet's language (multilingual, 2026-12-27:
 * owner, "translate the remaining Android screens too"): the intro, "What is this device?", the placeholder home, updates,
 * joining a Shop POS and This device.
 *
 *   A. Before a POS has heard its business's languages, the phone's own (deviceSecondLanguage) — Arabic or Kiswahili
 *      first, English otherwise.
 *   B. The English that shop/rules.ts and updates/words.ts keep for the tests is the word list's, word for word.
 *   C. Every screen takes its words from DEVICE_WORDS inside ShopLanguages — no English typed into them.
 *
 * Breaks it: a screen with a typed English sentence → C; rules.ts saying a join refusal differently from words/device.ts → B.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCore } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = async (n, f) => { try { await f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${e.message}`); } };

const L = await loadCore('languages.ts');
const D = await loadCore('words/device.ts');
const R = await import(pathToFileURL(path.join(ROOT, 'apps/android/src/shop/rules.ts')).href);
const U = await import(pathToFileURL(path.join(ROOT, 'apps/android/src/updates/words.ts')).href);
const EN = D.DEVICE_WORDS.en;

await ok('A. the phone\'s language: Arabic or Kiswahili when it is the phone\'s, English otherwise', () => {
  assert.equal(L.deviceSecondLanguage(['ar-EG', 'en-US']), 'ar');
  assert.equal(L.deviceSecondLanguage(['sw-KE']), 'sw');
  assert.equal(L.deviceSecondLanguage(['fr-FR', 'sw-TZ']), 'sw');     // a language ZapTill lacks is passed over
  assert.equal(L.deviceSecondLanguage(['en-KE', 'sw-KE']), null);     // English wanted first → English
  assert.equal(L.deviceSecondLanguage([]), null);
  assert.equal(L.deviceSecondLanguage(undefined), null);
});

await ok('A. ShopLanguages falls back to the phone\'s language only while no business languages are kept', () => {
  const s = read('apps/android/src/screens/shop/ShopLanguages.tsx');
  assert.match(s, /if \(!v\) return phoneLanguage\(\);/);
  assert.match(s, /deviceSecondLanguage\(/);
  assert.match(s, /businessDefault: second \? 'second' : 'en'/);
});

await ok('B. the join words in shop/rules.ts are words/device.ts\'s, word for word', () => {
  const id = '6f1c2a90-1b2c-4d3e-8f90-123456789abc';
  for (const [args, key] of [[['x', 'ABCD1234', 'n'], 'formBusinessId'], [[id, 'AB', 'n'], 'formCode'], [[id, 'ABCD1234', ' '], 'formName']]) {
    assert.equal(R.joinFormReason(...args), key);
    assert.equal(R.joinFormProblem(...args), EN[key]);
  }
  assert.equal(R.joinFormReason(id, 'ABCD1234', 'Front counter'), null);
  for (const [code, key] of [['ENROL_INVALID', 'refuseInvalid'], ['CLOUD_SUBSCRIPTION_ENDED', 'refuseLapsed'], ['ACCOUNT_SUSPENDED', 'refuseSuspended'], ['OFFLINE', 'refuseOffline']]) {
    assert.equal(R.joinRefusalReason(code), key);
    assert.equal(R.joinRefusal(code, 'x'), EN[key]);
  }
  assert.equal(R.joinRefusalReason('SOMETHING_ELSE'), null);
  assert.equal(R.joinRefusal('SOMETHING_ELSE', 'as it came'), 'as it came');
});

await ok('B. the update words in updates/words.ts are words/device.ts\'s, word for word', () => {
  const st = { signedIn: false, latestVersion: '0.9.0' };
  const cases = [
    [{ kind: 'held' }, st], [{ kind: 'held' }, { ...st, latestVersion: null }], [{ kind: 'held' }, { ...st, signedIn: true }],
    [{ kind: 'current' }, st], [{ kind: 'not-ready', version: '1.0.0' }, st], [{ kind: 'wait-for-shift', version: '1.0.0' }, st],
    [{ kind: 'ready', offer: { version: '1.0.0' } }, st],
  ];
  const seen = new Set();
  for (const [v, s] of cases) {
    const { key, version } = U.updateSummaryKey(v, s);
    seen.add(key);
    assert.equal(U.updateSummary(v, s), EN[key].replace('{version}', version ?? ''), key);
  }
  assert.equal(seen.size, 7);
});

await ok('C. every setup and device screen takes its words from DEVICE_WORDS, in the tablet\'s language', () => {
  const screens = ['screens/Welcome.tsx', 'screens/ChooseMode.tsx', 'screens/ModeHome.tsx', 'screens/UpdatePanel.tsx',
    'screens/shop/JoinScreen.tsx', 'screens/shop/ShopDevice.tsx', 'screens/OwnerPhone.tsx', 'App.tsx'];
  for (const f of screens) {
    const s = read(`apps/android/src/${f}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');   // code, not its comments
    assert.match(s, /useWords\(DEVICE_WORDS\)/, f);
    // No sentence typed between tags: text in JSX is a {w(…)} (the brand mark "ZapTill" alone is a name).
    // (A '>' of an arrow, `=> Promise<void>`, is code, not a tag.)
    const typed = [...s.matchAll(/(?<!=)>([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((m) => m[1].trim()).filter((t) => t && t !== 'ZapTill');
    assert.deepEqual(typed, [], `${f}: ${typed.join(' | ')}`);
  }
  // Wrapped in the languages: the pre-mode screens in App.tsx, the Shop POS's in ShopPos.tsx.
  const app = read('apps/android/src/App.tsx');
  for (const el of ['<Starting />', '<Welcome ', '<ChooseMode ', '<ModeHome ']) assert.ok(app.includes(`<ShopLanguages>${el}`), el);
  assert.match(read('apps/android/src/screens/shop/ShopPos.tsx'), /<ShopLanguages><ShopPosScreens/);
});

await ok('C. Arabic and Kiswahili have every device word', () => {
  for (const lang of ['ar', 'sw']) {
    const s = read(`packages/core/src/messages/screens.${lang}.ts`);
    for (const k of Object.keys(EN)) assert.ok(s.includes(`'pos.device.${k}':`), `${lang} ${k}`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
