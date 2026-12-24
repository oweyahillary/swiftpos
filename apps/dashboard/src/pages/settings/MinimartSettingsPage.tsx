/**
 * MinimartSettingsPage.tsx
 * Route: /dashboard/settings/minimart
 * Converted to Tailwind — Session 2 Phase 2
 */
import { useState, useEffect, Fragment } from 'react';
import { api } from '../../lib/api';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';
import BulkProductImport from '../products/BulkProductImport';
import { money } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useBusiness } from '../../context/BusinessContext';
import { businessTerms } from '@zaptill/core/businessTerms';   // A573: the setup tab of every shop (retail, minimart, other)
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { SETUP_MINIMART_WORDS } from '@zaptill/core/words/office/setup/minimart';

interface Product {
  id: string; name: string; base_price: number;
  barcode?: string; plu_code?: string; sold_by?: string;
  status: string; categories?: { name: string } | null;
}

interface BizSetting { key: string; value: string; }

type Tab = 'scan' | 'products' | 'import';

// The stored values (sold_by); each one's words are 'soldBy_<value>' in the word list.
const SOLD_BY_OPTS = ['each', 'weight', 'volume'] as const;
const soldByOf = (v: string | undefined) => ((SOLD_BY_OPTS as readonly string[]).includes(v ?? 'each') ? (v ?? 'each') as (typeof SOLD_BY_OPTS)[number] : null);

