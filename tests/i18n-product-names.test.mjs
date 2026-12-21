// Multilingual — phase 3, the menu's names in the business's second language (docs/SCOPE-MULTILINGUAL.md §5.4).
//
// Owner, 2026-12-20: "Can we translate menu items also on the receipt also". Each product (set meals and fuel grades are
// products), category, variant / add-on group and option takes an optional name_second, typed by the owner or their
// reviewer — never machine-translated. Empty = the English name, everywhere.
//
//   node tests/i18n-product-names.test.mjs        (needs packages/core and shared/printing built — ci-local builds both)
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-20):
//   - lineIn (render.ts) returns the line unchanged             → "an Arabic printout says the menu's Arabic names" fails
//   - glossNames prints even when the name is the English one   → "both: an untranslated item prints as English" fails
//   - secondField (routing.ts) drops the name                   → "toUnits carries the second names onto the units" fails
//   - SECOND_KEEP always takes excluded.name_second             → the syncEngine pin fails
//   - the combos router loses stripCostsUnlessAllowed           → "a combo read never sends cost prices" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadTs } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const require = createRequire(path.join(ROOT, 'apps/server/package.json'));
const P = await loadTs('shared/printing/src/index.ts');   // from source: CI's offline suites build no dist
const { printoutLanguages } = require('@zaptill/core/printoutLanguages');
const { CATALOGUES } = require('@zaptill/core/messages/all');
const N = require('@zaptill/core/itemNames');
const TC = require('@zaptill/core/tillChanges');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

// ── A sample order with part of its menu translated (Arabic) ──────────────────────────────────────────────────────
const AR = { combo: 'وجبة دجاج ٣ قطع', chicken: 'دجاج ٣ قطع', fries: 'بطاطس كبيرة', spicy: 'حار', soda: 'صودا ٥٠٠ مل' };
const translated = () => {
  const o = structuredClone(P.sampleOrder);
  o.soldAt = P.sampleOrder.soldAt;   // structuredClone keeps a Date, but be explicit
  const [combo, wings, soda] = o.lines;
  combo.nameSecond = AR.combo;
  combo.units[0].nameSecond = AR.chicken;
  combo.units[0].attributes[0].optionSecond = AR.spicy;
  combo.units[1].nameSecond = AR.fries;
  soda.nameSecond = AR.soda;
  // wings: not translated — it must print in English, whatever the language
  void wings;
  return o;
};
const langs = (modes, second = 'ar') => printoutLanguages({ receipt: 'en', kitchen: 'en', dispatch: 'en', ...modes }, second, CATALOGUES);
const station = (kind, mm = 80) => kind === 'receipt' ? P.receiptPreset('r', 'POS', mm)
  : kind === 'kitchen' ? P.kitchenPreset(P.SAMPLE_KITCHEN, 'Kitchen', mm) : P.dispatchPreset(P.SAMPLE_DISPATCH, 'Dispatch', mm);
const render = (kind, order, languages, mm) => P.renderTicket({ order, business: P.sampleBusiness, station: station(kind, mm), languages });
const bytes = (doc) => Buffer.from(P.toEscPos(doc, { cut: true })).toString('hex');
const scripts = (doc) => doc.blocks.filter((b) => b.kind === 'script');
const drawnText = (doc) => scripts(doc).flatMap((b) => b.parts.map((p) => p.text)).join('\n');
const texts = (doc) => doc.blocks.filter((b) => b.kind === 'text').map((b) => b.text);

// ── The rule ───────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('itemName: the second name when wanted and typed; English otherwise (blank, missing, or not wanted)', () => {
  assert.equal(N.itemName({ name: 'Tea', name_second: ' شاي ' }, true), 'شاي');
  assert.equal(N.itemName({ name: 'Tea', name_second: ' شاي ' }, false), 'Tea');
  assert.equal(N.itemName({ name: 'Tea', name_second: '   ' }, true), 'Tea');
  assert.equal(N.itemName({ name: 'Tea', name_second: null }, true), 'Tea');
  assert.equal(N.itemName({ name: 'Tea' }, true), 'Tea');
  assert.equal(N.secondNameOf({ name_second: '' }), null);
});
await ok('cleanNameSecond: spaces folded, empty → null, at most 120 characters, text only', () => {
  assert.equal(N.cleanNameSecond('  شاي   بالحليب '), 'شاي بالحليب');
  assert.equal(N.cleanNameSecond(''), null);
  assert.equal(N.cleanNameSecond(5), null);
  assert.equal(N.cleanNameSecond('x'.repeat(200)).length, N.NAME_SECOND_MAX);
});

