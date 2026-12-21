// The business's names — in the second language, and the order they show in (client and owner, 2026-12-21).
//
// A client's menu and logo carry their name in Arabic above the English one ("اليمن للمندي" over "AL YEMEN AL MANDI"). The
// owner, under Settings › Branding, types that name and picks how the names show: "{language} above English" (default),
// "English above {language}", "English only", "{language} only", "Logo only". ONE order for every screen and the printed
// receipt (owner: "They should share the name order"); @zaptill/core/languages businessNameLines decides each place.
// The second language itself is set by ZapTill in the admin portal ("i will configure them on the admin portal not owners
// portal"), never by the owner.
//
//   node tests/business-names.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-21):
//   - businessNameLines: 'english_first' returning [other, en]          → "the five orders" fails
//   - businessNameLines: logo_only ignoring hasLogo                      → "Logo only never leaves the business unnamed" fails
//   - render.ts: the english line printed with typedCentred              → "the receipt prints the names in order" fails
//   - business.ts: the SECOND_LANGUAGE_KEY refusal removed               → "the owner cannot set the second language" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore, loadTs } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const L = await loadCore('languages.ts');
const P = await loadTs('shared/printing/src/index.ts');

const AR = 'اليمن للمندي';
const EN = 'AL YEMEN AL MANDI';
const lines = (order, extra = {}) => L.businessNameLines({ order, english: EN, second: 'ar', shown: AR, hasLogo: false, ...extra })
  .map((n) => (n.english ? 'en' : n.lang));

await ok('the cloud keeps a cleaned name (\'\' = none) and refuses one too long', () => {
  assert.equal(L.BUSINESS_NAME_SECOND_KEY, 'business_name_second');
  assert.ok(L.BUSINESS_NAME_SECOND_KEY.startsWith('business_'), 'the look topic carries it to every POS (sync_setting_topic)');
  assert.equal(L.businessNameSecondSettingValue(`  ${AR}\n `), AR);
  assert.equal(L.businessNameSecondSettingValue(''), '');
  assert.equal(L.businessNameSecondSettingValue('x'.repeat(121)), null);
  assert.equal(L.businessNameSecondIn(null, AR), null, 'languages off: no second name');
});

await ok('the order: five choices, the second language above English by default, garbage read as the default', () => {
  assert.equal(L.BUSINESS_NAME_ORDER_KEY, 'business_name_order');
  assert.ok(L.BUSINESS_NAME_ORDER_KEY.startsWith('business_'), 'the look topic carries it to every POS');
  assert.deepEqual([...L.BUSINESS_NAME_ORDERS], ['second_first', 'english_first', 'english_only', 'second_only', 'logo_only']);
  assert.equal(L.businessNameOrderSettingValue(''), 'second_first');
  assert.equal(L.businessNameOrderSettingValue('english_first'), 'english_first');
  assert.equal(L.businessNameOrderSettingValue('upside_down'), null, 'the cloud refuses an unknown order');
  assert.equal(L.businessNameOrderOf('upside_down'), 'second_first', 'a reader falls back to the default');
});

await ok('the five orders', () => {
  assert.deepEqual(lines('second_first'), ['ar', 'en']);
  assert.deepEqual(lines('english_first'), ['en', 'ar']);
  assert.deepEqual(lines('english_only'), ['en']);
  assert.deepEqual(lines('second_only'), ['ar']);
  assert.deepEqual(lines('logo_only', { hasLogo: true }), []);
  const [ar] = L.businessNameLines({ order: 'second_only', english: EN, second: 'ar', shown: AR, hasLogo: false });
  assert.deepEqual(ar, { text: AR, lang: 'ar', dir: 'rtl', english: false });
});

await ok('Logo only never leaves the business unnamed; no second name = the English name', () => {
  assert.deepEqual(lines('logo_only', { hasLogo: false }), ['ar', 'en'], 'no logo shows here: both names');
  assert.deepEqual(lines('second_only', { shown: null }), ['en'], 'no name typed: English');
  assert.deepEqual(lines('second_first', { second: null }), ['en'], 'languages off: English');
  assert.deepEqual(lines('logo_only', { second: null, hasLogo: true }), [], 'logo only works with languages off too');
});

