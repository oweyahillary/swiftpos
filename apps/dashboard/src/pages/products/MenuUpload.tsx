/**
 * MenuUpload — A165 slice 3. One upload for the whole menu.
 *
 * Reads ONE multi-tab workbook (Products · Upgrades & Spices · Recipe ·
 * Ingredients), previews what each tab contains + obvious errors, then applies
 * them in DEPENDENCY ORDER — ingredients → products → upgrades → recipe — so a
 * recipe row can resolve the ingredient and product names the earlier tabs just
 * created. Each tab is sparse and name-keyed on the server (A165 slices 1–2), so
 * a workbook with only one tab filled changes only that tab.
 *
 * Preview here is client-side and structural (row counts + missing-required-field
 * errors). It is NOT a server diff (create-vs-update counts) — that would need
 * dry-run modes on the import endpoints, noted as a later enhancement. The server
 * still validates every row and reports per-row errors on apply.
 */
import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../../lib/api';
import { useBranch } from '../../context/BranchContext';
import { useBusiness } from '../../context/BusinessContext';
import { businessTerms } from '@zaptill/core/businessTerms';   // A573
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4: the screen's words (the template and its columns stay English)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_BULK_WORDS } from '@zaptill/core/words/office/catalogue/bulk';
import { CATALOGUE_PRODUCTS_WORDS } from '@zaptill/core/words/office/catalogue/products';
import type { Say } from '@zaptill/core/words/define';
import { languageColumn, mapSecondNameColumns } from '@zaptill/core/menuImportNames';   // multilingual round 2: the language columns
import { useSecondLanguageName } from './SecondNameField';

type Tab = 'ingredients' | 'products' | 'upgrades' | 'recipe';
const ORDER: Tab[] = ['ingredients', 'products', 'upgrades', 'recipe'];
/** Each tab's shown name (CATALOGUE_BULK_WORDS keys); the workbook's sheet names stay English (MATCH reads them). */
const LABEL = {
  ingredients: 'tabIngredients', products: 'tabProducts', upgrades: 'tabUpgrades', recipe: 'tabRecipe',
} as const satisfies Record<Tab, string>;
type Words = Say<typeof CATALOGUE_BULK_WORDS.en>;
/** The template workbook's own words: a file people fill in and the cloud reads, so it stays English. */
const SHEET = {
  titleFood: 'ZapTill — Restaurant menu upload template', titleShop: 'ZapTill — Product upload template',
  readMe: 'Read me', products: 'Products', upgrades: 'Upgrades & Spices', recipe: 'Recipe', ingredients: 'Ingredients',
} as const;
const MATCH: Record<Tab, (n: string) => boolean> = {
  ingredients: n => n.includes('ingredient'),
  products:    n => n.includes('product'),
  upgrades:    n => n.includes('upgrade') || n.includes('spice'),
  recipe:      n => n.includes('recipe'),
};

type Parsed = Record<Tab, Record<string, any>[]>;
type TabPreview = { rows: number; errors: { row: number; error: string }[] };
type TabResult = { created?: number; updated?: number; skipped?: number; cleared?: number; deleted?: number; errors?: any[];
  /** 2026-10-04: the rows that became NEW products, and copies of a choice group an earlier upload left (removed). */
  created_names?: string[]; merged?: number;
  /** A542: the Products tab's `menu` column — menus created, categories put in / taken out of a menu, what failed. */
  menus_created?: string[]; categories_moved?: number; menu_errors?: { row: number; error: string }[];
  /** Multilingual round 2: how many second-language names the file set or cleared. */
  second_names?: { products: number; categories: number; menus: number } };

/** The template's example cells in the second language (Products: name, category, menu; Upgrades: group, option). */
const SECOND_EXAMPLES: Record<string, { name: string; category: string; menu: string; group: string; options: [string, string] }> = {
  ar: { name: 'برغر دجاج مقرمش', category: 'برغر', menu: 'طعام', group: 'حجم المشروب', options: ['350 مل', '1.25 لتر'] },
  sw: { name: 'Baga ya kuku crispy', category: 'Baga', menu: 'Chakula', group: 'Ukubwa wa kinywaji', options: ['350ml', 'Lita 1.25'] },
};