// ── Printouts ──────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('English printouts are byte for byte the same with or without second names on the order', () => {
  for (const kind of ['receipt', 'kitchen', 'dispatch']) {
    const plain = bytes(render(kind, P.sampleOrder, undefined));
    assert.equal(bytes(render(kind, translated(), undefined)), plain, `${kind}: no languages`);
    assert.equal(bytes(render(kind, translated(), langs({}))), plain, `${kind}: English chosen`);
  }
});
await ok('an Arabic printout says the menu\'s Arabic names; an untranslated item stays English', () => {
  for (const kind of ['receipt', 'kitchen']) {
    const all = drawnText(render(kind, translated(), langs({ [kind]: 'second' })));
    assert.ok(all.includes(AR.combo) || all.includes(AR.combo.toUpperCase()), `${kind}: the combo's Arabic name`);
    if (kind === 'receipt') assert.ok(all.includes(AR.soda), 'the soda\'s Arabic name (a drink: never on the kitchen ticket)');
    assert.ok(!all.includes('3PC Chicken Combo') && !/3PC CHICKEN COMBO/.test(all), `${kind}: not its English name`);
    assert.ok(/Wings Combo 8PC|WINGS COMBO 8PC/.test(all), `${kind}: the untranslated item in English`);
  }
  const kitchen = drawnText(render('kitchen', translated(), langs({ kitchen: 'second' })));
  assert.ok(kitchen.includes(AR.chicken), 'a combo part\'s Arabic name');
  assert.ok(kitchen.includes(AR.spicy), 'a choice\'s Arabic name');
});
await ok('both: each translated item\'s Arabic name under its English row; an untranslated item prints as English', () => {
  const doc = render('receipt', translated(), langs({ receipt: 'both' }));
  const t = texts(doc).join('\n');
  assert.ok(/3PC Chicken Combo/.test(t), 'the English row');
  assert.ok(drawnText(doc).includes(AR.combo), 'its Arabic name drawn under it');
  // The untranslated menu's "both" receipt draws only ZapTill's own words, never a product line of its own.
  const untranslated = scripts(render('receipt', P.sampleOrder, langs({ receipt: 'both' }))).length;
  const withNames = scripts(doc).length;
  assert.ok(withNames > untranslated, 'translated names add rows');
  assert.ok(!drawnText(render('receipt', P.sampleOrder, langs({ receipt: 'both' }))).includes('Wings'), 'no English name drawn as a gloss');
});
await ok('Kiswahili names print as printer text', () => {
  const o = structuredClone(P.sampleOrder);
  o.soldAt = P.sampleOrder.soldAt;
  o.lines[2].nameSecond = 'Soda 500ml baridi';
  const doc = render('receipt', o, langs({ receipt: 'second' }, 'sw'));
  assert.equal(scripts(doc).length, 0);
  assert.ok(texts(doc).some((s) => s.includes('Soda 500ml baridi')));
});
await ok('toUnits carries the second names onto the units (combo parts, variants, add-ons); none = the same units', () => {
  const ids = { kitchen: ['k'], dispatch: ['d'] };
  const routing = { byCategory: {}, kitchenCategories: new Set() };
  const line = {
    product: { id: 'p1', name: 'Burger', name_second: 'برجر' },
    selectedVariants: [{ groupName: 'Spice', optionName: 'Spicy', optionNameSecond: 'حار' }],
    selectedModifiers: [{ optionName: 'Extra Cheese', optionNameSecond: 'جبن إضافي', price: 50 }],
  };
  const units = P.toUnits(line, ids, ['k'], routing);
  assert.equal(units[0].nameSecond, 'برجر');
  assert.equal(units[0].attributes[0].optionSecond, 'حار');
  assert.equal(units[1].nameSecond, 'جبن إضافي');
  const combo = P.toUnits({ product: { id: 'c', name: 'Meal' }, comboComponents: [{ name: 'Fries', name_second: 'بطاطس', quantity: 1 }] }, ids, ['k'], routing);
  assert.equal(combo[0].nameSecond, 'بطاطس');
  const plain = P.toUnits({ product: { id: 'p1', name: 'Burger' }, selectedVariants: [{ groupName: 'Spice', optionName: 'Spicy' }] }, ids, ['k'], routing);
  assert.ok(!('nameSecond' in plain[0]) && !('optionSecond' in plain[0].attributes[0]), 'no empty fields');
});