const receipt = (business) => P.renderTicket({ order: P.sampleOrder, business, station: P.receiptPreset('receipt', 'POS', 80) });
const nameLines = (order, hasLogo = false) => L.businessNameLines({ order, english: P.sampleBusiness.name, second: 'ar', shown: AR, hasLogo });
const at = (doc) => ({
  ar: doc.blocks.findIndex((b) => b.kind === 'script' && b.parts.some((p) => p.text === AR)),
  en: doc.blocks.findIndex((b) => b.kind === 'text' && b.text.trim() === P.sampleBusiness.name),
});

await ok('the receipt prints the names in order — Arabic drawn, English as printer text', () => {
  const a = at(receipt({ ...P.sampleBusiness, nameLines: nameLines('second_first') }));
  assert.ok(a.ar >= 0 && a.en > a.ar, 'Arabic above English');
  const b = at(receipt({ ...P.sampleBusiness, nameLines: nameLines('english_first') }));
  assert.ok(b.en >= 0 && b.ar > b.en, 'English above Arabic');
  const c = at(receipt({ ...P.sampleBusiness, nameLines: nameLines('english_only') }));
  assert.ok(c.en >= 0 && c.ar === -1);
  const d = at(receipt({ ...P.sampleBusiness, nameLines: [] }));
  assert.ok(d.en === -1 && d.ar === -1, 'Logo only: no name');
});

await ok('Arabic beside English prints nothing undrawn; Arabic alone falls back to the English name', () => {
  const both = receipt({ ...P.sampleBusiness, nameLines: nameLines('second_first') });
  assert.equal(both.blocks[at(both).ar].fallback, null);
  const alone = receipt({ ...P.sampleBusiness, nameLines: nameLines('second_only') });
  assert.equal(alone.blocks[at(alone).ar].fallback.trim(), P.sampleBusiness.name, 'the web and Android printers still name the business');
});

await ok('no names given = the receipt exactly as before', () => {
  const a = P.toEscPos(receipt(P.sampleBusiness));
  const b = P.toEscPos(receipt({ ...P.sampleBusiness, nameLines: [{ text: P.sampleBusiness.name, lang: 'en', dir: 'ltr', english: true }] }));
  assert.deepEqual(Buffer.from(a), Buffer.from(b));
});

