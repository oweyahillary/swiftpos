// Multilingual — round 2 (docs/SCOPE-MULTILINGUAL.md §8), agreed with the owner 2026-12-20.
//
//   R2.1  the menu upload's second-language columns are named after the business's own language (name_arabic …,
//         a neutral name_second too); a column for another language is refused with a clear message.
//   R2.2  a menu's second names are always in the business's CURRENT second language: a change of language while
//         names exist asks the owner first, and clears them only once confirmed (migration 216).
//   R2.3  the language follows the CASHIER ("its the cashier today he might want english tomorrow"): each cashier's
//         last tap is remembered on the POS; the POS's own last tap before anyone signs in. No set-up by anyone.
//   R2.4  menus ("Food", "Drinks") get a second name too (migration 216), on both POS and the Android Shop POS.
//
//   node tests/i18n-round2.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-21):
//   - mapSecondNameColumns accepting any language (drop the `lang !== second` check) → "a column for another language" fails
//   - secondLanguageChangeNeedsClear returning false for "none" → kept; returning count > 0 only → "same language" fails
//   - useLanguagePerson removed from POSAuthProvider                     → "both POS name the signed-in cashier" fails
//   - menus dropped from localDb's name_second list                       → "menus reach the desktop" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const I = await loadCore('menuImportNames.ts');
const L = await loadCore('languages.ts');
const M = await loadCore('menuFilter.ts');

console.log('\nR2.1 — the upload\'s language columns\n');

await ok('columns named after the business\'s language become the neutral keys the cloud reads', () => {
  const r = I.mapSecondNameColumns([{ name: 'Soda', name_arabic: 'مشروب غازي', category: 'Drinks', category_arabic: 'مشروبات', menu: 'Drinks', menu_ar: 'مشروبات' }], 'ar');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows[0], { name: 'Soda', name_second: 'مشروب غازي', category: 'Drinks', category_second: 'مشروبات', menu: 'Drinks', menu_second: 'مشروبات' });
  const u = I.mapSecondNameColumns([{ product: 'Soda', group: 'Size', group_swahili: 'Ukubwa', option: 'Large', option_kiswahili: 'Kubwa' }], 'sw');
  assert.deepEqual(u.errors, []);
  assert.equal(u.rows[0].group_second, 'Ukubwa');
  assert.equal(u.rows[0].option_second, 'Kubwa');
});

await ok('a column for another language is refused, by name (never loaded as the wrong language)', () => {
  const fr = I.mapSecondNameColumns([{ name: 'Soda', name_french: 'Soda' }], 'ar');
  assert.equal(fr.errors.length, 1);
  assert.match(fr.errors[0], /second language is Arabic, not French\. Use "name_arabic"/);
  const sw = I.mapSecondNameColumns([{ name: 'Soda', name_kiswahili: 'Soda' }], 'ar');
  assert.match(sw.errors[0], /not Kiswahili/);
  assert.match(I.mapSecondNameColumns([{ name_english: 'x' }], 'ar').errors[0], /English names go in the "name" column/);
  assert.match(I.mapSecondNameColumns([{ name_arabic: 'x' }], null).errors[0], /no second language switched on/);
  assert.match(I.mapSecondNameColumns([{ name_second: 'x' }], null).errors[0], /no second language switched on/);
});

await ok('ordinary columns are left alone (category_name, menu_id, unit_label …)', () => {
  const r = I.mapSecondNameColumns([{ name: 'x', category_name: 'Drinks', menu_id: 'm1', unit_label: 'pc', name_second: 'س' }], 'ar');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows[0], { name: 'x', category_name: 'Drinks', menu_id: 'm1', unit_label: 'pc', name_second: 'س' });
});

await ok('a cell: blank leaves the name alone, DELETE clears it, text is cleaned', () => {
  assert.equal(I.secondNameCell(''), undefined);
  assert.equal(I.secondNameCell('   '), undefined);
  assert.equal(I.secondNameCell(undefined), undefined);
  assert.equal(I.secondNameCell('delete'), null);
  assert.equal(I.secondNameCell('  برغر   دجاج '), 'برغر دجاج');
  assert.equal(I.languageColumn('name', 'ar'), 'name_arabic');
  assert.equal(I.languageColumn('option', 'sw'), 'option_kiswahili');
});

