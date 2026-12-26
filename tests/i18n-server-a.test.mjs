// Multilingual phase 5 part A — the cloud writes a client's emails and in-app notifications in the recipient's language
// (docs/multilingual/PHASE5-AGENT-BRIEF.md).
//
//   W  the words: every notice word list (packages/core/src/words/server/notices/**) is registered, and every word is in
//      Arabic and Kiswahili — Arabic plurals with all six forms, Kiswahili one/other, only English's placeholders; the
//      stock alerts' {marker} kept in every language (the cloud finds the unread notice by it)
//   S  saved: PUT /api/me/office-language keeps a person's back-office language (migration 217, its own table) — only
//      English or the business's second language, nothing while the multilingual switch is off; the web dashboard and the
//      desktop manager screens send it when the toggle is tapped, the POS's own toggle never does
//   L  whose language: a person's saved choice, else the business's default; one email per language among the recipients
//      (the scheduler's own addresses read the business's language); with the switch off: English, one email, no extra read
//   E  the emails: English exactly as before (pinned below on a few lines), Arabic right to left (<html lang="ar" dir="rtl">,
//      the columns mirrored), Kiswahili in its words; ZapTill's own billing notice (adminNoticeText) stays English
//
// Mutations that bite (each tried):
//   - a key dropped from messages/server/notices.ar.ts                    → W "every word in Arabic" fails
//   - emailSides giving no dir for Arabic (attrs '')                      → E "Arabic right to left" fails
//   - sendInLanguages sending one email to everyone                       → L "one email per language" fails
//   - saveOfficeLanguage storing any language                             → S "only English or the second language" fails
//   - onChoose={saveOfficeLanguage} removed from DashboardLanguages        → S "the dashboard sends the tap" fails
//
//   node tests/i18n-server-a.test.mjs     (needs the server built: cd apps/server && npm run build)
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'apps/server/dist');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = async (n, f) => { try { await f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${e.stack?.split('\n').slice(0, 3).join('\n      ') ?? e.message}`); } };
if (!fs.existsSync(path.join(DIST, 'lib/noticeLanguage.js'))) {
  console.log('\nBuild the server first:\n  cd apps/server && npm run build\n');
  process.exit(1);
}
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-only';
process.env.JWT_SECRET ??= randomBytes(24).toString('hex');
process.env.ADMIN_JWT_SECRET ??= randomBytes(24).toString('hex');
process.env.SUPABASE_JWT_SECRET ??= randomBytes(24).toString('hex');
delete process.env.RESEND_API_KEY; delete process.env.SENDGRID_API_KEY; delete process.env.SMTP_HOST;
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));

// ── W: the words ────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nW. the words\n');
const { NOTICE_SETS } = require('@zaptill/core/words/server/notices/index');
const { SERVER_AREAS } = require('@zaptill/core/words/server/index');
const { AR_SERVER_NOTICES } = require('@zaptill/core/messages/server/notices.ar');
const { SW_SERVER_NOTICES } = require('@zaptill/core/messages/server/notices.sw');
const { AR_SERVER } = require('@zaptill/core/messages/server/ar');
const { SW_SERVER } = require('@zaptill/core/messages/server/sw');
const EN = Object.fromEntries(NOTICE_SETS.flatMap((s) => Object.entries(s.en).map(([k, v]) => [`${s.ns}.${k}`, v])));
const holes = (v) => new Set([...(typeof v === 'string' ? [v] : Object.values(v)).join(' ').matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const AR_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];

await ok('every notice list is registered (notices/index → words/server/index), each under server.notices.*', () => {
  const nss = NOTICE_SETS.map((s) => s.ns).sort();
  assert.deepEqual(nss, ['server.notices.access', 'server.notices.account', 'server.notices.alerts', 'server.notices.cloudPlan', 'server.notices.daily',
    'server.notices.email', 'server.notices.inApp', 'server.notices.pack', 'server.notices.stock']);
  assert.strictEqual(SERVER_AREAS.notices, NOTICE_SETS);
  assert.ok(Object.keys(EN).length > 250, String(Object.keys(EN).length));
});
for (const [lang, cat, all, forms] of [['Arabic', AR_SERVER_NOTICES, AR_SERVER, AR_FORMS], ['Kiswahili', SW_SERVER_NOTICES, SW_SERVER, ['one', 'other']]]) {
  await ok(`every word in ${lang}, nothing extra, and in the server catalogue`, () => {
    const missing = Object.keys(EN).filter((k) => !(k in cat));
    const extra = Object.keys(cat).filter((k) => !(k in EN));
    assert.deepEqual(missing, [], `not in ${lang}`); assert.deepEqual(extra, [], `not English words`);
    for (const k of Object.keys(EN)) assert.strictEqual(all[k], cat[k], `${k} not spread into the ${lang} server catalogue`);
  });
  await ok(`${lang}: plurals with ${forms.join('/')}, words with only English's placeholders, none empty`, () => {
    for (const [k, en] of Object.entries(EN)) {
      const t = cat[k];
      if (typeof en === 'string') assert.strictEqual(typeof t, 'string', `${k}: English is one string`);
      else { assert.strictEqual(typeof t, 'object', `${k}: a plural`); assert.deepEqual(Object.keys(t).sort(), [...forms].sort(), `${k}: forms`); }
      for (const v of typeof t === 'string' ? [t] : Object.values(t)) assert.ok(String(v).trim(), `${k}: empty`);
      const want = holes(en);
      for (const h of holes(t)) assert.ok(want.has(h), `${k}: {${h}} is not English's`);
    }
  });
  await ok(`${lang}: the stock alerts keep {marker} (dedup and clearing find the notice by it)`, () => {
    for (const k of ['soldBeyondMessage', 'lowMessage', 'outMessage', 'lowIngredientMessage']) {
      const t = cat[`server.notices.stock.${k}`];
      for (const v of typeof t === 'string' ? [t] : Object.values(t)) assert.match(v, /\{marker\}/, `${k}`);
    }
  });
}
await ok('no word says "till" (A586) — POS in every language; M-Pesa\'s own "Buy Goods Till" only', () => {
  for (const [k, v] of [...Object.entries(EN), ...Object.entries(AR_SERVER_NOTICES), ...Object.entries(SW_SERVER_NOTICES)]) {
    for (const s of typeof v === 'string' ? [v] : Object.values(v)) {
      const t = s.replace(/ZapTill/g, '').replace(/Buy Goods Till/g, '');
      assert.ok(!/\btills?\b/i.test(t), `${k}: ${s}`);
    }
  }
});