// ── The web POS's receipt order (the real TypeScript, type-stripped) ─────────────────────────────────────────────
await ok('web: buildReceiptOrder carries the product\'s, combo parts\' and picked options\' second names', async () => {
  const B = await import(pathToFileURL(path.join(ROOT, 'apps/dashboard/src/lib/buildReceiptOrder.ts')).href);
  const cart = [{
    product: { id: 'p1', name: 'Burger', name_second: 'برجر' }, quantity: 1, unitPrice: 500, lineTotal: 500,
    selectedVariants: [{ groupId: 'g', groupName: 'Spice', optionId: 'o', optionName: 'Spicy', optionNameSecond: 'حار', priceAdjustment: 0 }],
    selectedModifiers: [{ groupId: 'm', groupName: 'Extras', optionId: 'x', optionName: 'Cheese', optionNameSecond: 'جبن', price: 0 }],
  }];
  const o = B.buildReceiptOrder({ orderNumber: 'W-1', orderType: 'takeaway', cashierName: 'Ann', cart, total: 500, change: 0,
    payments: [{ method: 'cash', amount: 500 }] });
  assert.equal(o.lines[0].nameSecond, 'برجر');
  assert.equal(o.lines[0].units[0].attributes[0].optionSecond, 'حار');
  assert.equal(o.lines[0].units[1].nameSecond, 'جبن');
  const plain = B.buildReceiptOrder({ orderNumber: 'W-2', orderType: 'takeaway', cashierName: 'Ann',
    cart: [{ product: { id: 'p2', name: 'Tea' }, quantity: 1, unitPrice: 50, lineTotal: 50, selectedVariants: [], selectedModifiers: [] }],
    total: 50, change: 0, payments: [{ method: 'cash', amount: 50 }] });
  assert.ok(!('nameSecond' in plain.lines[0]), 'an untranslated item carries no empty field');
});

// ── A change made on a desktop POS (offline too) ──────────────────────────────────────────────────────────────────
await ok('a POS change may carry name_second on a product and a category, cleaned; too long is refused', () => {
  assert.ok(TC.ENTITY_SPECS.product.fields.name_second && TC.ENTITY_SPECS.category.fields.name_second);
  assert.deepEqual(TC.ENTITY_SPECS.product.fields.name_second('  شاي  '), { ok: true, value: 'شاي' });
  assert.deepEqual(TC.ENTITY_SPECS.product.fields.name_second(''), { ok: true, value: null });
  assert.equal(TC.ENTITY_SPECS.category.fields.name_second('x'.repeat(121)).ok, false);
});