await ok('the upload screen maps the columns and the template names them for the business', () => {
  const u = read('apps/dashboard/src/pages/products/MenuUpload.tsx');
  assert.match(u, /mapSecondNameColumns\(out\[t\], second\)/);
  assert.match(u, /languageColumn\('name', second\), languageColumn\('category', second\), languageColumn\('menu', second\)/);
  assert.match(u, /languageColumn\('group', second\), languageColumn\('option', second\)/);
});

await ok('the cloud stores them with the editors\' rule (switch on; blank = leave; options keep theirs on a re-upload)', () => {
  const p = read('apps/server/src/routes/products.ts');
  assert.match(p, /importSecondNameValues\(req\.businessId, rows\.map\(\(r: Record<string, unknown>\) => r\?\.\[key\]\)\)/);
  assert.match(p, /\['product', 'name_second'\], \['category', 'category_second'\], \['menu', 'menu_second'\]/);
  assert.match(p, /from\('categories'\)\.update\(\{ name_second: v \}\)/);
  assert.match(p, /from\('menus'\)\.update\(\{ name_second: v \}\)/);
  const v = read('apps/server/src/routes/variants.ts');
  assert.match(v, /importSecondNameValues\(req\.businessId, groups\.map\(\(g\) => g\.second\)\)/);
  assert.match(v, /kept\.get\(importKey\(o\.name\)\)/);
  assert.match(read('apps/server/src/lib/menuSecondNames.ts'), /export async function importSecondNameValues/);
});

console.log('\nR2.2 — names always in the current second language\n');

await ok('a change to another language while names exist asks first; "none" and the same language never do', () => {
  assert.equal(L.secondLanguageChangeNeedsClear('sw', 'ar', 12), true);
  assert.equal(L.secondLanguageChangeNeedsClear('sw', null, 3), true);    // names of unknown language: asked too
  assert.equal(L.secondLanguageChangeNeedsClear('ar', 'ar', 12), false);
  assert.equal(L.secondLanguageChangeNeedsClear('', 'ar', 12), false);    // none: kept for later
  assert.equal(L.secondLanguageChangeNeedsClear('sw', 'ar', 0), false);
});