// ── a cloud in memory ─────────────────────────────────────────────────────────────────────────────────────────────────
const { supabase } = require(path.join(DIST, 'lib/supabase.js'));
const mailer = require(path.join(DIST, 'lib/mailer.js'));
const B = '11111111-1111-4111-8111-111111111111', OWNER_AUTH = 'aaaaaaaa-0000-4000-8000-00000000000a';
const OWN = 'u-owner', MGR = 'u-mgr', CASH = 'u-cash';
let db; let reads = [];
const reset = (multilingual = true, second = 'ar', businessDefault = 'en') => {
  db = {
    businesses: [{ id: B, name: 'Mama Grill', owner_id: OWNER_AUTH, email: 'owner@biz.test', currency: 'KES' }],
    feature_flags: [{ business_id: B, key: 'multilingual', enabled: multilingual }],
    business_settings: [{ business_id: B, key: 'second_language', value: second }, { business_id: B, key: 'default_language', value: businessDefault }],
    users: [
      { id: OWN, business_id: B, email: 'owner@biz.test', status: 'active', roles: { name: 'Owner' } },
      { id: MGR, business_id: B, email: 'mgr@biz.test', status: 'active', roles: { name: 'Manager' } },
      { id: CASH, business_id: B, email: 'cash@biz.test', status: 'active', roles: { name: 'Cashier' } },
    ],
    user_office_languages: [],
  };
  reads = [];
};
supabase.auth.admin.getUserById = async (id) => ({ data: { user: id === OWNER_AUTH ? { id, email: 'owner@biz.test' } : null }, error: null });
supabase.from = (table) => {
  const f = []; let up = null; let lim = null;
  const rows = () => (db[table] ?? []).filter((r) => f.every((fn) => fn(r)));
  const run = () => {
    if (up) {
      const at = (db[table] ??= []).findIndex((r) => r.user_id === up.user_id);
      if (at >= 0) db[table][at] = { ...db[table][at], ...up }; else db[table].push({ ...up });
      return { data: null, error: null };
    }
    reads.push(table);
    let all = rows(); if (lim !== null) all = all.slice(0, lim);
    return { data: all.map((r) => ({ ...r })), error: null };
  };
  const q = new Proxy({}, {
    get(_t, p) {
      if (p === 'select') return () => q;
      if (p === 'eq') return (k, v) => { f.push((r) => r[k] === v); return q; };
      if (p === 'in') return (k, a) => { f.push((r) => a.includes(r[k])); return q; };
      if (p === 'ilike') return (k, v) => { f.push((r) => String(r[k] ?? '').toLowerCase() === String(v).toLowerCase()); return q; };
      if (p === 'limit') return (n) => { lim = n; return q; };
      if (p === 'upsert') return (row) => { up = row; return q; };
      if (p === 'maybeSingle' || p === 'single') return async () => { const r = run(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }; };
      if (p === 'then') return (res, rej) => Promise.resolve(run()).then(res, rej);
      return () => q;
    },
  });
  return q;
};
let SENT = [];
mailer.sendEmail = async (m) => { SENT.push(m); return { ok: true }; };
const NL = require(path.join(DIST, 'lib/noticeLanguage.js'));