const empty = (): Parsed => ({ ingredients: [], products: [], upgrades: [], recipe: [] });
const val = (r: Record<string, any>, ...keys: string[]) => {
  for (const k of keys) { const v = r[k]; if (v != null && String(v).trim() !== '') return String(v).trim(); }
  return '';
};
const isDelete = (s: string) => s.toUpperCase() === 'DELETE';
/** A542: names compared as the server does (lib/productImport importKey): case, hidden and double spaces ignored. */
const nameKey = (s: string) => s.normalize('NFKC').replace(/[​-‍⁠﻿]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * A542: the Products tab's optional `menu` column (A537 — a menu holds categories, one menu per category). Two rows of
 * one category naming different menus: the first wins and the later row is an error — the server refuses it the same
 * way. A menu with no category in its row is checked by the server (the product's own category is used there).
 */
function menuClashes(rows: Record<string, any>[], words: Words): { row: number; error: string }[] {
  const e: { row: number; error: string }[] = [];
  const first = new Map<string, { row: number; key: string; label: string }>();
  rows.forEach((r, i) => {
    const menu = val(r, 'menu'), cat = val(r, 'category_name', 'category');
    if (!menu || !cat) return;
    const key = isDelete(menu) ? '' : nameKey(menu);
    if (key.length > 60) { e.push({ row: i + 2, error: words('menuTooLong') }); return; }
    const had = first.get(nameKey(cat));
    if (!had) first.set(nameKey(cat), { row: i + 2, key, label: menu });
    else if (had.key !== key) e.push({ row: i + 2, error: words('menuClash', { menu, row: had.row, label: had.label }) });
  });
  return e;
}

function normSheet(ws: XLSX.WorkSheet): Record<string, any>[] {
  const raw = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
  return raw
    .map(r => {
      const o: Record<string, any> = {};
      for (const k of Object.keys(r)) o[String(k).trim().toLowerCase().replace(/\s+/g, '_')] = r[k];
      return o;
    })
    .filter(r => Object.values(r).some(v => String(v).trim() !== ''));
}

// Light structural checks that mirror the server's required fields, so obvious
// mistakes surface before anything is written.
function validate(tab: Tab, rows: Record<string, any>[], words: Words): { row: number; error: string }[] {
  const e: { row: number; error: string }[] = [];
  rows.forEach((r, i) => {
    const rn = i + 2; // +1 header, +1 to 1-based
    if (tab === 'products' && !val(r, 'name')) e.push({ row: rn, error: words('nameRequired') });
    if (tab === 'ingredients') {
      if (!val(r, 'name')) e.push({ row: rn, error: words('nameRequired') });
      else if (!val(r, 'unit')) e.push({ row: rn, error: words('unitRequired') });
    }
    if (tab === 'upgrades') {
      if (!val(r, 'product', 'apply_to_product', 'name')) e.push({ row: rn, error: words('productRequired') });
      else if (!val(r, 'group')) e.push({ row: rn, error: words('groupRequired') });
    }
    if (tab === 'recipe') {
      const ing = val(r, 'ingredient');
      if (!val(r, 'product', 'name')) e.push({ row: rn, error: words('productRequired') });
      else if (ing && !isDelete(ing) && val(r, 'quantity_per_serving', 'quantity', 'qty') === '')
        e.push({ row: rn, error: words('quantityRequired', { name: ing }) });
    }
  });
  if (tab === 'products') e.push(...menuClashes(rows, words));   // A542
  return e;
}

export default function MenuUpload({
  onDone, onClose, onToast,
}: {
  onDone?: () => void;
  onClose: () => void;
  onToast?: (m: string) => void;
}) {
  const { activeBranchId } = useBranch();
  const { business } = useBusiness();
  const terms = businessTerms(business?.type);   // A573: the template's help stays English (a file people fill in)
  const isFood = terms.food;
  const group = terms.menu.toLowerCase();   // A575: "menu" / "department" / "group" in the template's help
  const w = useWords(CATALOGUE_BULK_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const pw = useWords(CATALOGUE_PRODUCTS_WORDS);
  const uploadName = isFood ? pw('menuUpload') : pw('productUpload');   // "Menu upload" at a restaurant, "Product upload" at a shop
  const { second, languageName } = useSecondLanguageName();   // multilingual round 2: the business's second language in force
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [preview, setPreview] = useState<Record<Tab, TabPreview> | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<Tab, TabResult> | null>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  function downloadTemplate() {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      [isFood ? SHEET.titleFood : SHEET.titleShop],
      [''],
      ['ONE upload for everything: products, upgrades & spices, recipes, ingredients. Fill any tabs.'],
      ['• Matched by NAME and UPDATED — never duplicated. Add plu_code for a stable key so you can rename freely.'],
      ['• Sparse: only the tabs/columns you fill change. Leave a cell blank to leave it alone; put DELETE to clear it.'],
      ['• Lists are ONE ROW PER ITEM (Upgrades, Recipe). Never cram several into a cell; if you must, separate with ; (never a comma).'],
      ['UPGRADES vs SPICES (Upgrades & Spices tab):'],
      ['• free  — e.g. Normal / Spicy. Put 0 in price_added; spice is never an upsell.'],
      ['• upgrade — a ladder e.g. 350ml / 1.25L, or Regular / Large fries. ONE option MUST be 0 (baseline); the rest add money.'],
      ['COST: purchased items set cost_price; central_kitchen items leave it blank (worked out from Recipe × ingredient unit_cost).'],
      ['SHOW_DAYS (optional): e.g. Tue, Thu — the item is on the POS grid and QR menu only those days; any day a search still finds and sells it. Blank = every day.'],
      // A542: the optional menu column (A537 menus — Food, Soft drinks, Alcohol, Tea … above the categories).
      // A575: a shop reads its own word (a Department, e.g. Groceries; a Group elsewhere) — the column stays `menu` (the API's)
      isFood
        ? ['MENU (optional): e.g. Food — puts the product\'s CATEGORY in that menu (a menu holds whole categories, one menu per category); a menu not there yet is created. Blank = leave the category\'s menu alone; DELETE = take the category out of its menu. Two rows of one category naming different menus: the first row wins, the other is refused.']
        : [`MENU (optional): the product's ${group}, e.g. ${terms.menuExamples[0]} — puts the product's CATEGORY in that ${group} (a ${group} holds whole categories, one ${group} per category); a ${group} not there yet is created. Blank = leave the category's ${group} alone; DELETE = take the category out of its ${group}. Two rows of one category naming different ${terms.menus.toLowerCase()}: the first row wins, the other is refused.`],
      // Multilingual round 2: the second-language columns, named for this business's language (name_arabic …).
      ...(second ? [
        [''],
        [`${languageName.toUpperCase()} NAMES (optional): ${languageColumn('name', second)}, ${languageColumn('category', second)} and ${languageColumn('menu', second)} on Products; ${languageColumn('group', second)} and ${languageColumn('option', second)} on Upgrades & Spices.`],
        ['• Keep the English name too: it is how the item is matched, reported, and shown on a POS reading English. Blank = leave that name alone; DELETE = clear it.'],
        ['• A category\'s or menu\'s name only needs to be on one of its rows.'],
      ] : []),
    ]), SHEET.readMe);
    const ex = second ? (SECOND_EXAMPLES[second] ?? { name: '', category: '', menu: '', group: '', options: ['', ''] as [string, string] }) : null;
    const productHead = ['name', 'category', 'price', 'cost_price', 'description', 'sold_by', 'unit_label', 'pieces_per_unit',
      'track_stock', 'source', 'is_kitchen', 'tax_type', 'kra_item_class_code', 'reorder_level', 'plu_code', 'barcode', 'status', 'show_days', 'menu'];
    const productRow: (string | number)[] = ['Crispy Chicken Burger', 'Burgers', 550, '', 'Crispy fillet + house sauce', 'each', 'pc', 1,
      'yes', 'central_kitchen', 'yes', 'B', '', '', 'CCB01', '', 'active', '', 'Food'];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(second && ex ? [
      [...productHead, languageColumn('name', second), languageColumn('category', second), languageColumn('menu', second)],
      [...productRow, ex.name, ex.category, ex.menu],
    ] : [productHead, productRow]), SHEET.products);
    const upgradeRows: (string | number)[][] = [
      ['Soda', 'Drink size', 'upgrade', '350ml', 0, 'baseline — must be 0'],
      ['Soda', 'Drink size', 'upgrade', '1.25L', 130, ''],
      ['Regular Fries', 'Fries size', 'upgrade', 'Regular', 0, 'baseline — must be 0'],
      ['Regular Fries', 'Fries size', 'upgrade', 'Large', 60, 'example surcharge — set your own'],
      ['Crispy Chicken Burger', 'Spice level', 'free', 'Spicy', 0, 'free — no price change'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(second && ex ? [
      ['product', 'group', 'type', 'option', 'price_added', 'notes', languageColumn('group', second), languageColumn('option', second)],
      ...upgradeRows.map((r, i) => [...r, i === 0 ? ex.group : '', i < 2 ? ex.options[i] : '']),
    ] : [['product', 'group', 'type', 'option', 'price_added', 'notes'], ...upgradeRows]), SHEET.upgrades);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['product', 'ingredient', 'quantity_per_serving', 'unit', 'notes'],
      ['Crispy Chicken Burger', 'Chicken Fillet', 1, 'pc', ''],
    ]), SHEET.recipe);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['name', 'category', 'unit', 'unit_cost', 'reorder_level', 'is_packaging', 'notes'],
      ['Chicken Fillet', 'Meat', 'pc', 70, 40, 'no', ''],
    ]), SHEET.ingredients);
    XLSX.writeFile(wb, 'zaptill-restaurant-import-template.xlsx');
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name); setResults(null); setMsg('');
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target!.result as ArrayBuffer), { type: 'array' });
        const out = empty();
        for (const sheetName of wb.SheetNames) {
          const n = sheetName.trim().toLowerCase();
          const tab = ORDER.find(t => MATCH[t](n));
          if (tab) out[tab] = normSheet(wb.Sheets[sheetName]);
        }
        // Multilingual round 2: name_arabic … → the neutral keys the cloud reads; a column for another language is
        // refused here, before anything is sent (@zaptill/core/menuImportNames).
        const fileErrors = {} as Record<Tab, { row: number; error: string }[]>;
        for (const t of ORDER) {
          const m = mapSecondNameColumns(out[t], second);
          out[t] = m.rows as Record<string, any>[];
          fileErrors[t] = m.errors.map((error) => ({ row: 1, error }));
        }
        const pv = {} as Record<Tab, TabPreview>;
        for (const t of ORDER) pv[t] = { rows: out[t].length, errors: [...fileErrors[t], ...validate(t, out[t], w)] };
        setParsed(out); setPreview(pv);
        if (ORDER.every(t => out[t].length === 0)) setMsg(w('noTabs'));
      } catch (err: any) { setMsg(w('couldNotRead', { error: String(err?.message ?? err) })); setParsed(null); setPreview(null); }
    };
    reader.readAsArrayBuffer(file);
  }

  const totalRows = preview ? ORDER.reduce((s, t) => s + preview[t].rows, 0) : 0;
  const totalErrs = preview ? ORDER.reduce((s, t) => s + preview[t].errors.length, 0) : 0;
  const needsBranch = !!(preview && preview.ingredients.rows > 0 && !activeBranchId);

  async function apply() {
    if (!parsed) return;
    if (needsBranch) { setMsg(w('needsBranch')); return; }
    setBusy(true); setMsg('');
    const res = {} as Record<Tab, TabResult>;
    try {
      for (const t of ORDER) {
        const rows = parsed[t];
        if (rows.length === 0) continue;
        if (t === 'ingredients') res[t] = await api.post('/api/stock/ingredients/bulk', { rows, branch_id: activeBranchId });
        else if (t === 'products') res[t] = await api.post('/api/products/bulk', { rows });
        else if (t === 'upgrades') res[t] = await api.post('/api/variants/bulk', { rows });
        else if (t === 'recipe')   res[t] = await api.post('/api/recipes/bulk', { rows });
      }
      setResults(res);
      onToast?.(w('applied', { name: uploadName }));
      onDone?.();
    } catch (e: any) { setMsg(e?.message ?? w('uploadFailed')); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/60 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-gray-900 border border-gray-800 rounded-xl w-full max-w-xl max-h-[88vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-gray-800 flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-white">{uploadName}</h2>
            <p className="text-sm text-gray-500">{w('oneWorkbook')}</p>
          </div>
          <button onClick={downloadTemplate} className="text-sm text-swift-text hover:text-swift-text-hover whitespace-nowrap">{w('template')}</button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={handleFile} className="hidden" />
            <button onClick={() => fileRef.current?.click()}
                    className="w-full border border-dashed border-gray-700 rounded-lg py-6 text-sm text-gray-400 hover:border-swift hover:text-white transition-colors">
              {fileName ? w('chooseAnother', { name: fileName }) : w('chooseWorkbook')}
            </button>
          </div>

          {msg && <p className="text-sm text-amber-400">{msg}</p>}

          {preview && !results && (
            <div className="border border-gray-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 text-xs text-gray-400 bg-gray-800/40 border-b border-gray-800">
                {w('rowsAcross', { count: totalRows, tabs: ORDER.filter(t => preview[t].rows > 0).length })}{totalErrs ? w('toFix', { count: totalErrs }) : ''}
              </div>
              <table className="w-full text-sm">
                <tbody>
                  {ORDER.map(t => (
                    <tr key={t} className="border-b border-gray-800/60">
                      <td className="px-3 py-2 text-gray-200">{w(LABEL[t])}</td>
                      <td className="px-3 py-2 text-end text-gray-400">{preview[t].rows || '—'}</td>
                      <td className="px-3 py-2 text-end">
                        {preview[t].errors.length
                          ? <span className="text-red-400">{w('errorsN', { count: preview[t].errors.length })}</span>
                          : preview[t].rows ? <span className="text-green-400">{w('ok')}</span> : <span className="text-gray-600">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {totalErrs > 0 && (
                <div className="px-3 py-2 text-xs text-red-300 bg-red-500/5 border-t border-gray-800 max-h-28 overflow-y-auto">
                  {ORDER.flatMap(t => preview[t].errors.slice(0, 5).map((er, i) =>
                    <div key={t + i}>{w('tabRowError', { tab: w(LABEL[t]), row: er.row, error: er.error })}</div>))}
                </div>
              )}
              {needsBranch && <div className="px-3 py-2 text-xs text-amber-300 border-t border-gray-800">{w('pickBranch')}</div>}
            </div>
          )}

          {results && (
            <div className="border border-gray-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 text-xs text-gray-400 bg-gray-800/40 border-b border-gray-800">{w('appliedHead')}</div>
              <table className="w-full text-sm">
                <tbody>
                  {ORDER.filter(t => results[t]).map(t => {
                    const r = results[t]; const errs = r.errors?.length ?? 0;
                    // 2026-10-04: added and updated told apart (a re-upload should say "updated"), the new products named.
                    const added = r.created ?? 0, updated = r.updated ?? 0;
                    return (
                      <tr key={t} className="border-b border-gray-800/60">
                        <td className="px-3 py-2 text-gray-200">
                          {w(LABEL[t])}
                          {!!r.created_names?.length && (
                            <span className="block text-[11px] text-amber-300" data-testid="upload-new-names">
                              {w('newNames', { names: r.created_names.slice(0, 12).join(', ') })}{r.created_names.length > 12 ? ` … +${r.created_names.length - 12}` : ''}
                            </span>
                          )}
                          {!!r.merged && <span className="block text-[11px] text-gray-400">{w('duplicateGroups', { count: r.merged })}</span>}
                          {/* A542: the menu column's outcome */}
                          {(!!r.menus_created?.length || !!r.categories_moved) && (
                            <span className="block text-[11px] text-gray-400" data-testid="upload-menus">
                              {w('categoriesMoved', { count: r.categories_moved ?? 0 })}{r.menus_created?.length ? w('newMenus', { names: r.menus_created.join(', ') }) : ''}
                            </span>
                          )}
                          {!!r.second_names && (r.second_names.products + r.second_names.categories + r.second_names.menus) > 0 && (
                            <span className="block text-[11px] text-gray-400" data-testid="upload-second-names">
                              {w('secondNames', { language: languageName, products: r.second_names.products, categories: r.second_names.categories, menus: r.second_names.menus })}
                            </span>
                          )}
                          {(r.errors ?? []).concat(r.menu_errors ?? []).slice(0, 5).map((er: any, k: number) => (
                            <span key={k} className="block text-[11px] text-red-300">{w('rowLower', { row: er.row, error: er.error })}</span>
                          ))}
                        </td>
                        <td className="px-3 py-2 text-end text-green-400" data-testid="upload-counts">{w('addedUpdated', { added, updated })}</td>
                        <td className="px-3 py-2 text-end">{errs ? <span className="text-red-400">{w('nSkippedPlain', { count: errs })}</span> : <span className="text-gray-600">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-5 border-t border-gray-800 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm text-gray-300 hover:bg-gray-800">
            {results ? c('close') : c('cancel')}
          </button>
          {preview && !results && (
            <button onClick={apply} disabled={busy || totalRows === 0 || needsBranch}
                    className="px-4 py-2 rounded-lg text-sm font-semibold bg-swift hover:bg-swift-light text-gray-950 disabled:opacity-50">
              {busy ? w('applying') : w('applyRows', { count: totalRows })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
