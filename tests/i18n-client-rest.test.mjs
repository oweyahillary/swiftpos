// Multilingual — the rest of the English a client sees (after phases 4 and 5): two client e-mails, the Watch list's
// stored alert messages, and the shared helpers whose English sentences reached a translated screen.
//
//   1. The partner invitation and the "your sign-in email was changed" notice go out in the recipient's language
//      (lib/accessEmails.ts, words/server/notices/access.ts). English is pinned word for word; Arabic is right to left
//      with the addresses kept left to right.
//   2. A loss alert is stored with its phrase (loss_alerts.message_phrase, migration 218) beside the English, which is
//      MADE from the phrase (lib/lossAlertRules.ts). The Watch list says the phrase in the page's language and falls back
//      to the stored English (an older row, a phrase the build does not know); the bell and the e-mail say it in each
//      reader's language (jobs/lossAlerts.ts lossMessageIn).
//   3. The shared helpers take the screen's words (`say`), English when left out — so every English caller, the Excel
//      sheets and the tests read what they always read — and the screens pass theirs: menu hours, barcode numbering,
//      offers, the cash texts, attendance, credit, staff sign-in, how long ago, the global search, the print messages,
//      other-branch stock, the labels intro, the pager's nouns, the business terms and the desktop's report scope.
//
// Printouts and exports stay English (they follow the printout language or are read by machines).
//
//   node tests/i18n-client-rest.test.mjs   (after: node apps/server/node_modules/typescript/bin/tsc -p packages/core;
//                                            cd apps/server && npm run build)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-24):
//   - accessEmails' English invite subject reworded                       → "the partner invitation, English" fails
//   - lossAlerts.ts storing the row without message_phrase                → "the stored phrase" fails
//   - WatchListPage rendering {a.message} again                           → "the Watch list says the phrase" fails
//   - menuHours' availabilityLabel ignoring its say (English days again)  → "menu hours" fails
//   - commandDestinations not keeping the English name as a keyword        → "the global search" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadCore, loadTs } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const DIST = process.env.SERVER_DIST || path.join(ROOT, 'apps/server/dist');
if (!fs.existsSync(path.join(DIST, 'lib/accessEmails.js'))) { console.log('\nBuild the server first:\n  cd apps/server && npm run build\n'); process.exit(1); }
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9'; process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'x'; process.env.JWT_SECRET ??= 'x'.repeat(40);

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const I = require('@zaptill/core/i18n');
const { CATALOGUES } = require('@zaptill/core/messages/all');
const D = require('@zaptill/core/words/define');
const ar = I.createTranslator('ar', CATALOGUES), sw = I.createTranslator('sw', CATALOGUES);
const look = (t) => (k, v, e) => t.t(k, v, e);
/** A list's words in a language, as a screen's useWords gives them. */
const words = (set, t) => D.sayWith(set, look(t));
const en = (set) => D.inEnglish(set);
const AR_LETTERS = /[\u0600-\u06FF]/;

// ── 1. The two e-mails ─────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe e-mails\n');
const E = require(path.join(DIST, 'lib/accessEmails.js'));

