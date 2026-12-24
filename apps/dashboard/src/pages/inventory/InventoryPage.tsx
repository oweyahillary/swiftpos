import { useEffect, useState, useRef, Fragment } from 'react';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4 (the printed count sheet stays English)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_INVENTORY_WORDS } from '@zaptill/core/words/office/catalogue/inventory';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { businessTerms } from '@zaptill/core/businessTerms';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { printDocument } from '../../lib/printDocument';
import { useBranch } from '../../context/BranchContext';
import AdjustmentModal from './AdjustmentModal';
import MovementsDrawer from './MovementsDrawer';
import { ProductTableSkeleton } from '../pos/cashier/POSSkeletons';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';

interface StockRow {
  id: string | null;
  product_id: string;
  quantity: number;
  low_stock_threshold: number;
  _unstocked?: boolean;
  products: {
    id: string;
    name: string;
    image_url: string | null;
    track_stock: boolean;
    status: string;
    categories: { name: string; color: string } | null;
  };
}

type StockStatus = 'all' | 'ok' | 'low' | 'out' | 'untracked';

function getStatus(row: StockRow): 'ok' | 'low' | 'out' | 'untracked' {
  if (!row.products.track_stock) return 'untracked';
  if (row.quantity === 0) return 'out';
  if (row.quantity <= row.low_stock_threshold) return 'low';
  return 'ok';
}

// label = a CATALOGUE_INVENTORY_WORDS key
const STATUS_CONFIG = {
  ok:        { label: 'statusOk',        bg: 'bg-green-500/10',  text: 'text-green-400'  },
  low:       { label: 'statusLow',       bg: 'bg-amber-500/10',  text: 'text-amber-400'  },
  out:       { label: 'statusOut',       bg: 'bg-red-500/10',    text: 'text-red-400'    },
  untracked: { label: 'statusUntracked', bg: 'bg-gray-700',      text: 'text-gray-500'   },
} as const;