// Owner, 2026-12-21: the second language is set by ZapTill in the admin portal — the question moved there with it.
await ok('the cloud answers 409 MENU_NAMES_OTHER_LANGUAGE and clears only on clear_menu_names', () => {
  const b = read('apps/server/src/lib/secondLanguage.ts');
  assert.match(b, /secondLanguageChangeNeedsClear\(clean, namesLanguage, count\)/);
  assert.match(b, /code: 'MENU_NAMES_OTHER_LANGUAGE', count, language: namesLanguage/);
  assert.match(b, /if \(!clearMenuNames\) \{/);
  assert.match(b, /cleared = await clearMenuSecondNames\(businessId\)/);
  assert.match(b, /await putSetting\(businessId, MENU_NAMES_LANGUAGE_KEY, clean\)/);
  assert.match(read('apps/server/src/routes/business.ts'), /String\(key\) === MENU_NAMES_LANGUAGE_KEY\) \{/);   // kept by the cloud, never written by a client
  assert.match(read('apps/server/src/routes/admin.ts'), /setSecondLanguage\(id, value \?\? '', clear_menu_names === true\)/);
});

await ok('ZapTill support is asked in the admin portal before anything is removed', () => {
  const s = read('apps/admin/src/AdminPortal.tsx');
  assert.match(s, /e\?\.code === "MENU_NAMES_OTHER_LANGUAGE"/);
  assert.match(s, /if \(!ok\) return;\s*try \{\s*const r = await put\(true\);/);
});

await ok('migration 216: menus.name_second, and the count / clear functions over all seven tables', () => {
  const m = read('migrations/216_menu_names_language.sql');
  assert.match(m, /ALTER TABLE public\.menus ADD COLUMN IF NOT EXISTS name_second text/);
  assert.match(m, /CREATE OR REPLACE FUNCTION public\.count_menu_second_names\(p_business uuid\)/);
  assert.match(m, /CREATE OR REPLACE FUNCTION public\.clear_menu_second_names\(p_business uuid\)/);
  for (const t of ['menus', 'categories', 'products', 'variant_groups', 'variant_options', 'modifier_groups', 'modifier_options']) {
    assert.match(m, new RegExp(`UPDATE public\\.${t}\\b`), `clear covers ${t}`);
  }
});

console.log('\nR2.3 — the language follows the cashier\n');

await ok('the provider remembers each person\'s own tap, the POS\'s last tap as the fallback', () => {
  const u = read('packages/ui/src/i18n.tsx');
  assert.match(u, /export function useLanguagePerson\(person: string \| null \| undefined\): void/);
  assert.match(u, /return \(person \? read\(person\) : null\) \?\? read\(null\);/);
  assert.match(u, /if \(who\) writeChoice\(surface, who, chosen\);/);
  assert.match(u, /if \(onPos\) writeChoice\('pos', null, chosen\);/);
});

await ok('both POS (and the Android Shop POS) name the signed-in cashier; nobody sets anything up', () => {
  assert.match(read('apps/desktop/src/renderer/App.tsx'), /useLanguagePerson\(staff\?\.staff\?\.id \?\? null\)/);
  assert.match(read('apps/dashboard/src/context/POSAuthContext.tsx'), /useLanguagePerson\(session\?\.staffId \?\? null\)/);
  assert.match(read('apps/dashboard/src/shopPos/ShopPosScreens.tsx'), /<PosLanguages>\s*<POSAuthProvider>/);
  assert.doesNotMatch(read('apps/desktop/src/renderer/components/TillLanguages.tsx'), /person=\{null\}/);
});

console.log('\nR2.4 — menus in the second language\n');

await ok('the menu bar, its "All …" and the panel\'s headings read the menu\'s second name', () => {
  const tabs = M.menuTabs([{ id: 'm1', name: 'Food', name_second: 'طعام' }], [{ id: 'c1', menu_id: 'm1' }, { id: 'c2', menu_id: null }]);
  const food = tabs.find((t) => t.id === 'm1');
  assert.equal(food.name_second, 'طعام');
  const nameOf = (t) => t.name_second || t.name;
  assert.equal(M.menuBarLabel(food, { nameOf }), 'طعام');
  assert.equal(M.menuBarLabel(tabs.find((t) => t.id === M.OTHER_MENU), { other: 'أخرى', nameOf }), 'أخرى');
  assert.equal(M.menuBarLabel(tabs[0], { all: 'الكل' }), 'الكل');
  assert.equal([food].map(M.menuBarLabel)[0], 'Food');   // .map hands over the index: still the name
  const p = read('packages/ui/src/CategoryPanel.tsx');
  assert.match(p, /menuBarLabel\(t, \{ all: w\('all'\), other: w\('other'\), nameOf \}\)/);
  assert.match(p, /menuBarLabel\(g\.menu, \{ other: w\('other'\), nameOf \}\)/);
});

await ok('the chosen menu\'s chip says it on both POS', () => {
  for (const f of ['apps/desktop/src/renderer/pages/POSPage.tsx', 'apps/dashboard/src/pages/pos/CashierScreen.tsx', 'apps/dashboard/src/pages/pos/MinimartPOS.tsx']) {
    assert.match(read(f), /menuBarLabel\(chosenMenuTab, \{ other: categoryWords\('other'\), nameOf \}\)/, f);
  }
});

await ok('menus reach the desktop: local column, whole pull, single change, branch server, the sale screen', () => {
  assert.match(read('apps/desktop/src/main/localDb.ts'), /'modifier_options', 'combo_items', 'menus'\]\) \{/);
  assert.match(read('apps/desktop/src/main/syncEngine.ts'), /INSERT OR REPLACE INTO menus \(id, name, name_second,/);
  assert.match(read('apps/server/src/lib/syncChanges.ts'), /name_second: r\.name_second \?\? null/);
  assert.match(read('apps/server/src/lib/menus.ts'), /read\('id, name, name_second, sort_order, active, color, icon, availability'\)/);
  assert.match(read('apps/desktop/src/main/referenceBundle.ts'), /SELECT id, name, name_second, sort_order, active, color, icon, availability FROM menus/);
  assert.match(read('apps/desktop/src/main/ipc/catalogue.ts'), /SELECT id, name, name_second, sort_order, color, icon, availability FROM menus/);
});

await ok('the menus editor and route take a second name (the editors\' rule)', () => {
  assert.match(read('apps/server/src/routes/menus.ts'), /const second = await nameSecondPatchOr\(res, req\.businessId, b\)/);
  const e = read('apps/dashboard/src/pages/products/MenusPage.tsx');
  assert.match(e, /secondNamePayload\(second, nameSecond\)/);
  assert.match(e, /secondNamePayload\(second, editSecond\)/);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
