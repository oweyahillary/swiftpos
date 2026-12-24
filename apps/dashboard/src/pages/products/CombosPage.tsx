/**
 * CombosPage.tsx
 * Route: /dashboard/combos
 *
 * Build and manage combo / set meals. A combo bundles existing products
 * at a fixed price. Combos appear in the POS alongside regular products.
 */

import { useState, useEffect, useCallback } from 'react';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_COMBOS_WORDS } from '@zaptill/core/words/office/catalogue/combos';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { businessTerms } from '@zaptill/core/businessTerms';
import { api } from '../../lib/api';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { money } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useBusiness } from '../../context/BusinessContext';
import SecondNameField, { secondNamePayload, useSecondLanguageName } from './SecondNameField';   // multilingual phase 3

interface ComboProduct {
  id: string; name: string; price: number; image_url: string | null;
}

interface ComboItem {
  id: string;
  quantity: number;
  sort_order: number;
  product: ComboProduct;
}

interface Combo {
  id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3
  description: string | null;
  price: number;
  combo_price: number;
  status: 'active' | 'inactive';
  image_url: string | null;
  combo_items: ComboItem[];
}

interface Category { id: string; name: string; }
interface Product   { id: string; name: string; price: number; category_id: string | null; }

interface ComboForm {
  name: string;
  name_second: string;   // multilingual phase 3: '' = the English name
  description: string;
  combo_price: string;
  category_id: string;
  items: { product_id: string; quantity: number }[];
}

const BLANK: ComboForm = { name: '', name_second: '', description: '', combo_price: '', category_id: '', items: [] };