export default function InventoryPage() {
  const { business } = useBusiness();
  const more = useRowMore();   // A464: a phone shows Product, Stock and the actions
  usePageLanguage();
  const w = useWords(CATALOGUE_INVENTORY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const terms = businessTerms(business?.type, useWords(TERMS_WORDS));   // A573, shown only
  const term = (k: 'inventory') => terms[k];
  const { activeBranchId } = useBranch();
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StockStatus>('all');
  const [search, setSearch] = useState('');
  const [adjusting, setAdjusting] = useState<StockRow | null>(null);
  const [viewing, setViewing] = useState<StockRow | null>(null);

  // Inline reorder-threshold editing (A144)
  const [editThreshId, setEditThreshId] = useState<string | null>(null);
  const [threshDraft, setThreshDraft]   = useState('');
  const [savingThresh, setSavingThresh] = useState(false);
  const [threshErr, setThreshErr]       = useState('');
  const escRef = useRef(false);

  // activeBranchId from context — null means all branches selected
  const branchId = activeBranchId;

  const fetchAll = async () => {
    if (!business) return;
    try {
      const params = new URLSearchParams();
      if (activeBranchId) params.set('branch_id', activeBranchId);
      const data = await api.get<StockRow[]>(`/api/inventory?${params}`);
      setRows(data ?? []);
    } catch (err) {
      console.error('Inventory fetch failed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (business && activeBranchId) fetchAll();
  }, [business?.id, activeBranchId]);

  const filtered = rows.filter(row => {
    const status = getStatus(row);
    const matchFilter = filter === 'all' || status === filter;
    const matchSearch = row.products.name.toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });
  // A475: the stock list in pages (25 / 50 / 100, remembered in this browser). The status cards count every row; the
  // reorder print uses every row. A new search, status or branch → page 1; an adjustment keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.inventory');
  useEffect(() => { setPage(1); }, [search, filter, activeBranchId]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  // Summary counts
  const counts = { ok: 0, low: 0, out: 0, untracked: 0 };
  rows.forEach(r => counts[getStatus(r)]++);

  const currency = business?.currency ?? 'KES';

  // Persist a row's reorder threshold for the active branch. Threshold is
  // per product+branch, so this is only offered when a specific branch is
  // selected (branchId set) — same guard the Adjust modal uses.
  async function saveThreshold(row: StockRow) {
    if (editThreshId !== row.product_id || !branchId) return;   // already closed / all-branches
    const val = Number(threshDraft);
    if (threshDraft.trim() === '' || isNaN(val) || val < 0) { setEditThreshId(null); setThreshErr(''); return; }
    if (val === row.low_stock_threshold) { setEditThreshId(null); setThreshErr(''); return; }
    setSavingThresh(true);
    setThreshErr('');
    try {
      await api.patch(`/api/inventory/${row.product_id}/threshold`, {
        branch_id: branchId,
        low_stock_threshold: val,
      });
      setEditThreshId(null);
      fetchAll();
    } catch (e) {
      setThreshErr(e instanceof Error ? e.message : w('couldNotUpdateThreshold'));
    } finally {
      setSavingThresh(false);
    }
  }

  // Inventory is per-branch — require a branch selection
  if (!activeBranchId) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-4 sm:p-8">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-gray-600"><path d="M20 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="12" y1="12" x2="12" y2="12.01"/></svg>
        <p className="text-white font-medium">{w('selectBranch')}</p>
        <p className="text-gray-500 text-sm max-w-xs">{w('selectBranchHelp')}</p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{term('inventory')}</h1>
          <p className="text-gray-400 text-sm mt-0.5">{w('productsN', { count: rows.length })}</p>
        </div>
        <button
          onClick={() => {
            const items = rows.filter(r => r.products.track_stock);
            printDocument({
              // A394: blind — no system figure on the sheet (the person counting must not see it). For a full count
              // with differences and review, use Stock › Stock counts.
              docType: 'STOCK-TAKE COUNT SHEET',
              number: new Date().toLocaleDateString('en-KE'),
              dateLabel: new Date().toLocaleString('en-KE'),
              accent: '#475569',
              business: business ?? { name: 'ZapTill' },
              meta: [{ label: 'Prepared', value: new Date().toLocaleString('en-KE') }],
              columns: [
                { label: 'Product' }, { label: 'Category' }, { label: 'Counted', align: 'right' },
              ],
              rows: items.map(r => [r.products.name, r.products.categories?.name ?? '', '']),
              signatures: ['Counted by', 'Verified by'],
            });
          }}
          className="text-sm font-medium px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors">
          {w('printCountSheet')}
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {([ 
          { key: 'ok',        label: w('inStock'),   icon: '✓', color: 'border-green-500/30 bg-green-500/5' },
          { key: 'low',       label: w('lowStock'),  icon: '⚠', color: 'border-amber-500/30 bg-amber-500/5' },
          { key: 'out',       label: w('outOfStock'), icon: '✕', color: 'border-red-500/30 bg-red-500/5' },
          { key: 'untracked', label: w('statusUntracked'),  icon: '—', color: 'border-gray-700 bg-gray-900' },
        ] as const).map(card => (
          <button
            key={card.key}
            onClick={() => setFilter(filter === card.key ? 'all' : card.key)}
            className={`border rounded-xl p-4 text-start transition-all ${card.color} ${filter === card.key ? 'ring-1 ring-white/20' : 'hover:ring-1 hover:ring-white/10'}`}
          >
            <p className="text-gray-400 text-xs mb-1">{card.label}</p>
            <p className="text-white text-2xl font-bold">{counts[card.key]}</p>
          </button>
        ))}
      </div>

      {/* Search + filter */}
      <div className="flex flex-wrap gap-3 mb-6">
        <input
          type="text"
          placeholder={w('searchProducts')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-swift transition-colors w-full sm:w-64"
        />
        {filter !== 'all' && (
          <button
            onClick={() => setFilter('all')}
            className="text-xs text-gray-400 hover:text-white px-3 py-2 bg-gray-900 border border-gray-800 rounded-lg transition-colors"
          >
            {w('clearFilter')}
          </button>
        )}
      </div>

      {loading ? (
        <ProductTableSkeleton />
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <p className="text-lg">{w('noProductsFound')}</p>
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-800 text-start">
                  <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider">{w('product')}</th>
                  <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{c('category')}</th>
                  <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider">{w('stock')}</th>
                  <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{w('threshold')}</th>
                  <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{c('status')}</th>
                  <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {paged.items.map(row => {
                  const status = getStatus(row);
                  const cfg = STATUS_CONFIG[status];
                  const isUntracked = status === 'untracked';
                  const threshCell = (<>
                        {isUntracked ? (
                          <span className="text-gray-600 text-sm">—</span>
                        ) : editThreshId === row.product_id ? (
                          <div className="flex flex-col gap-0.5">
                            <input
                              type="number" min="0" autoFocus disabled={savingThresh}
                              value={threshDraft}
                              onChange={e => setThreshDraft(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                                else if (e.key === 'Escape') { escRef.current = true; e.currentTarget.blur(); }
                              }}
                              onBlur={() => {
                                if (escRef.current) { escRef.current = false; setEditThreshId(null); setThreshErr(''); return; }
                                saveThreshold(row);
                              }}
                              className="w-16 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-white text-sm focus:outline-none focus:border-swift"
                            />
                            {threshErr && <span className="text-red-400 text-[10px] max-w-[8rem]">{threshErr}</span>}
                          </div>
                        ) : branchId ? (
                          <button
                            onClick={() => { setEditThreshId(row.product_id); setThreshDraft(String(row.low_stock_threshold)); setThreshErr(''); }}
                            title={w('editThreshold')}
                            className="text-gray-400 text-sm hover:text-white underline decoration-dotted decoration-gray-600 underline-offset-4"
                          >{row.low_stock_threshold}</button>
                        ) : (
                          <span className="text-gray-400 text-sm">{row.low_stock_threshold}</span>
                        )}
                  </>);
                  return (
                    <Fragment key={row.product_id}>
                    <tr className="hover:bg-gray-800/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {row.products.image_url ? (
                            <img src={row.products.image_url} alt={row.products.name} className="w-9 h-9 rounded-lg object-cover flex-shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-gray-800 flex items-center justify-center text-gray-600 flex-shrink-0 text-xs">{w('noImage')}</div>
                          )}
                          <p className={`text-sm font-medium ${isUntracked ? 'text-gray-500' : 'text-white'}`}>
                            {row.products.name}
                          </p>
                        </div>
                        <ViewMore open={more.isOpen(String(row.product_id))} onClick={() => more.toggle(String(row.product_id))} />
                      </td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        {row.products.categories ? (
                          <span className="text-xs text-gray-300">{row.products.categories.name}</span>
                        ) : (
                          <span className="text-xs text-gray-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isUntracked ? (
                          <span className="text-gray-600 text-sm">—</span>
                        ) : (
                          <span className={`text-sm font-semibold ${status === 'out' ? 'text-red-400' : status === 'low' ? 'text-amber-400' : 'text-white'}`}>
                            {row.quantity}
                          </span>
                        )}
                      </td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        {threshCell}
                      </td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        <span className={`text-xs px-2 py-1 rounded-full ${cfg.bg} ${cfg.text}`}>
                          {w(cfg.label)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 justify-end">
                          {!isUntracked && (
                            <>
                              <button
                                onClick={() => setAdjusting(row)}
                                className="text-xs text-swift-text hover:text-swift-text-hover px-2 py-1 rounded hover:bg-gray-700 transition-colors"
                              >
                                {w('adjust')}
                              </button>
                              <button
                                onClick={() => setViewing(row)}
                                className="text-xs text-gray-400 hover:text-white px-2 py-1 rounded hover:bg-gray-700 transition-colors"
                              >
                                {w('history')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    <MoreRow open={more.isOpen(String(row.product_id))} colSpan={3} items={[
                      [c('category'), row.products.categories ? row.products.categories.name : '—'],
                      [w('threshold'), threshCell],
                      [c('status'), <span className={`text-xs px-2 py-1 rounded-full ${cfg.bg} ${cfg.text}`}>
                          {w(cfg.label)}
                        </span>],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager paged={paged} noun="products" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}

      {/* Adjustment modal */}
      {adjusting && branchId && (
        <AdjustmentModal
          product={{
            id: adjusting.product_id,
            name: adjusting.products.name,
            currentQty: adjusting.quantity,
          }}
          branchId={branchId}
          currency={currency}
          onClose={() => setAdjusting(null)}
          onSaved={() => { setAdjusting(null); fetchAll(); }}
        />
      )}

      {/* Movements drawer */}
      {viewing && branchId && (
        <MovementsDrawer
          product={{ id: viewing.product_id, name: viewing.products.name }}
          branchId={branchId}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
