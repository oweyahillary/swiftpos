import { useState, useEffect, useCallback, Fragment } from 'react';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { useToast } from '../../hooks/useToast';
import Toast from '../../components/Toast';
import { api } from '../../lib/api';
import { usePermissions } from '../../context/PermissionsContext';
import { useBusiness } from '../../context/BusinessContext';
import { useBranch } from '../../context/BranchContext';
import BulkIngredientImport from './BulkIngredientImport';
import { money, dateTime } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4 (stored units / categories stay their English values)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_INGREDIENTS_WORDS } from '@zaptill/core/words/office/catalogue/ingredients';

type IngWord = keyof typeof CATALOGUE_INGREDIENTS_WORDS.en;

// ─── Types ────────────────────────────────────────────────────────────────────

interface Ingredient {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  unit_cost: number | null;
  current_stock: number;
  reorder_level: number;
  status: 'active' | 'inactive';
  notes: string | null;
  is_packaging?: boolean;
  updated_at: string;
}

interface Movement {
  id: string;
  movement_type: string;
  quantity_change: number;
  quantity_after: number | null;   // A494: null while the item is being counted (blind count)
  notes: string | null;
  created_at: string;
  users: { name: string } | null;
}

interface IngredientForm {
  name: string;
  category: string;
  unit: string;
  unit_cost: string;
  current_stock: string;
  reorder_level: string;
  notes: string;
  is_packaging: boolean;
}

// The stored value → its word (what is saved stays the English value; only the label is translated).
const UNIT_WORD: Record<string, IngWord> = {
  kg: 'unitKg', g: 'unitG', litres: 'unitLitres', ml: 'unitMl', pieces: 'unitPieces', bags: 'unitBags', crates: 'unitCrates',
  bottles: 'unitBottles', loaves: 'unitLoaves', bunches: 'unitBunches', trays: 'unitTrays', packets: 'unitPackets',
};
const UNITS = Object.keys(UNIT_WORD);
const CATEGORY_WORD: Record<string, IngWord> = {
  ['Dry Goods']: 'catDry', ['Produce']: 'catProduce', ['Meat & Poultry']: 'catMeat', ['Dairy & Eggs']: 'catDairy',
  ['Beverages']: 'catBeverages', ['Oils & Fats']: 'catOils', ['Spices & Condiments']: 'catSpices',
  ['Cleaning & Hygiene']: 'catCleaning', ['Packaging']: 'catPackaging', ['Other']: 'catOther',
};
const CATEGORIES = Object.keys(CATEGORY_WORD);
const MOVEMENT_WORD: Record<string, IngWord> = { restock: 'mvRestock', opening: 'mvOpening', adjustment: 'mvAdjustment', wastage: 'mvWastage' };
const ADJUST_WORD = { add: 'typeAdd', remove: 'typeRemove', set: 'typeSet' } as const satisfies Record<string, IngWord>;
// The table's columns: [word, shown on a phone]
const COLUMNS: Array<[IngWord | '', boolean]> = [
  ['colName', true], ['colCategory', false], ['colUnit', false], ['colInStock', true], ['colReorder', false],
  ['colUnitCost', false], ['colStatus', false], ['', true],
];

const EMPTY_FORM: IngredientForm = {
  name: '', category: '', unit: 'kg',
  unit_cost: '', current_stock: '0', reorder_level: '0', notes: '', is_packaging: false,
};