await ok('the partner invitation, English, as it always read', () => {
  const m = E.partnerInviteEmail({ to: 'ann@x.co', name: 'Ann', businessName: 'Mama Oliech', address: 'https://zaptill.co.ke/login', lang: 'en' });
  assert.equal(m.subject, 'You can now sign in to Mama Oliech on ZapTill');
  assert.match(m.html, /Hi Ann,/);
  assert.match(m.html, /Forgot password\?/);
  assert.doesNotMatch(m.html, /dir="rtl"/, 'English carries no direction');
});
await ok('the partner invitation in Arabic: right to left, the address kept left to right, the button name English', () => {
  const m = E.partnerInviteEmail({ to: 'ann@x.co', name: 'Ann', businessName: 'Mama Oliech', address: 'https://zaptill.co.ke/login', lang: 'ar' });
  assert.match(m.subject, AR_LETTERS); assert.match(m.subject, /Mama Oliech/);
  assert.match(m.html, /dir="rtl"/); assert.match(m.html, /lang="ar"/);
  assert.match(m.html, /<span dir="ltr"><a href="https:\/\/zaptill\.co\.ke\/login[^"]*">https:\/\/zaptill\.co\.ke\/login<\/a><\/span>/);
  assert.match(m.html, new RegExp(E.FORGOT_PASSWORD_BUTTON.replace('?', '\\?')), 'the sign-in page is English — its button keeps its name');
});
await ok('the partner invitation in Kiswahili, and without a business name', () => {
  const m = E.partnerInviteEmail({ to: 'ann@x.co', name: null, businessName: null, address: 'https://zaptill.co.ke/login', lang: 'sw' });
  assert.notEqual(m.subject, E.partnerInviteEmail({ to: 'ann@x.co', name: null, businessName: null, address: 'x', lang: 'en' }).subject);
  assert.match(m.html, /lang="sw"/); assert.doesNotMatch(m.html, /undefined|null/);
});
await ok('the sign-in email changed notice: English pinned, Arabic said, the new address escaped', () => {
  const e = E.ownerEmailChangedEmail({ businessName: 'Duka <b>', newEmail: 'new@x.co', lang: 'en' });
  assert.equal(e.subject, 'ZapTill: the sign-in email for your business was changed');
  assert.match(e.html, /<b>new@x\.co<\/b>/); assert.doesNotMatch(e.html, /Duka <b>/, 'the business name is cleaned');
  const a = E.ownerEmailChangedEmail({ businessName: 'Duka', newEmail: 'new@x.co', lang: 'ar' });
  assert.match(a.subject, AR_LETTERS); assert.match(a.html, /dir="rtl"/); assert.match(a.html, /<span dir="ltr"><b>new@x\.co<\/b><\/span>/);
});
await ok('both are sent in the recipient\'s language (staff.ts, admin.ts)', () => {
  const staff = read('apps/server/src/routes/staff.ts'), admin = read('apps/server/src/routes/admin.ts');
  assert.match(staff, /languageOfUser\(req\.businessId, t\.id\)/); assert.match(staff, /partnerInviteEmail\(/);
  assert.match(admin, /ownerLanguageOf\(String\(req\.params\.id\)\)/); assert.match(admin, /ownerEmailChangedEmail\(/);
});

// ── 2. The loss alerts ─────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe Watch list\n');
const R = require(path.join(DIST, 'lib/lossAlertRules.js'));
const N = require(path.join(DIST, 'lib/noticeWords.js'));
const J = require(path.join(DIST, 'jobs/lossAlerts.js'));
const T = '2026-10-23'; const WEEK = Array.from({ length: 7 }, (_, i) => R.lossPrevDate(T, 6 - i));
const input = (type) => ({ businessType: type, currency: 'KES', today: T, days: [WEEK[5], T], week: WEEK,
  branches: new Map([['W', 'Westlands']]), people: new Map([['mary', 'Mary']]),
  workers: [{ staff_id: 'mary', branch_id: 'W', date: T }, { staff_id: 'john', branch_id: 'W', date: T }],
  voids: Array.from({ length: 6 }, (_, i) => ({ id: 'v' + i, branch_id: 'W', date: T, by: 'mary', total: 1, paid: true })), refunds: [],
  discounts: Array.from({ length: 3 }, (_, i) => ({ id: 'd' + i, branch_id: 'W', date: WEEK[2], by: 'zed', subtotal: 1000, manual: 300, total: 700 })),
  shifts: [{ id: 's', branch_id: 'W', staff_id: 'mary', date: T, difference: -2000 }], dayCloses: [{ id: 'b', branch_id: null, date: WEEK[5], difference: 900 }],
  prices: [{ id: 'p', branch_id: 'W', date: T, by: 'mary', difference: 50 }, { id: 'p2', branch_id: 'W', date: T, by: 'mary', difference: 50 }], kitchen: [], parking: [] });
const alerts = ['restaurant', 'retail', 'parking'].flatMap((t) => R.detectLossAlerts(input(t), { ...R.readLossSettings(null), big_discount_count: 1 }));

await ok('every alert carries its phrase, and its English is made from it', () => {
  assert.ok(alerts.length >= 6, `alerts: ${alerts.length}`);
  for (const a of alerts) {
    assert.ok(a.phrase && typeof a.phrase.k === 'string' && a.phrase.k.startsWith('server.screen.'), JSON.stringify(a.phrase));
    assert.equal(N.phraseIn(a.phrase, 'en'), a.message);
  }
});
await ok('…said in Arabic and Kiswahili (names and amounts kept)', () => {
  for (const a of alerts) {
    const inAr = N.phraseIn(a.phrase, 'ar'), inSw = N.phraseIn(a.phrase, 'sw');
    assert.match(inAr, AR_LETTERS, a.message); assert.notEqual(inSw, a.message, a.message);
    assert.doesNotMatch(inAr + inSw, /\{\w+\}|\btill\b/i, 'every value filled, no "till"');
    if (/Mary/.test(a.message)) assert.match(inAr, /Mary/);
  }
  assert.equal(N.phraseIn(R.notificationTitlePhrase('free_sales', 'restaurant'), 'en'), R.notificationTitle('free_sales', 'restaurant'));
});
await ok('the stored phrase: lossMessageIn says it, an older row (no phrase) keeps its English', () => {
  const a = alerts[0];
  assert.equal(J.lossMessageIn({ message: a.message, message_phrase: a.phrase }, 'en'), a.message);
  assert.match(J.lossMessageIn({ message: a.message, message_phrase: a.phrase }, 'ar'), AR_LETTERS);
  assert.equal(J.lossMessageIn({ message: 'Old English', message_phrase: null }, 'ar'), 'Old English');
  assert.equal(J.lossMessageIn({ message: 'Old English', message_phrase: { k: 'server.screen.nope.x' } }, 'ar'), 'Old English');
  const job = read('apps/server/src/jobs/lossAlerts.ts');
  assert.match(job, /message_phrase: /, 'the job stores the phrase');
  assert.match(read('migrations/218_loss_alert_phrase.sql'), /ADD COLUMN IF NOT EXISTS message_phrase jsonb/);
});
await ok('the Watch list says the phrase, falling back to the stored English', () => {
  assert.match(read('apps/server/src/routes/lossAlerts.ts'), /say: \{ message: r\.message_phrase \}/);
  assert.match(read('apps/dashboard/src/pages/WatchListPage.tsx'), /\{say\(a\.message, a\.say\?\.message\)\}/);
});

// ── 3. The shared helpers ──────────────────────────────────────────────────────────────────────────────────────────
console.log('\nThe shared helpers\n');

await ok('menu hours: English as before, Arabic days and joins', async () => {
  const MH = await loadCore('menuHours.ts');
  const { CATALOGUE_HOURS_WORDS: W } = require('@zaptill/core/words/office/catalogue/hours');
  const av = { days: [1, 2, 3, 4, 5], windows: [{ start: '07:00', end: '11:00' }, { start: '12:00', end: '15:00' }, { start: '18:00', end: '22:00' }] };
  assert.equal(MH.availabilityLabel(av, en(W)), MH.availabilityLabel(av));
  assert.match(MH.availabilityLabel(av), /^Mon.*07:00.*11:00 and 12:00.*15:00 and 18:00/);
  const a = MH.availabilityLabel(av, words(W, ar));
  assert.match(a, AR_LETTERS); assert.doesNotMatch(a, /Mon| and /);
});
await ok('barcode numbering: described and warned in the screen\'s words', async () => {
  const B = await loadCore('barcode.ts');
  const { CATALOGUE_NUMBERING_WORDS: W } = require('@zaptill/core/words/office/catalogue/numbering');
  const s = { ...B.DEFAULT_BARCODE_NUMBERING };
  assert.equal(B.describeNumbering(s, en(W)), B.describeNumbering(s));
  assert.notEqual(B.describeNumbering(s, words(W, sw)), B.describeNumbering(s));
  assert.equal(B.SCALE_CLASH_WARNING, en(W)('warnScale'));
});
await ok('offers: when / what in the screen\'s words; a refusal is a word (its English unchanged)', async () => {
  const O = await loadCore('offers.ts');
  const r = O.cleanOffer({ name: 'x', kind: 'nope' });
  assert.equal(r.ok, false); assert.equal(r.error, 'Choose what kind of offer this is.', 'the English, as it always read');
  assert.doesNotMatch(read('packages/core/src/offers.ts'), /offerWhenLabel|from '\.\/words/, 'the engine (in the POS start-up) carries no screen words');
  assert.equal((await loadCore('offerLabels.ts')).offerRefusalWord(r.error), 'errKind');
  assert.match(read('apps/dashboard/src/pages/OffersPage.tsx') + read('apps/desktop/src/renderer/screens/OffersScreen.tsx'), /offerRefusalWord\(/);
});
await ok('the cash texts: the shift words, English the same sentences the cloud answers with', () => {
  const F = require('@zaptill/core/posFeatures');
  const { SHIFT_WORDS } = require('@zaptill/core/words/shift');
  assert.equal(en(SHIFT_WORDS)('reasonNeeded'), F.CASH_MOVEMENT_REASON_REQUIRED); assert.equal(en(SHIFT_WORDS)('looksLikeCount'), F.DRAWER_COUNT_WARNING);
  assert.match(words(SHIFT_WORDS, ar)('cashInAdds', { amount: 'KES 50' }), AR_LETTERS);
  const bc = read('apps/desktop/src/renderer/pages/BranchCloseTab.tsx');
  assert.match(bc, /const sh = useWords\(SHIFT_WORDS\)/); assert.match(bc, /setError\(sh\('reasonNeeded'\)\)/);
});
await ok('attendance: hours, lateness, shifts and days (Excel keeps the English)', async () => {
  const AV = await loadTs('apps/dashboard/src/lib/attendanceView.ts');
  const { PEOPLE_ATTENDANCE_WORDS: W } = require('@zaptill/core/words/office/people/attendance');
  assert.equal(AV.hoursWords(7.5), '7 h 30 min'); assert.equal(AV.lateWords(70), '1 h 10 min late');
  assert.equal(AV.dayLabel('2026-10-26'), 'Mon 26'); assert.equal(AV.shiftTimes({ start_min: 1080, end_min: 360 }), '18:00 – 06:00 (next day)');
  assert.match(AV.dayLabel('2026-10-26', words(W, ar)), AR_LETTERS);
  assert.ok(!fs.existsSync(path.join(ROOT, 'packages/core/src/words/office/people/attendanceSay.ts')), 'the second copy is gone');
});
await ok('credit: a typed limit, the picker note, the history and the approvals summary', async () => {
  const L = await loadTs('apps/dashboard/src/lib/creditLimit.ts');
  const A = await loadTs('apps/dashboard/src/lib/creditApprovers.ts');
  const { PEOPLE_CREDIT_WORDS: W } = require('@zaptill/core/words/office/people/credit');
  const { SETTINGS_CREDIT_WORDS: S } = require('@zaptill/core/words/office/settings/credit');
  const fmt = (n) => `KES ${n}`;
  assert.equal(L.limitFromInput('').error, 'Enter a credit limit.');
  assert.match(L.limitFromInput('-1', words(W, ar)).error, AR_LETTERS);
  assert.equal(L.candidateNote({ credit_limit: 0, credit_balance: 0 }, fmt), 'No credit yet');
  assert.equal(A.limitChangeWords({ action: 'changed', from: 1, to: 4 }, fmt), 'Changed the limit KES 1 → KES 4');
  assert.match(A.approvalWords({ approved_by_name: 'Ann', decided_by_name: null, state: 'x' }, words(W, sw)), /Ann/);
  assert.match(A.approvalSummary({ on: true, branches: {} }), /only you/);
  assert.match(A.approvalSummary({ on: false, branches: {} }, words(S, ar)), AR_LETTERS);
  assert.ok(!fs.existsSync(path.join(ROOT, 'packages/core/src/words/office/people/creditSay.ts')), 'the second copy is gone');
});
await ok('staff sign-in: the e-mail hint and the PIN label', async () => {
  const S = await loadTs('apps/dashboard/src/lib/staffSignIn.ts');
  const { SETTINGS_STAFF_WORDS: W } = require('@zaptill/core/words/office/settings/staff');
  assert.equal(S.pinLabel('web_pin', true), 'PIN for the desktop POS (leave blank to keep)');
  assert.match(S.emailHint('pin', true, words(W, ar)), AR_LETTERS);
  assert.match(read('apps/dashboard/src/pages/settings/StaffTab.tsx'), /\{emailHint\(signIn, invites, w\)\}/);
});
await ok('how long ago / how long for', async () => {
  const F = await loadTs('apps/dashboard/src/lib/format.ts');
  const { DAILY_WHEN_WORDS: W } = require('@zaptill/core/words/office/daily/when');
  const NOW = Date.parse('2026-10-13T08:00:00Z');
  assert.equal(F.relative('2026-10-13T05:50:00Z', NOW), '2h 10m ago'); assert.equal(F.elapsed('2026-10-13T05:50:00Z', NOW), '2h 10m');
  assert.match(F.relative('2026-10-13T07:55:00Z', NOW, words(W, ar)), AR_LETTERS);
  assert.match(read('apps/dashboard/src/pages/settings/DevicesTab.tsx'), /relative\(d\.last_seen_at, Date\.now\(\), ago\)/);
});
await ok('the global search: names and groups said, the English name still found', async () => {
  const C = await loadTs('apps/dashboard/src/lib/commandDestinations.ts');
  const { DAILY_COMMAND_WORDS: W } = require('@zaptill/core/words/office/daily/command');
  const all = () => true;
  const enList = C.visibleDestinations(all, 'restaurant');
  assert.equal(enList.find((d) => d.to === '/dashboard').label, 'Overview');
  assert.equal(enList.find((d) => d.to === '/dashboard/settings/users/roles').group, 'Settings · Users');
  const arList = C.visibleDestinations(all, 'restaurant', words(W, ar));
  const home = arList.find((d) => d.to === '/dashboard');
  assert.match(home.label, AR_LETTERS); assert.match(home.group, AR_LETTERS);
  assert.equal(C.rankDestinations(arList, 'overview')[0]?.to, '/dashboard', 'typing the English name finds it');
});
await ok('the print messages, the other-branch stock, the labels intro', async () => {
  const BS = await loadTs('apps/dashboard/src/lib/branchStock.ts');
  const { CATALOGUE_BRANCHES_WORDS: W } = require('@zaptill/core/words/office/catalogue/branches');
  assert.equal(BS.askedSent({ status: 'accepted', quantity: 2, sent_quantity: 1 }), 'asked 2 · sent 1');
  assert.match(BS.quantityProblem('0', null, null, words(W, ar)) ?? '', AR_LETTERS);
  const LW = await loadTs('apps/desktop/src/renderer/lib/labelsWords.ts');
  const { CATALOGUE_LABELS_WORDS: LB } = require('@zaptill/core/words/office/catalogue/labels');
  assert.equal(LW.labelsIntro('restaurant', en(LB)), en(LB)('introFood'));
  for (const f of ['OrdersPage.tsx', 'OpenShiftsPage.tsx', 'pos/POSOrderHistoryTab.tsx'])
    assert.match(read(`apps/dashboard/src/pages/${f}`), /(reprintOrderReceipt|printShiftReport)\([^)]*, pw\)/, f);
});
await ok('the pager says its own nouns; the business terms follow the page', () => {
  const pager = read('packages/ui/src/Pager.tsx');
  assert.match(pager, /NOUNS\.has\(noun\) \? w\(`noun\.\$\{noun\}`/); assert.match(pager, /w\('nounPerPage', \{ noun: nounWords \}\)/);
  assert.match(read('apps/dashboard/src/lib/terminology.ts'), /businessTerms\(business\?\.type, useWords\(TERMS_WORDS\)\)/);
});
await ok('the desktop\'s report scope and the reason: phrases from main, said on screen', () => {
  const { SCREEN_DESKTOP_WORDS: W } = require('@zaptill/core/words/server/screen/desktop');
  assert.equal(W.en.scopeWithOthersCode.one.replace('{code}', 'T1').replace('{count}', '1'),
    'This POS (T1) and 1 other POS of the branch, as copied from the branch server — the newest sales of other points of sale may not be here yet');
  const mr = read('apps/desktop/src/main/managerReports.ts');
  assert.match(mr, /scopeLabel: phraseEnglish\(scopeSay\),\s*scopeSay,/);
  assert.match(read('apps/desktop/src/renderer/pages/ManagerPage.tsx'), /\{say\(day\.scopeLabel, day\.scopeSay\)\}/);
  assert.match(read('apps/desktop/src/renderer/components/ReportRangeBar.tsx'), /say\(scope\.scopeLabel, scope\.scopeSay\)/);
});

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