await ok('the owner cannot set the second language; the admin portal does (with the menu-names question)', () => {
  const biz = read('apps/server/src/routes/business.ts');
  assert.match(biz, /if \(key === SECOND_LANGUAGE_KEY\) \{\s*res\.status\(403\)\.json\(\{ error: 'ZapTill support sets the second language[^}]*code: 'ADMIN_SETS' \}\);/);
  assert.match(biz, /key === BUSINESS_NAME_ORDER_KEY \? businessNameOrderSettingValue\(value\)/);
  const admin = read('apps/server/src/routes/admin.ts');
  assert.match(admin, /router\.get\('\/clients\/:id\/languages', requireAdmin/);
  assert.match(admin, /router\.put\('\/clients\/:id\/second-language', requireAdmin/);
  assert.match(admin, /action: 'languages\.second'/, 'audited');
  const lib = read('apps/server/src/lib/secondLanguage.ts');
  assert.match(lib, /code: 'MENU_NAMES_OTHER_LANGUAGE', count, language: namesLanguage/);
  assert.match(lib, /if \(!clearMenuNames\) \{/);
  const portal = read('apps/admin/src/AdminPortal.tsx');
  assert.match(portal, /data-testid="language-second-select"/);
  assert.match(portal, /e\?\.code === "MENU_NAMES_OTHER_LANGUAGE"/);
  const owner = read('apps/dashboard/src/pages/settings/LanguagesSection.tsx');
  assert.doesNotMatch(owner, /<select id="second-language"/, 'shown, not chosen');
  assert.doesNotMatch(owner, /SECOND_LANGUAGE_KEY, v/);
});

await ok('every POS gets the order: /api/pos/init, the desktop (offline and relayed), the web cache, the sign-in address', () => {
  assert.match(read('apps/server/src/routes/pos.ts'), /businessNameOrder: businessNameOrderOf\(receiptText\[BUSINESS_NAME_ORDER_KEY\]\),/);
  const dc = read('apps/desktop/src/main/deviceConfig.ts');
  assert.match(dc, /putState\(BUSINESS_NAME_ORDER_STATE_KEY, businessNameOrderOf\(c\.businessNameOrder\)\)/);
  assert.match(dc, /businessNameOrder: businessNameOrderOf\(getState\(BUSINESS_NAME_ORDER_STATE_KEY\)\)/);
  assert.match(read('apps/desktop/src/main/syncEngine.ts'), /businessNameOrder: c\.businessNameOrder/);
  const rb = read('apps/desktop/src/main/referenceBundle.ts');
  assert.match(rb, /businessNameOrder: rows\.config\.businessNameOrder \?\? null/);
  assert.match(rb, /key = 'business_name_order'/);
  assert.match(rb, /businessNameOrder: typeof pi\.businessNameOrder === 'string'/);
  assert.match(read('apps/dashboard/src/lib/posLanguageCache.ts'), /businessNameOrder: businessNameOrderOf\(init\.businessNameOrder\)/);
  const tenant = read('apps/server/src/routes/tenant.ts');
  assert.match(tenant, /const names = businessNameLines\(\{/);
  assert.match(tenant, /hasLogo: !!logo/);
});

await ok('the screens and the receipts all use businessNameLines (one rule)', () => {
  const pin = read('apps/desktop/src/renderer/pages/PinPage.tsx');
  assert.match(pin, /businessNameLines\(\{ order: names\.order, english: businessName, second: names\.second, shown: names\.shown, hasLogo: !!shownLogo \}\)/);
  assert.match(pin, /nameLines\.map\(/);
  assert.doesNotMatch(pin, /\{businessName\}<\/div>/, 'no fixed English line');
  const shared = read('apps/desktop/src/main/ipc/shared.ts');
  assert.match(shared, /nameLines: +receiptNameLines\(sess\?\.business_name \?\? '', !!receiptLogo\)/);
  assert.match(shared, /logoRaster: +receiptLogo,/);
  assert.match(read('apps/desktop/src/main/print/printWorker.ts'), /receiptNameLines\(shownName, false\)/);
  for (const f of ['apps/dashboard/src/lib/printRouted.ts', 'apps/dashboard/src/lib/reprintReceipt.ts', 'apps/dashboard/src/pages/pos/PaymentModal.tsx']) {
    assert.match(read(f), /nameLines: webReceiptNameLines/, f);
  }
  assert.match(read('apps/dashboard/src/lib/buildReceiptOrder.ts'), /nameLines: +extra\.nameLines\?\.\(b\.name, !!extra\.logoRaster\)/);
  assert.match(read('apps/dashboard/src/components/TenantBrand.tsx'), /const lines = nameLines \?\? tenant\.names \?\? \[/);
  assert.match(read('apps/dashboard/src/pages/pos/POSLoginScreen.tsx'), /nameLines\.map\(/);
  assert.match(read('apps/dashboard/src/pages/pos/ReceiptView.tsx'), /nameLines\.map\(/);
  assert.match(read('shared/printing/src/render.ts'), /if \(n\.english\) d\.line\(center\(cols, n\.text\), \{ bold: true \}\);/);
});

await ok('Settings › Branding: the name and the order, its words in every language', () => {
  const s = read('apps/dashboard/src/pages/settings/BusinessNamesSection.tsx');
  assert.match(s, /if \(!ready \|\| !second\) return null;/, 'only with a second language');
  assert.match(s, /save\(BUSINESS_NAME_SECOND_KEY, v\)/);
  assert.match(s, /save\(BUSINESS_NAME_ORDER_KEY, next\)/);
  assert.match(s, /businessNameLines\(\{ order, english: bizName, second, shown, hasLogo: !!logoSrc \}\)/, 'the preview is what the POS shows');
  assert.match(read('apps/dashboard/src/pages/settings/BrandingTab.tsx'), /<BusinessNamesSection logoSrc=\{logoSrc\} bizName=\{bizName\} \/>/);
  for (const lang of ['en', 'ar', 'sw']) {
    const m = read(`packages/core/src/messages/${lang}.ts`);
    for (const o of L.BUSINESS_NAME_ORDERS) assert.match(m, new RegExp(`'lang\\.names\\.order\\.${o}': '`), `${lang} ${o}`);
    assert.match(m, /'lang\.settings\.secondBySupport':/, lang);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