function Badge({ children, color }: { children: React.ReactNode; color: 'blue' | 'violet' | 'amber' | 'cyan' | 'slate' }) {
  const map = {
    blue:   'bg-blue-500/10 border border-blue-500/30 text-blue-400',
    violet: 'bg-violet-500/10 border border-violet-500/30 text-violet-400',
    amber:  'bg-amber-500/10 border border-amber-500/30 text-amber-400',
    cyan:   'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400',
    slate:  'bg-slate-700/50 border border-slate-600/30 text-slate-400',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${map[color]}`}>
      {children}
    </span>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none ${checked ? 'bg-swift-strong' : 'bg-gray-700'}`}
    >
      <span className={`absolute top-1 start-1 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

export default function MinimartSettingsPage() {
  usePageLanguage();
  const w = useWords(SETUP_MINIMART_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const terms = useWords(TERMS_WORDS);
  const { business } = useBusiness();
  const currency = business?.currency ?? 'KES';   // A471: the business currency, not a hard-coded KES
  const [tab, setTab]             = useState<Tab>('scan');
  const [products, setProducts]   = useState<Product[]>([]);
  const [settings, setSettings]   = useState<Record<string, string>>({});
  const [search, setSearch]       = useState('');
  const [saving, setSaving]       = useState(false);
  const [toast, setToast]         = useState('');
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const more = useRowMore();

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    const [prods, biz] = await Promise.all([
      api.get<Product[]>('/api/products'),
      api.get<BizSetting[]>('/api/business/settings'),
    ]);
    setProducts(prods ?? []);
    const map: Record<string, string> = {};
    (biz ?? []).forEach(s => { map[s.key] = s.value; });
    setSettings(map);
  }

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  async function saveSetting(key: string, value: string) {
    setSaving(true);
    try {
      await api.post('/api/business/settings', { key, value });
      setSettings(prev => ({ ...prev, [key]: value }));
      showToast(c('saved'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : c('couldNotSave'));
    } finally { setSaving(false); }
  }

  async function saveProduct(product: Product) {
    try {
      await api.patch(`/api/products/${product.id}`, {
        barcode:  product.barcode || null,
        plu_code: product.plu_code || null,
        sold_by:  product.sold_by || 'each',
      });
      setProducts(prev => prev.map(p => p.id === product.id ? product : p));
      setEditProduct(null);
      showToast(w('productUpdated'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotUpdate'));
    }
  }

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.barcode ?? '').includes(search) ||
    (p.plu_code ?? '').includes(search)
  );
  // A475: the products in pages (25 / 50 / 100, remembered in this browser). A new search → page 1; a barcode / PLU
  // edit keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.minimartProducts');
  useEffect(() => { setPage(1); }, [search]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  const tabs: { key: Tab; label: string }[] = [
    { key: 'scan',     label: w('tabScan') },
    { key: 'products', label: w('tabProducts') },
    { key: 'import',   label: w('tabImport') },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-5xl">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-green-500 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-white">{businessTerms(business?.type, terms).setupLabel}</h1>
        <p className="text-sm text-gray-500 mt-1">{w('intro')}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-5 border-b border-gray-800 overflow-x-auto">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm -mb-px border-b-2 transition-colors whitespace-nowrap ${
              tab === t.key
                ? 'border-swift text-swift-text'
                : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── SCAN SETTINGS ── */}
      {tab === 'scan' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-4">{w('scannerBehaviour')}</h2>

          {[
            { key: 'hold_requires_pin', label: w('holdPin'), hint: w('holdPinHint') },
            { key: 'minimart_catalogue_default', label: w('catalogueDefault'), hint: w('catalogueDefaultHint') },
            { key: 'scanner_beep', label: w('beep'), hint: w('beepHint'), defaultTrue: true },
          ].map(({ key, label, hint, defaultTrue }) => (
            <div key={key} className="flex items-center justify-between py-3.5 border-b border-gray-800 last:border-0">
              <div>
                <div className="text-sm font-medium text-gray-200">{label}</div>
                <div className="text-xs text-gray-500 mt-0.5">{hint}</div>
              </div>
              <Toggle
                checked={defaultTrue ? settings[key] !== 'false' : settings[key] === 'true'}
                onChange={v => saveSetting(key, String(v))}
              />
            </div>
          ))}
          {/* A580 (owner, 2026-10-23: "remove"): the old "Default weight unit" (kg / g / lb) is gone — nothing read it; each
              weighed item carries its own kg or g (Products › Sold by weight, A577). A stored value is left, harmless. */}
        </div>
      )}

      {/* ── PRODUCTS & BARCODES ── */}
      {tab === 'products' && (
        <div>
          <div className="mb-4">
            <input
              className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-gray-600"
              placeholder={w('searchPlaceholder')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto"><table className="w-full">
              <thead>
                <tr className="border-b border-gray-800">
                  {[w('product'), c('category'), c('price'), w('barcode'), 'PLU', w('soldBy'), ''].map((h, i) => (
                    <th key={i} className={`px-3 py-2.5 text-start text-xs font-semibold text-gray-500 uppercase tracking-wider${i !== 0 && i !== 2 && i !== 6 ? ` ${DESK}` : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.items.map(p => (
                  <Fragment key={p.id}>
                  <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                    <td className="px-3 py-3 text-sm font-semibold text-white">{p.name}
                      <ViewMore open={more.isOpen(p.id)} onClick={() => more.toggle(p.id)} />
                    </td>
                    <td className={`px-3 py-3 text-xs text-gray-500 ${DESK}`}>{p.categories?.name ?? '—'}</td>
                    <td className="px-3 py-3 text-sm font-semibold text-green-400" dir="ltr">{money(p.base_price, currency)}</td>
                    <td className={`px-3 py-3 ${DESK}`}>
                      {p.barcode ? <Badge color="blue">{p.barcode}</Badge> : <span className="text-gray-700 text-xs">—</span>}
                    </td>
                    <td className={`px-3 py-3 ${DESK}`}>
                      {p.plu_code ? <Badge color="violet">{p.plu_code}</Badge> : <span className="text-gray-700 text-xs">—</span>}
                    </td>
                    <td className={`px-3 py-3 ${DESK}`}>
                      <Badge color={p.sold_by === 'weight' ? 'amber' : p.sold_by === 'volume' ? 'cyan' : 'slate'}>
                        {soldByOf(p.sold_by) ? w(`soldByShort_${soldByOf(p.sold_by)!}`) : p.sold_by}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        onClick={() => setEditProduct({ ...p })}
                        className="px-3 py-1 text-xs text-swift-text border border-gray-700 rounded-md hover:border-swift/50 hover:bg-swift/5 transition-colors"
                      >
                        {c('edit')}
                      </button>
                    </td>
                  </tr>
                  <MoreRow open={more.isOpen(p.id)} colSpan={3} items={[
                    [c('category'), p.categories?.name ?? '—'],
                    [w('barcode'), p.barcode ? <Badge color="blue">{p.barcode}</Badge> : <span className="text-gray-700 text-xs">—</span>],
                    ['PLU', p.plu_code ? <Badge color="violet">{p.plu_code}</Badge> : <span className="text-gray-700 text-xs">—</span>],
                    [w('soldBy'), <Badge color={p.sold_by === 'weight' ? 'amber' : p.sold_by === 'volume' ? 'cyan' : 'slate'}>
                        {soldByOf(p.sold_by) ? w(`soldByShort_${soldByOf(p.sold_by)!}`) : p.sold_by}
                      </Badge>],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table></div>
            <Pager paged={paged} noun={w('products')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
          </div>

          {/* Edit product modal */}
          {editProduct && (
            <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-5">
                  <h3 className="text-base font-bold text-white">{w('editTitle', { name: editProduct.name })}</h3>
                  <button onClick={() => setEditProduct(null)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('barcodeLabel')}</label>
                  <input
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-gray-600"
                    placeholder={w('example', { value: '5900215123456' })}
                    value={editProduct.barcode ?? ''}
                    onChange={e => setEditProduct(p => p ? { ...p, barcode: e.target.value } : p)}
                  />
                </div>
                <div className="mb-4">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('pluLabel')}</label>
                  <input
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-gray-600"
                    placeholder={w('example', { value: '00142' })} maxLength={5}
                    value={editProduct.plu_code ?? ''}
                    onChange={e => setEditProduct(p => p ? { ...p, plu_code: e.target.value } : p)}
                  />
                  <p className="text-xs text-gray-600 mt-1">{w('pluHelp')}</p>
                </div>
                <div className="mb-4">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('soldBy')}</label>
                  <select
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                    value={editProduct.sold_by ?? 'each'}
                    onChange={e => setEditProduct(p => p ? { ...p, sold_by: e.target.value } : p)}
                  >
                    {SOLD_BY_OPTS.map(o => <option key={o} value={o}>{w(`soldBy_${o}`)}</option>)}
                  </select>
                </div>

                <div className="flex gap-2.5 mt-5">
                  <button onClick={() => setEditProduct(null)} className="flex-1 py-2.5 bg-transparent border border-gray-700 rounded-lg text-gray-400 text-sm cursor-pointer hover:border-gray-600 transition-colors">{c('cancel')}</button>
                  <button onClick={() => saveProduct(editProduct!)} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep border-none rounded-lg text-white text-sm font-bold cursor-pointer transition-colors">{c('saveChanges')}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── BULK IMPORT ── */}
      {tab === 'import' && <BulkProductImport onImported={loadData} onToast={showToast} />}
    </div>
  );
}