function stockStatus(i: Ingredient): 'ok' | 'low' | 'out' {
  if (i.current_stock <= 0) return 'out';
  if (i.reorder_level > 0 && i.current_stock <= i.reorder_level) return 'low';
  return 'ok';
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function IngredientsPage() {
  usePageLanguage();
  const w = useWords(CATALOGUE_INGREDIENTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const unitText = (u: string) => (UNIT_WORD[u] ? w(UNIT_WORD[u]) : u);
  const catText = (x: string) => (CATEGORY_WORD[x] ? w(CATEGORY_WORD[x]) : x);
  const { can } = usePermissions();
  const { business } = useBusiness();
  const { activeBranchId, branches } = useBranch();
  const currency = business?.currency ?? 'KES';
  const { toast, showToast } = useToast();
  const canManage = can('ingredients.manage');
  const more = useRowMore();   // A464: a phone shows Name, In Stock and the actions

  // ── State ──────────────────────────────────────────────────────────────────
  const [ingredients, setIngredients]   = useState<Ingredient[]>([]);
  const [loading, setLoading]           = useState(true);
  const [search, setSearch]             = useState('');
  const [filterCat, setFilterCat]       = useState('');
  const [filterStatus, setFilterStatus] = useState('active');

  // Ingredient modal
  const [modal, setModal]       = useState<'add' | Ingredient | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [form, setForm]         = useState<IngredientForm>(EMPTY_FORM);
  const [saving, setSaving]     = useState(false);
  const [formError, setFormError] = useState('');

  // Adjust stock modal
  const [adjustTarget, setAdjustTarget] = useState<Ingredient | null>(null);
  const [adjustType, setAdjustType]     = useState<'add' | 'remove' | 'set'>('add');
  const [adjustQty, setAdjustQty]       = useState('');
  // A413: stock added with its expiry date / batch number becomes a batch on Stock › Expiry.
  const [adjustExpiry, setAdjustExpiry] = useState('');
  const [adjustBatch, setAdjustBatch]   = useState('');
  const [adjustNote, setAdjustNote]     = useState('');
  const [adjustReorder, setAdjustReorder] = useState('');
  const [adjusting, setAdjusting]       = useState(false);

  // Movements drawer
  const [movementsFor, setMovementsFor] = useState<Ingredient | null>(null);
  const [movements, setMovements]       = useState<Movement[]>([]);
  const [movLoading, setMovLoading]     = useState(false);

  // ── Load ───────────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus) params.set('status', filterStatus);
      const data = await api.get<Ingredient[]>(`/api/stock/ingredients?${params}`);
      setIngredients(data ?? []);
    } catch { /* silent */ } finally { setLoading(false); }
  }, [filterStatus, activeBranchId]);

  useEffect(() => { load(); }, [load]);

  const loadMovements = useCallback(async (ingredient: Ingredient) => {
    setMovLoading(true);
    setMovements([]);
    try {
      const data = await api.get<Movement[]>(`/api/stock/ingredients/${ingredient.id}/movements?limit=30`);
      setMovements(data ?? []);
    } catch { /* silent */ } finally { setMovLoading(false); }
  }, []);

  // ── Ingredient CRUD ────────────────────────────────────────────────────────
  const openAdd = () => { setForm(EMPTY_FORM); setFormError(''); setModal('add'); };
  const openEdit = (i: Ingredient) => {
    setForm({
      name: i.name, category: i.category ?? '',
      unit: i.unit, unit_cost: i.unit_cost != null ? String(i.unit_cost) : '',
      current_stock: String(i.current_stock), reorder_level: String(i.reorder_level),
      notes: i.notes ?? '',
      is_packaging: i.is_packaging ?? false,
    });
    setFormError('');
    setModal(i);
  };

  const save = async () => {
    if (!form.name.trim())   { setFormError(w('nameRequired')); return; }
    if (!form.unit.trim())   { setFormError(w('unitRequired')); return; }
    setSaving(true); setFormError('');
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category.trim() || null,
        unit: form.unit.trim(),
        unit_cost: form.unit_cost ? Number(form.unit_cost) : null,
        reorder_level: Number(form.reorder_level || 0),
        notes: form.notes.trim() || null,
        is_packaging: form.is_packaging,
      };
      if (modal === 'add') {
        await api.post('/api/stock/ingredients', payload);
      } else {
        await api.patch(`/api/stock/ingredients/${(modal as Ingredient).id}`, payload);
      }
      await load();
      setModal(null);
    } catch (e: any) { setFormError(e.message ?? w('saveFailed')); }
    finally { setSaving(false); }
  };

  const toggleStatus = async (i: Ingredient) => {
    const newStatus = i.status === 'active' ? 'inactive' : 'active';
    try {
      await api.patch(`/api/stock/ingredients/${i.id}`, { status: newStatus });
      await load();
    } catch { /* silent */ }
  };

  // ── Stock Adjustment ───────────────────────────────────────────────────────
  const openAdjust = (i: Ingredient) => {
    setAdjustTarget(i); setAdjustType('add'); setAdjustQty(''); setAdjustNote(''); setAdjustExpiry(''); setAdjustBatch('');
    setAdjustReorder(String(i.reorder_level ?? 0));
  };

  const doAdjust = async () => {
    if (!adjustTarget) return;
    if (!activeBranchId) { showToast(w('pickBranchAdjust'), 'warning'); return; }

    const hasQty = adjustQty.trim() !== '';
    const qty = parseFloat(adjustQty);
    if (hasQty && (isNaN(qty) || qty < 0)) { showToast(w('validQty'), 'warning'); return; }

    const reorderNum = parseFloat(adjustReorder);
    const reorderChanged =
      adjustReorder.trim() !== '' && !isNaN(reorderNum) &&
      reorderNum !== Number(adjustTarget.reorder_level ?? 0);

    if (!hasQty && !reorderChanged) { showToast(w('qtyOrReorder'), 'warning'); return; }

    setAdjusting(true);
    try {
      if (hasQty) {
        const out = await api.post<{ batch_warning?: string }>(`/api/stock/ingredients/${adjustTarget.id}/adjust`, {
          branch_id: activeBranchId,
          type: adjustType, quantity: qty, notes: adjustNote.trim() || undefined,
          ...(adjustType === 'add' ? { expiry_date: adjustExpiry || undefined, batch_no: adjustBatch.trim() || undefined } : {}),
        });
        if (out?.batch_warning) showToast(out.batch_warning, 'warning');
      }
      if (reorderChanged) {
        await api.patch(`/api/stock/ingredients/${adjustTarget.id}/reorder`, {
          branch_id: activeBranchId, reorder_level: reorderNum,
        });
      }
      await load();
      setAdjustTarget(null);
    } catch (e: any) { showToast(e.message ?? w('updateFailed'), 'error'); }
    finally { setAdjusting(false); }
  };

  // ── Movements drawer ───────────────────────────────────────────────────────
  const openMovements = async (i: Ingredient) => {
    setMovementsFor(i);
    await loadMovements(i);
  };

  // ── Derived list ───────────────────────────────────────────────────────────
  const visible = ingredients.filter(i => {
    if (filterCat && i.category !== filterCat) return false;
    if (search && !i.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const categories = [...new Set(ingredients.map(i => i.category).filter(Boolean))] as string[];
  const lowCount = ingredients.filter(i => stockStatus(i) !== 'ok').length;
  // A475: the list in pages (25 / 50 / 100, remembered in this browser). A new search or filter → page 1; an edit or a
  // stock adjustment keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.ingredients');
  useEffect(() => { setPage(1); }, [search, filterCat, filterStatus, activeBranchId]);
  const paged = paginate(visible, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <Toast toast={toast} />
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">{w('title')}<span className="text-[10px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 ms-2 align-middle">{w('allBranches')}</span></h1>
          <p className="text-gray-400 text-sm mt-0.5">{w('sub')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lowCount > 0 && (
            <span className="px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-400 text-xs font-medium">
              {w('lowOut', { count: lowCount })}
            </span>
          )}
          {canManage && (
            <button
              onClick={() => { if (!activeBranchId) { showToast(w('pickBranchImport'), 'warning'); return; } setShowImport(true); }}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-sm font-semibold rounded-lg transition-colors"
            >{w('importCsv')}</button>
          )}
          {canManage && (
            <button
              onClick={openAdd}
              className="px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg transition-colors"
            >{w('addIngredientPlus')}</button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <input
          type="text"
          placeholder={w('search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift w-full sm:w-56"
        />
        <select
          value={filterCat}
          onChange={e => setFilterCat(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
        >
          <option value="">{w('allCategories')}</option>
          {categories.map(x => <option key={x} value={x}>{catText(x)}</option>)}
        </select>
        <div className="flex rounded-lg overflow-hidden border border-gray-800">
          {['active', 'inactive', ''].map((s, idx) => (
            <button key={idx}
              onClick={() => setFilterStatus(s)}
              className={`px-3 py-2 text-xs font-medium transition-colors ${filterStatus === s ? 'bg-swift text-black' : 'bg-gray-900 text-gray-400 hover:text-white'}`}
            >{s === '' ? w('all') : s === 'active' ? w('active') : w('inactive')}</button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-500 text-sm">{c('loading')}</div>
        ) : visible.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-4xl mb-3">🧂</p>
            <p className="text-gray-400 text-sm font-medium">{w('noneFound')}</p>
            {canManage && <p className="text-gray-600 text-xs mt-1">{w('getStarted')}</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800">
                  {COLUMNS.map(([h, phone]) => (
                    <th key={h || 'actions'} className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${phone ? '' : DESK}`}>{h ? w(h) : ''}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.items.map(i => {
                  const st = stockStatus(i);
                  return (
                    <Fragment key={i.id}>
                    <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors group">
                      <td className="px-4 py-3">
                        <p className="text-white font-medium">
                          {i.name}
                          {i.is_packaging && (
                            <span className="ms-2 text-xs text-blue-400 bg-blue-400/10 px-1.5 py-0.5 rounded align-middle">{w('packagingTag')}</span>
                          )}
                        </p>
                        {i.notes && <p className="text-gray-600 text-xs truncate max-w-xs">{i.notes}</p>}
                        <ViewMore open={more.isOpen(String(i.id))} onClick={() => more.toggle(String(i.id))} />
                      </td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        {i.category
                          ? <span className="px-2 py-0.5 bg-gray-800 text-gray-300 rounded text-xs">{catText(i.category)}</span>
                          : <span className="text-gray-600 text-xs">—</span>}
                      </td>
                      <td className={`px-4 py-3 text-gray-400 text-xs ${DESK}`}>{unitText(i.unit)}</td>
                      <td className="px-4 py-3">
                        <span dir="ltr" className={`font-semibold text-sm ${st === 'out' ? 'text-red-400' : st === 'low' ? 'text-amber-400' : 'text-white'}`}>
                          {i.current_stock} {unitText(i.unit)}
                        </span>
                        {st === 'out' && <span className="ms-1.5 text-xs text-red-500">{w('outTag')}</span>}
                        {st === 'low' && <span className="ms-1.5 text-xs text-amber-500">{w('lowTag')}</span>}
                      </td>
                      <td className={`px-4 py-3 text-gray-400 text-sm ${DESK}`}>
                        {i.reorder_level > 0 ? `${i.reorder_level} ${unitText(i.unit)}` : <span className="text-gray-600">—</span>}
                      </td>
                      <td className={`px-4 py-3 text-gray-300 text-sm ${DESK}`} dir="ltr">
                        {i.unit_cost != null ? money(i.unit_cost, currency) : <span className="text-gray-600">—</span>}
                      </td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${i.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-800 text-gray-500'}`}>
                          {i.status === 'active' ? w('active') : w('inactive')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 sm:opacity-0 sm:group-hover:opacity-100 justify-end transition-opacity">
                          <button onClick={() => openMovements(i)} className="text-gray-500 hover:text-swift-text-hover text-xs transition-colors" title={w('history')}>{w('history')}</button>
                          {canManage && (
                            <>
                              <button onClick={() => openAdjust(i)} className="text-gray-500 hover:text-amber-400 text-xs transition-colors">{w('adjust')}</button>
                              <button onClick={() => openEdit(i)} className="text-gray-500 hover:text-white text-xs transition-colors">{c('edit')}</button>
                              <button onClick={() => toggleStatus(i)} className="text-gray-500 hover:text-red-400 text-xs transition-colors">
                                {i.status === 'active' ? w('deactivate') : w('activate')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    <MoreRow open={more.isOpen(String(i.id))} colSpan={3} items={[
                      [w('colCategory'), i.category
                        ? <span className="px-2 py-0.5 bg-gray-800 text-gray-300 rounded text-xs">{catText(i.category)}</span>
                        : '—'],
                      [w('colUnit'), unitText(i.unit)],
                      [w('colReorder'), i.reorder_level > 0 ? `${i.reorder_level} ${unitText(i.unit)}` : '—'],
                      [w('colUnitCost'), i.unit_cost != null ? money(i.unit_cost, currency) : '—'],
                      [w('colStatus'), <span className={`px-2 py-0.5 rounded text-xs font-medium ${i.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-800 text-gray-500'}`}>
                          {i.status === 'active' ? w('active') : w('inactive')}
                        </span>],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && visible.length > 0 && (
          <Pager paged={paged} noun="ingredients" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>

      {/* ── Add / Edit Modal ── */}
      {modal !== null && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-800">
              <h2 className="text-white font-semibold">{modal === 'add' ? w('addIngredient') : w('editX', { name: (modal as Ingredient).name })}</h2>
            </div>
            <div className="px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto">

              {/* Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-gray-400 text-xs mb-1.5">{w('colName')} <span className="text-red-400">*</span></label>
                  <input type="text" placeholder={w('namePlaceholder')}
                    value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>

                {/* Category */}
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('colCategory')}</label>
                  <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift">
                    <option value="">{w('none')}</option>
                    {CATEGORIES.map(x => <option key={x} value={x}>{catText(x)}</option>)}
                  </select>
                </div>

                {/* Unit */}
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('colUnit')} <span className="text-red-400">*</span></label>
                  <select value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift">
                    {UNITS.map(u => <option key={u} value={u}>{unitText(u)}</option>)}
                  </select>
                </div>

                {/* Unit Cost */}
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('unitCostCur', { currency })}</label>
                  <input type="number" min="0" step="0.01" placeholder="0.00"
                    value={form.unit_cost} onChange={e => setForm(f => ({ ...f, unit_cost: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>

                {/* Reorder Level */}
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('reorderLevel')}</label>
                  <input type="number" min="0" step="0.01" placeholder="0"
                    value={form.reorder_level} onChange={e => setForm(f => ({ ...f, reorder_level: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>

                {/* Opening Stock — only on add */}
                {modal === 'add' && (
                  <div className="sm:col-span-2">
                    <label className="block text-gray-400 text-xs mb-1.5">{w('openingStock')}</label>
                    <input type="number" min="0" step="0.01" placeholder="0"
                      value={form.current_stock} onChange={e => setForm(f => ({ ...f, current_stock: e.target.value }))}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                    />
                  </div>
                )}

                {/* Packaging flag */}
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_packaging}
                      onChange={e => setForm(f => ({ ...f, is_packaging: e.target.checked }))}
                      className="accent-swift"
                    />
                    <span className="text-sm text-gray-300">{w('isPackaging')}</span>
                  </label>
                  <p className="text-gray-600 text-xs mt-1 ms-6">{w('packagingHelp')}</p>
                </div>

                {/* Notes */}
                <div className="sm:col-span-2">
                  <label className="block text-gray-400 text-xs mb-1.5">{w('notesOptional')}</label>
                  <input type="text" placeholder={w('notesPlaceholder')}
                    value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{formError}</p>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3">
              <button onClick={() => setModal(null)} className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors">{c('cancel')}</button>
              <button onClick={save} disabled={saving}
                className="px-5 py-2 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold rounded-lg transition-colors">
                {saving ? c('saving') : modal === 'add' ? w('addIngredient') : c('saveChanges')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Adjust Stock Modal ── */}
      {adjustTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-800">
              <h2 className="text-white font-semibold">{w('adjustStock')}</h2>
              <p className="text-gray-500 text-xs mt-0.5">{w('currentX', { name: adjustTarget.name })} <span className="text-white" dir="ltr">{adjustTarget.current_stock} {unitText(adjustTarget.unit)}</span></p>
            </div>
            <div className="px-6 py-5 space-y-4">
              {/* Type */}
              <div className="flex rounded-lg overflow-hidden border border-gray-700">
                {(['add', 'remove', 'set'] as const).map(t => (
                  <button key={t} onClick={() => setAdjustType(t)}
                    className={`flex-1 py-2 text-sm font-medium transition-colors ${adjustType === t ? 'bg-swift text-black' : 'bg-gray-800 text-gray-400 hover:text-white'}`}>
                    {w(ADJUST_WORD[t])}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">
                  {w('quantityUnit', { unit: unitText(adjustTarget.unit) })}
                  {adjustType === 'set' && <span className="text-gray-600">{w('setAbsolute')}</span>}
                </label>
                <input type="number" min="0" step="0.01" placeholder="0"
                  value={adjustQty} onChange={e => setAdjustQty(e.target.value)}
                  autoFocus
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>
              {adjustType === 'add' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-gray-400 text-xs mb-1.5">{w('expiryOptional')}</label>
                    <input type="date" value={adjustExpiry} onChange={e => setAdjustExpiry(e.target.value)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift" />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs mb-1.5">{w('batchOptional')}</label>
                    <input value={adjustBatch} onChange={e => setAdjustBatch(e.target.value)} maxLength={60}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift" />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('reasonOptional')}</label>
                <input type="text" placeholder={w('reasonPlaceholder')}
                  value={adjustNote} onChange={e => setAdjustNote(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>
              <div className="pt-1 border-t border-gray-800">
                <label className="block text-gray-400 text-xs mb-1.5 mt-3">
                  {w('reorderBranch')}
                  <span className="text-gray-600">{w('alertBelow')}</span>
                </label>
                <input type="number" min="0" step="0.01" placeholder="0"
                  value={adjustReorder} onChange={e => setAdjustReorder(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-800 flex gap-3">
              <button onClick={() => setAdjustTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors">{c('cancel')}</button>
              <button onClick={doAdjust} disabled={adjusting}
                className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold py-2.5 rounded-lg transition-colors">
                {adjusting ? c('saving') : w('apply')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Movements Drawer ── */}
      {movementsFor && (
        <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg shadow-2xl max-h-[80vh] flex flex-col">
            <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between">
              <div>
                <h2 className="text-white font-semibold">{w('stockHistory')}</h2>
                <p className="text-gray-500 text-xs mt-0.5">{movementsFor.name}</p>
              </div>
              <button onClick={() => setMovementsFor(null)} className="text-gray-500 hover:text-white transition-colors text-lg">✕</button>
            </div>
            <div className="overflow-y-auto flex-1 px-6 py-4 space-y-2">
              {movLoading ? (
                <p className="text-gray-500 text-sm text-center py-8">{c('loading')}</p>
              ) : movements.length === 0 ? (
                <p className="text-gray-600 text-sm text-center py-8">{w('noMovements')}</p>
              ) : movements.map(m => {
                const isPositive = m.quantity_change > 0;
                const typeColors: Record<string, string> = {
                  restock: 'text-green-400', opening: 'text-blue-400',
                  adjustment: 'text-amber-400', wastage: 'text-red-400',
                };
                return (
                  <div key={m.id} className="flex items-start justify-between gap-4 py-2.5 border-b border-gray-800/50">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-semibold ${typeColors[m.movement_type] ?? 'text-gray-400'}`}>{MOVEMENT_WORD[m.movement_type] ? w(MOVEMENT_WORD[m.movement_type]) : m.movement_type}</span>
                        {m.notes && <span className="text-gray-500 text-xs truncate">{m.notes}</span>}
                      </div>
                      <p className="text-gray-600 text-xs mt-0.5">
                        {dateTime(m.created_at)}
                        {m.users?.name && ` · ${m.users.name}`}
                      </p>
                    </div>
                    <div className="text-end flex-shrink-0" dir="ltr">
                      <p className={`text-sm font-semibold ${isPositive ? 'text-green-400' : 'text-red-400'}`}>
                        {isPositive ? '+' : ''}{m.quantity_change} {unitText(movementsFor.unit)}
                      </p>
                      {m.quantity_after !== null && <p className="text-gray-600 text-xs">→ {m.quantity_after} {unitText(movementsFor.unit)}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>

      {showImport && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setShowImport(false)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">{w('bulkTitle')}</h2>
              <button onClick={() => setShowImport(false)} className="text-gray-500 hover:text-gray-300 text-xl leading-none">×</button>
            </div>
            <BulkIngredientImport
              branchId={activeBranchId!}
              branchLabel={branches.find(b => b.id === activeBranchId)?.name}
              onImported={load}
              onToast={showToast}
            />
          </div>
        </div>
      )}
    </>
  );
}