// ── Wiring (source pins) ──────────────────────────────────────────────────────────────────────────────────────────
const TABLES = ['products', 'categories', 'variant_groups', 'variant_options', 'modifier_groups', 'modifier_options'];
await ok('migration 215 adds a checked, nullable name_second to the six menu tables (plain statements)', () => {
  const m = read('migrations/215_menu_second_names.sql');
  for (const t of TABLES) {
    assert.ok(m.includes(`ALTER TABLE public.${t} ADD COLUMN IF NOT EXISTS name_second text;`), t);
    assert.ok(m.includes(`${t}_name_second_check`), `${t} check`);
  }
  assert.ok(/schema_migrations[\s\S]*'215_menu_second_names'/.test(m));
});
await ok('the desktop keeps the names (local schema 80, REQUIRED moves) and a pull never wipes them on an older source', () => {
  const ldb = read('apps/desktop/src/main/localDb.ts');
  assert.ok(/export const LOCAL_SCHEMA_VERSION = 80;/.test(ldb));
  assert.ok(/'combo_items', 'menus'\]\) \{\s*migrateColumns\(db, table, \[\['name_second', 'TEXT'\]\]\)/.test(ldb));
  assert.ok(/export const REQUIRED_DESKTOP_SCHEMA = 80;/.test(read('apps/server/src/lib/desktopSchema.ts')));
  const se = read('apps/desktop/src/main/syncEngine.ts');
  assert.ok(se.includes("CASE WHEN @has_second = 1 THEN excluded.name_second ELSE ${table}.name_second END"), 'kept when not sent');
  for (const t of TABLES) assert.ok(se.includes(`SECOND_KEEP('${t}')`), `${t} upsert`);
  const rb = read('apps/desktop/src/main/referenceBundle.ts');
  for (const t of [...TABLES, 'combo_items']) assert.ok(new RegExp(`name_second[^\`]*FROM ${t}\\b`).test(rb), `relay ${t}`);
});
await ok('the desktop prints them: the print bridge reads the menu only when a printout is not English', () => {
  const br = read('apps/desktop/src/main/escposBridge.ts');
  assert.ok(/const l = languages \? withSecondNames\(raw\) : raw;/.test(br));
  assert.ok(/\.\.\.\(nameSecond \? \{ nameSecond \} : \{\}\)/.test(br));
});
await ok('the cloud: every menu write takes name_second through one rule, and the switch guards a typed one', () => {
  for (const f of ['products', 'categories', 'variants', 'modifiers', 'combos']) {
    assert.ok(/nameSecondPatch(es)?Or\(res, req\.businessId/.test(read(`apps/server/src/routes/${f}.ts`)), f);
  }
  const lib = read('apps/server/src/lib/menuSecondNames.ts');
  assert.ok(/if \(!on\) return SWITCHED_OFF;/.test(lib));
  const ca = read('apps/server/src/lib/changeApply.ts');
  assert.ok(/bad === MENU_GONE \|\| bad === LANGUAGES_OFF/.test(ca), 'a POS change while off is refused for good');
  assert.ok(/addOrderSecondNames\(shown\.order_items\)/.test(read('apps/server/src/routes/orders.ts')), 'a reprint gets them');
});
await ok('a combo read never sends cost prices (its rows are whole now)', () => {
  const c = read('apps/server/src/routes/combos.ts');
  assert.ok(/router\.use\(stripCostsUnlessAllowed\(\)\);/.test(c));
  assert.ok(!/\.select\('id, name, base_price, combo_price, status'\)/.test(c));
});
await ok('/api/pos/init never names name_second in a select (it must not fail before migration 215 is applied)', () => {
  const pos = read('apps/server/src/routes/pos.ts');
  assert.ok(!/select\([^)]*name_second/.test(pos));
  assert.ok(/name_second: secondNameOf\(ci\.product \?\? \{\}\)/.test(pos), 'combo parts carry it');
});
await ok('every editor offers the field only with a second language in force, and sends nothing without one', () => {
  const f = read('apps/dashboard/src/pages/products/SecondNameField.tsx');
  assert.ok(/if \(!second\) return \{\};/.test(f), 'no second language: nothing sent');
  for (const p of ['ProductsPage', 'CategoriesPage', 'CombosPage', 'VariantsDrawer']) {
    assert.ok(/secondNamePayload\(second,/.test(read(`apps/dashboard/src/pages/products/${p}.tsx`)), p);
  }
  assert.ok(/\.\.\.\(second \? \{ name_second:/.test(read('apps/desktop/src/renderer/pages/MenuWorkbench.tsx')), 'desktop product');
  assert.ok(/<CategorySecondName /.test(read('apps/desktop/src/renderer/pages/ManageTabs.tsx')), 'desktop category');
});
await ok('the editors\' words are in every language (product.* — no English left for the reviewer to miss)', () => {
  const keys = Object.keys(CATALOGUES.en).filter((k) => k.startsWith('product.'));
  assert.ok(keys.length >= 6);
  for (const lang of ['ar', 'sw']) for (const k of keys) assert.ok(CATALOGUES[lang][k], `${lang}: ${k}`);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