export default function CombosPage() {
  const { business } = useBusiness();
  const currency = business?.currency ?? 'KES';
  usePageLanguage();
  const w = useWords(CATALOGUE_COMBOS_WORDS);
  const cw = useWords(OFFICE_COMMON_WORDS);
  const terms = businessTerms(business?.type, useWords(TERMS_WORDS));   // A573, shown only
  const term = (k: 'combos') => terms[k];
  const lower = (k: 'combos') => terms[k].toLowerCase();
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const { second } = useSecondLanguageName();   // multilingual phase 3
  const [combos,     setCombos]     = useState<Combo[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products,   setProducts]   = useState<Product[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [showForm,   setShowForm]   = useState(false);
  const [editing,    setEditing]    = useState<Combo | null>(null);
  const [form,       setForm]       = useState<ComboForm>(BLANK);
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState('');
  const [search,     setSearch]     = useState('');
  const [page, setPage] = useState(1);   // A475
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.combos');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, cats, prods] = await Promise.all([
        api.get<Combo[]>('/api/combos'),
        api.get<Category[]>('/api/categories'),
        api.get<Product[]>('/api/products'),
      ]);
      setCombos(c ?? []);
      setCategories(cats ?? []);
      setProducts((prods ?? []).filter((p: any) => !p.is_combo));
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null); setForm(BLANK); setError(''); setShowForm(true);
  }

  function openEdit(c: Combo) {
    setEditing(c);
    setForm({
      name:        c.name,
      name_second: c.name_second ?? '',
      description: c.description ?? '',
      combo_price: String(c.combo_price),
      category_id: '',
      items:       c.combo_items.map(i => ({ product_id: i.product.id, quantity: i.quantity })),
    });
    setError(''); setShowForm(true);
  }

  async function save() {
    if (!form.name.trim())   { setError(w('nameRequired')); return; }
    if (!form.combo_price || Number(form.combo_price) <= 0) { setError(w('priceRequired')); return; }
    if (form.items.length === 0) { setError(w('addOneItem')); return; }
    setSaving(true); setError('');
    try {
      if (editing) {
        await api.patch(`/api/combos/${editing.id}`, {
          name: form.name.trim(), ...secondNamePayload(second, form.name_second), description: form.description || null,
          combo_price: Number(form.combo_price),
        });
        await api.put(`/api/combos/${editing.id}/items`, { items: form.items });
      } else {
        await api.post('/api/combos', {
          name: form.name.trim(), ...secondNamePayload(second, form.name_second), description: form.description || null,
          combo_price: Number(form.combo_price), category_id: form.category_id || null,
          items: form.items,
        });
      }
      setShowForm(false); await load();
    } catch (e: any) { setError(e.message ?? w('failedSave')); }
    finally { setSaving(false); }
  }

  async function toggle(c: Combo) {
    try {
      await api.patch(`/api/combos/${c.id}`, { status: c.status === 'active' ? 'inactive' : 'active' });
      setCombos(prev => prev.map(x => x.id === c.id ? { ...x, status: x.status === 'active' ? 'inactive' : 'active' } : x));
    } catch { /* silent */ }
  }

  async function remove(id: string) {
    showConfirm({
      title: w('deleteTitle'),
      message: cw('cannotUndo'),
      intent: 'destructive',
      confirmLabel: cw('delete'),
      onConfirm: async () => {
        await api.delete(`/api/combos/${id}`);
        setCombos(prev => prev.filter(c => c.id !== id));
      },
    });
  }

  function addItem(productId: string) {
    if (form.items.find(i => i.product_id === productId)) return;
    setForm(f => ({ ...f, items: [...f.items, { product_id: productId, quantity: 1 }] }));
  }

  function removeItem(productId: string) {
    setForm(f => ({ ...f, items: f.items.filter(i => i.product_id !== productId) }));
  }

  function changeQty(productId: string, qty: number) {
    setForm(f => ({ ...f, items: f.items.map(i => i.product_id === productId ? { ...i, quantity: Math.max(1, qty) } : i) }));
  }

  const filtered = combos.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
  // A475: the combos in pages (25 / 50 / 100, remembered in this browser). A new search → page 1; an edit or delete keeps
  // the page (clamped).
  useEffect(() => { setPage(1); }, [search]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);
  const availableProducts = products.filter(p => !form.items.find(i => i.product_id === p.id));

  function individualTotal() {
    return form.items.reduce((sum, item) => {
      const p = products.find(p => p.id === item.product_id);
      return sum + (p?.price ?? 0) * item.quantity;
    }, 0);
  }

  const saving_ = individualTotal();
  const comboPrice = Number(form.combo_price) || 0;
  const savingAmount = saving_ - comboPrice;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 sm:px-6 pt-6 pb-4 border-b border-gray-800 flex-shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-white text-2xl font-bold">{term('combos')}</h1>
          <p className="text-gray-500 text-sm mt-1">{w('intro')}</p>
        </div>
        <button onClick={openCreate}
          className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors">
          {w('newCombo')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mb-4">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder={w('searchWhat', { what: lower('combos') })}
            className="w-full max-w-sm bg-gray-900 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-swift" />
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-500 text-sm">{cw('loading')}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">🍱</p>
            <p className="text-gray-400 text-sm mb-1">{w('noneYet')}</p>
            <p className="text-gray-600 text-xs">{w('createHint')}</p>
          </div>
        ) : (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {paged.items.map(c => {
              const indiv = c.combo_items.reduce((s, i) => s + i.product.price * i.quantity, 0);
              const saving = indiv - c.combo_price;
              return (
                <div key={c.id} className={`border rounded-2xl overflow-hidden ${
                  c.status === 'active' ? 'border-gray-800 bg-gray-900' : 'border-gray-800/50 bg-gray-900/40 opacity-60'
                }`}>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <p className="text-white font-semibold">{c.name}</p>
                        {c.description && <p className="text-gray-500 text-xs mt-0.5 line-clamp-1">{c.description}</p>}
                      </div>
                      {c.status === 'active'
                        ? <span className="text-[10px] text-green-400 font-semibold flex-shrink-0">{w('activeDot')}</span>
                        : <span className="text-[10px] text-gray-600 font-semibold flex-shrink-0">{cw('inactive')}</span>}
                    </div>
                    <div className="space-y-1.5 mb-3">
                      {c.combo_items.sort((a, b) => a.sort_order - b.sort_order).map(i => (
                        <div key={i.id} className="flex items-center gap-2 text-xs">
                          <span className="text-gray-600" dir="ltr">{i.quantity}×</span>
                          <span className="text-gray-300 flex-1">{i.product.name}</span>
                          <span className="text-gray-600" dir="ltr">{money(i.product.price * i.quantity, currency)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-gray-800 pt-3 flex items-center justify-between">
                      <div>
                        <p className="text-white font-bold text-lg" dir="ltr">{money(c.combo_price, currency)}</p>
                        {saving > 0 && (
                          <p className="text-green-400 text-xs">{w('saveVs', { amount: money(saving, currency) })}</p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex border-t border-gray-800">
                    <button onClick={() => toggle(c)}
                      className="flex-1 py-2.5 text-xs text-gray-400 hover:text-white hover:bg-gray-800 transition-colors">
                      {c.status === 'active' ? w('deactivate') : w('activate')}
                    </button>
                    <button onClick={() => openEdit(c)}
                      className="flex-1 py-2.5 text-xs text-swift-text hover:bg-gray-800 transition-colors border-s border-gray-800">
                      {cw('edit')}
                    </button>
                    <button onClick={() => remove(c.id)}
                      className="flex-1 py-2.5 text-xs text-red-400 hover:bg-gray-800 transition-colors border-s border-gray-800">
                      {cw('delete')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pager paged={paged} noun="combos" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </>)}
      </div>

      {/* Create / Edit drawer */}
      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-800 flex-shrink-0">
              <h3 className="text-white font-bold text-lg">{editing ? w('editCombo') : w('newComboMeal')}</h3>
              <button onClick={() => setShowForm(false)} className="text-gray-500 hover:text-white text-xl">✕</button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-gray-800">
                {/* Left: combo details */}
                <div className="px-6 py-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('comboName')}</label>
                    <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                      placeholder={w('egName')}
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift" />
                  </div>
                  <SecondNameField value={form.name_second} onChange={(v) => setForm(f => ({ ...f, name_second: v }))}
                    englishName={form.name} testId="combo-name-second" />
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{cw('description')}</label>
                    <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                      placeholder={w('whatsIn')}
                      rows={2}
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift resize-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('comboPrice')}</label>
                    <input type="number" min={0} step={0.01} value={form.combo_price}
                      onChange={e => setForm(f => ({ ...f, combo_price: e.target.value }))}
                      placeholder="0.00"
                      className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift" />
                    {saving_ > 0 && comboPrice > 0 && (
                      <p className={`text-xs mt-1.5 ${savingAmount > 0 ? 'text-green-400' : 'text-amber-400'}`}>
                        {w('individualTotal', { amount: money(saving_, currency) })}
                        {savingAmount > 0 ? w('customerSaves', { amount: money(savingAmount, currency) }) : w('comboMore', { amount: money(-savingAmount, currency) })}
                      </p>
                    )}
                  </div>
                  {!editing && categories.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('categoryOptional')}</label>
                      <select value={form.category_id} onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}
                        className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift">
                        <option value="">{w('noneOption')}</option>
                        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  )}

                  {/* Selected items */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                      {w('itemsInCombo', { count: form.items.length })}
                    </label>
                    {form.items.length === 0 ? (
                      <p className="text-gray-600 text-xs py-3 text-center border border-dashed border-gray-800 rounded-lg">
                        {w('selectFromRight')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {form.items.map(item => {
                          const p = products.find(p => p.id === item.product_id);
                          if (!p) return null;
                          return (
                            <div key={item.product_id} className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2">
                              <span className="flex-1 text-white text-xs font-medium truncate">{p.name}</span>
                              <div className="flex items-center gap-1">
                                <button onClick={() => changeQty(item.product_id, item.quantity - 1)}
                                  className="w-5 h-5 text-gray-400 hover:text-white bg-gray-700 rounded text-xs flex items-center justify-center">−</button>
                                <span className="text-white text-xs w-4 text-center">{item.quantity}</span>
                                <button onClick={() => changeQty(item.product_id, item.quantity + 1)}
                                  className="w-5 h-5 text-gray-400 hover:text-white bg-gray-700 rounded text-xs flex items-center justify-center">+</button>
                              </div>
                              <span className="text-gray-500 text-xs w-20 text-end" dir="ltr">{money(p.price * item.quantity, currency)}</span>
                              <button onClick={() => removeItem(item.product_id)}
                                className="text-gray-600 hover:text-red-400 text-xs ms-1">✕</button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: product picker */}
                <div className="px-6 py-5">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">{w('addProducts')}</label>
                  <div className="space-y-1 max-h-72 overflow-y-auto pe-1">
                    {availableProducts.length === 0
                      ? <p className="text-gray-600 text-xs text-center py-4">{w('allAdded')}</p>
                      : availableProducts.map(p => (
                          <button key={p.id} onClick={() => addItem(p.id)}
                            className="w-full flex items-center justify-between text-start px-3 py-2 rounded-lg hover:bg-gray-800 transition-colors group">
                            <span className="text-gray-300 text-xs group-hover:text-white truncate">{p.name}</span>
                            <span className="text-gray-500 text-xs flex-shrink-0 ms-2" dir="ltr">{money(p.price, currency)}</span>
                          </button>
                        ))
                    }
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-800 flex gap-2.5 flex-shrink-0">
              {error && <p className="text-red-400 text-sm flex-1">{error}</p>}
              <button onClick={() => setShowForm(false)}
                className="px-5 py-2.5 border border-gray-700 rounded-lg text-gray-400 text-sm hover:border-gray-600 transition-colors">
                {cw('cancel')}
              </button>
              <button onClick={save} disabled={saving}
                className="px-5 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-40 rounded-lg text-white text-sm font-bold transition-colors">
                {saving ? cw('saving') : editing ? cw('saveChanges') : w('createCombo')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