// ── S: the choice is saved ──────────────────────────────────────────────────────────────────────────────────────────
console.log('\nS. a person\'s back-office language is saved\n');
await ok('only English or the business\'s second language is kept; anything else refused, nothing stored', async () => {
  reset();
  assert.deepEqual(await NL.saveOfficeLanguage(B, MGR, 'ar'), { ok: true, language: 'ar', stored: true });
  assert.deepEqual(db.user_office_languages.map((r) => [r.user_id, r.business_id, r.language]), [[MGR, B, 'ar']]);
  assert.deepEqual(await NL.saveOfficeLanguage(B, MGR, 'EN '), { ok: true, language: 'en', stored: true });
  assert.equal(db.user_office_languages.length, 1, 'one row a person (upsert on user_id)');
  const r = await NL.saveOfficeLanguage(B, MGR, 'sw');
  assert.equal(r.ok, false); assert.equal(r.status, 400); assert.equal(r.code, 'INVALID_LANGUAGE');
  assert.equal(db.user_office_languages[0].language, 'en');
  assert.equal(await NL.readOfficeLanguage(B, MGR), 'en');
});
await ok('with the multilingual switch off: English, nothing stored, and the read stops at the switch', async () => {
  reset(false);
  assert.deepEqual(await NL.saveOfficeLanguage(B, MGR, 'en'), { ok: true, language: 'en', stored: false });
  assert.equal((await NL.saveOfficeLanguage(B, MGR, 'ar')).code, 'NO_SECOND_LANGUAGE');
  assert.equal(db.user_office_languages.length, 0);
  reads = [];
  assert.deepEqual(await NL.businessLanguages(B), { second: null, businessDefault: 'en' });
  assert.deepEqual(reads, ['feature_flags'], 'no settings read while the switch is off');
});
await ok('migration 217: its own table (a users column would fire the staff sync triggers), RLS on, recorded', () => {
  const m = read('migrations/217_user_office_languages.sql');
  assert.match(m, /CREATE TABLE IF NOT EXISTS public\.user_office_languages/);
  assert.match(m, /user_id\s+uuid\s+PRIMARY KEY REFERENCES public\.users\(id\) ON DELETE CASCADE/);
  assert.match(m, /ALTER TABLE public\.user_office_languages ENABLE ROW LEVEL SECURITY/);
  assert.match(m, /'217_user_office_languages'/);
  assert.match(read('apps/server/src/lib/noticeLanguage.ts'), /OFFICE_LANGUAGES_TABLE = 'user_office_languages'/);
});
await ok('the route: /api/me/office-language, signed in, for the person themself', () => {
  const idx = read('apps/server/src/routes/index.ts');
  assert.match(idx, /import officeLanguageRoutes\s+from '\.\/officeLanguage'/);
  assert.match(idx, /router\.use\('\/me\/office-language', officeLanguageRoutes\)/);
  const r = read('apps/server/src/routes/officeLanguage.ts');
  assert.match(r, /router\.use\(requireAuth\)/); assert.match(r, /saveOfficeLanguage\(req\.businessId, person, req\.body\?\.language\)/);
  assert.ok(!/req\.params\.id|req\.body\?\.user_id/.test(r), 'never someone else\'s');
});
await ok('the tap: I18nProvider calls onChoose and starts in the remembered choice', () => {
  const ui = read('packages/ui/src/i18n.tsx');
  assert.match(ui, /onChoose\?: \(lang: string\) => void/); assert.match(ui, /remembered\?: string \| null/);
  assert.match(ui, /activeLanguage\(choice \?\? remembered/);
});
await ok('the dashboard sends the tap (office only); the web POS never does', () => {
  const lp = read('apps/dashboard/src/context/LanguageProviders.tsx');
  const office = lp.slice(lp.indexOf('function DashboardLanguages'), lp.indexOf('function PosLanguages'));
  const pos = lp.slice(lp.indexOf('function PosLanguages'));
  assert.match(office, /onChoose=\{saveOfficeLanguage\}/); assert.match(office, /remembered=\{remembered\}/);
  assert.match(lp, /api\.put\('\/api\/me\/office-language', \{ language \}\)/);
  assert.ok(!/onChoose|office-language/.test(pos.slice(0, pos.indexOf('\n}\n') + 1)), 'the POS provider saves nothing');
});
await ok('the desktop manager screens send the tap over IPC; the POS screens never do', () => {
  const tl = read('apps/desktop/src/renderer/components/TillLanguages.tsx');
  assert.match(tl, /<I18nProvider surface="office"[^>]*onChoose=\{tellCloud\}/);
  const posP = tl.match(/<I18nProvider surface="pos"[^>]*>/)?.[0] ?? '';
  assert.ok(posP && !/onChoose/.test(posP));
  assert.match(read('apps/desktop/src/main/ipcSchemas.ts'), /'manage:setOfficeLanguage':\s+\{ kind: 'string', min: 2 \}/);
  assert.match(read('apps/desktop/src/main/ipc/branchSettings.ts'), /manageFetch\('\/api\/me\/office-language', 'PUT'/);
});

// ── L: whose language ─────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nL. each recipient in their own language\n');
await ok('one email per language: the manager chose Arabic; the owner and a scheduler address read the business\'s (English)', async () => {
  reset(); db.user_office_languages.push({ user_id: MGR, business_id: B, language: 'ar' });
  SENT = [];
  const n = await NL.sendInLanguages(B, ['owner@biz.test', 'MGR@biz.test', 'books@else.test'], (lang) => ({ subject: `s-${lang}`, html: lang }));
  assert.equal(n, 2);
  assert.deepEqual(SENT.map((m) => [m.subject, m.to]), [['s-en', 'owner@biz.test, books@else.test'], ['s-ar', 'MGR@biz.test']]);
});
await ok('the owner by their sign-in address: their own choice; the business defaulting to Arabic: everyone else Arabic', async () => {
  reset(true, 'ar', 'second'); db.user_office_languages.push({ user_id: OWN, business_id: B, language: 'en' });
  db.users[0].email = null;   // the owner's address is only on the sign-in account
  const m = await NL.languagesOfEmails(B, ['owner@biz.test', 'cash@biz.test', 'x@else.test']);
  assert.deepEqual([...m], [['owner@biz.test', 'en'], ['cash@biz.test', 'ar'], ['x@else.test', 'ar']]);
  assert.deepEqual(await NL.ownerLanguage(B), { userId: OWN, lang: 'en' });
});
await ok('the switch off: one English email to all, and no person read', async () => {
  reset(false); db.user_office_languages.push({ user_id: MGR, business_id: B, language: 'ar' });
  SENT = []; reads = [];
  await NL.sendInLanguages(B, ['owner@biz.test', 'mgr@biz.test'], (lang) => ({ subject: lang, html: '' }));
  assert.deepEqual(SENT.map((m) => [m.subject, m.to]), [['en', 'owner@biz.test, mgr@biz.test']]);
  assert.ok(!reads.includes('users') && !reads.includes('user_office_languages'), reads.join(','));
});
await ok('a stored language the business no longer uses reads as the business\'s', async () => {
  reset(true, 'sw'); db.user_office_languages.push({ user_id: MGR, business_id: B, language: 'ar' });
  assert.equal(await NL.languageOfUser(B, MGR), 'en');
  assert.equal(await NL.readOfficeLanguage(B, MGR), null);
});
await ok('the senders go through sendInLanguages (one email per language) — no client email sent to all in English', () => {
  for (const f of ['apps/server/src/jobs/ownerAlerts.ts', 'apps/server/src/jobs/dailySummary.ts', 'apps/server/src/jobs/lowStockChecker.ts', 'apps/server/src/jobs/monthlyPack.ts']) {
    const s = read(f);
    assert.match(s, /sendInLanguages\(/, f); assert.ok(!/\bsendEmail\(/.test(s.replace(/\/\/.*|\*.*sendEmail/g, '')), `${f} still sends one email`);
  }
  assert.match(read('apps/server/src/jobs/cloudPlanReminders.ts'), /await ownerLanguageOf\(businessId\)/);
  assert.match(read('apps/server/src/lib/passwordReset.ts'), /languageOfEmailAnywhere\(acct\.email\)/);
  assert.match(read('apps/server/src/lib/loginOtp.ts'), /s\.kind === 'user' \? await languageOfEmailAnywhere\(s\.email\) : 'en'/);
});
await ok('the in-app notices: owner notices in the owner\'s language, addressed to their users row (A631); branch-wide ones in the business\'s', () => {
  const on = read('apps/server/src/lib/ownerNotice.ts');
  assert.match(on, /const ownerUid = await resolveOwnerUserId\(businessId\)/); assert.match(on, /say\(wordsIn\(NOTICE_IN_APP_WORDS, lang\)\)/);
  assert.match(read('apps/server/src/lib/changeApply.ts'), /say\(wordsIn\(NOTICE_IN_APP_WORDS, lang\)\)/);
  assert.match(read('apps/server/src/routes/branches.ts'), /w\('mpesaTitle', \{ branch: branchName \}\)/);
  const ls = read('apps/server/src/jobs/lowStockChecker.ts');
  assert.match(ls, /wordsIn\(NOTICE_STOCK_WORDS, businessLanguage\(langs\)\)/); assert.match(ls, /user_id:\s+null/);
  for (const f of ['apps/server/src/routes/auth.ts', 'apps/server/src/routes/devices.ts']) assert.match(read(f), /wordsIn\(NOTICE_IN_APP_WORDS, businessLanguage\(await businessLanguages\(/, f);
});

// ── E: the emails ─────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nE. the emails\n');
const OE = require(path.join(DIST, 'jobs/ownerEmails.js'));
const DS = require(path.join(DIST, 'jobs/dailySummary.js'));
const CP = require(path.join(DIST, 'lib/cloudPlanEmail.js'));
const LS = require(path.join(DIST, 'jobs/lowStockChecker.js'));
const MP = require(path.join(DIST, 'jobs/monthlyPack.js'));
const AE = require(path.join(DIST, 'lib/accountEmails.js'));
const AL = require(path.join(DIST, 'lib/accountLockNotice.js'));
const at = '2026-12-24T18:05:00Z';
const stale = (lang) => OE.notSyncingAlertEmail({ businessName: 'Mama Grill', branchName: 'West', till: 'T1', kind: 'stale', hours: 30, lastSyncAt: at, lang });
const summary = (lang) => DS.buildSummaryEmail({ businessName: 'Mama Grill', currency: 'KES', totalOrders: 3, totalRevenue: 900, totalVat: 90, voidedCount: 1,
  topProducts: [{ name: 'Chips', revenue: 300, qty: 3 }], staffRows: [{ name: 'Amina', orders: 3, revenue: 900 }], lowStockItems: [], dateLabel: 'x', lang });
const invoice = (lang) => CP.invoiceEmailHtml({ businessName: 'Mama Grill', invoiceNumber: 'INV-7', periodStart: '2026-12-01T00:00:00Z', periodEnd: '2026-12-31T00:00:00Z', amount: 3000, currency: 'KES', period: 'monthly' }, lang);

await ok('English exactly as before (no lang/dir attributes; the words pinned)', () => {
  const e = stale('en');
  assert.match(e.html, /<html>\n/); assert.ok(!/dir="rtl"|lang="/.test(e.html));
  assert.match(e.html, /POS not syncing/);
  const s = summary('en');
  assert.match(s, /Here's how Mama Grill performed today\./); assert.match(s, /Sent by ZapTill · Mama Grill · Choose what this email includes in Settings › Report Scheduler\./);
  assert.match(s, /text-align:right;font-weight:600;">KES 900\.00/);
  const i = invoice('en');
  assert.equal(i.subject, 'ZapTill invoice INV-7 — Mama Grill');
  assert.match(i.html, /Sent by ZapTill · Mama Grill · This is your ZapTill cloud invoice\./);
  assert.match(CP.priceLine({ amount: 3000, currency: 'KES', period: 'monthly' }), /^KES 3,000 for one month \(month on month\)$/);
  assert.equal(AE.accountCodeEmail('code', '123456', 'Amina', 10).subject, 'ZapTill sign-in code: 123456');
});
await ok('Arabic right to left: <html lang="ar" dir="rtl">, columns mirrored, Arabic words, Western digits', () => {
  for (const html of [stale('ar').html, summary('ar'), invoice('ar').html, LS.buildLowStockEmail({ businessName: 'B', productName: 'Milk', quantity: 1, threshold: 5, lang: 'ar' }),
    CP.branchInvoiceEmailHtml({ invoiceNumber: 'INV-8', issuedAt: at, currency: 'KES', business: { name: 'B', ownerName: null, phone: null, email: null }, periodStart: at, periodEnd: null, period: 'monthly', branches: [{ branch: 'West', cloud: 3000 }], seller: CP.SAMPLE_SELLER }, 'ar').html]) {
    assert.match(html, /<html lang="ar" dir="rtl">/);
    assert.match(html, /[\u0600-\u06FF]{3}/, 'Arabic words');
  }
  assert.match(summary('ar'), /text-align:left;font-weight:600;">KES 900\.00/, 'the figures column on the other side');
  assert.match(MP.monthlyPackHtml('B', '2026-11', 'KES', [], 'ar'), /^<div lang="ar" dir="rtl"/);
  assert.match(AE.accountCodeEmail('reset', '123456', null, 15, 'ar').html, /<div lang="ar" dir="rtl"[\s\S]*<p dir="ltr"[^>]*>123456<\/p>/);
  assert.ok(!/[\u0660-\u0669]/.test(CP.planDate('2026-12-24T08:00:00Z', 'ar')), 'no Arabic-Indic digits');
});
await ok('Kiswahili in its words; names typed by people escaped in every language', () => {
  const i = invoice('sw');
  assert.equal(i.subject, 'Ankara ya ZapTill INV-7 — Mama Grill');
  assert.match(i.html, /<html lang="sw" dir="ltr">/);
  const x = OE.notSyncingAlertEmail({ businessName: '<img src=x>', branchName: 'W"', till: '<b>T</b>', kind: 'refused', hours: null, lastSyncAt: null, lang: 'sw' });
  assert.ok(!/<img src=x>|<b>T<\/b>/.test(x.html)); assert.match(x.html, /&lt;b&gt;T&lt;\/b&gt;/);
});
await ok('the sign-in pause notice: the place and the zone in the account\'s language', () => {
  const en = AL.lockNoticeEmail({ name: 'Wanjiru', where: 'the web dashboard', minutes: 15, when: '24 Dec 2026, 21:05', zone: 'Africa/Nairobi', ip: '41.90.1.2' });
  assert.match(en.html, /on the web dashboard, so signing in with it is paused for 15 minutes \(24 Dec 2026, 21:05, East Africa time, from address 41\.90\.1\.2\)/);
  const sw = AL.lockNoticeEmail({ name: 'Wanjiru', where: 'the web POS', minutes: 15, when: 'x', zone: 'Africa/Kigali', ip: null, lang: 'sw' });
  assert.ok(!/the web POS|Kigali time/.test(sw.html), sw.html);
  assert.equal(AL.zoneLabel('Africa/Nairobi'), 'East Africa time');
});
await ok('ZapTill\'s own billing notice stays English; an invoice row stores English items', () => {
  const t = CP.adminNoticeText({ businessName: 'B', milestone: 'locked', dueAt: at, lockAt: null, unpaidDays: 7, lockInDays: 0, amount: 3000, currency: 'KES', period: 'monthly', ownerEmail: null });
  assert.match(t.subject, /^\[ZapTill billing\] B — locked/);
  const bill = CP.branchInvoiceEmailHtml({ invoiceNumber: 'I', issuedAt: at, currency: 'KES', business: { name: 'B', ownerName: null, phone: null, email: null }, periodStart: at, periodEnd: null, period: 'monthly',
    branches: [{ branch: 'West', cloud: 3000, premium: [{ name: 'Analytics', price: 1000 }] }], seller: CP.SAMPLE_SELLER }, 'sw');
  assert.deepEqual(bill.items.map((i) => i.description), ['Cloud', 'Analytics']);   // stored
  assert.match(bill.html, /<div style="font-weight:600;">Wingu<\/div>/);                // said in Kiswahili
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
