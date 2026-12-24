import { useState, useEffect, useCallback, Fragment } from 'react';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { useToast } from '../../hooks/useToast';
import Toast from '../../components/Toast';
import { api } from '../../lib/api';
import { printDocument } from '../../lib/printDocument';
import { purchaseOrderDocSpec, grnDocSpec } from '../../lib/documentSpecs';
import { useBusiness } from '../../context/BusinessContext';
import { useBranch } from '../../context/BranchContext';
import { money, dateShort } from '../../lib/format';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4 (the printed PO / GRN stay English)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_PURCHASES_WORDS } from '@zaptill/core/words/office/catalogue/purchases';

type PoWord = keyof typeof CATALOGUE_PURCHASES_WORDS.en;
/** The printed PO / GRN stays English — a line's name falls back to this. */
const PRINT_ITEM = 'Item';

interface Ingredient { id: string; name: string; unit: string; unit_cost: number | null; category: string | null; }
interface Supplier   { id: string; name: string; }
interface Branch     { id: string; name: string; }
interface POItem     { id?: string; ingredient_id: string; ingredients?: { id: string; name: string; unit: string }; ingredient_name?: string; ingredient_unit?: string; quantity_ordered: number; unit_cost: number; quantity_received: number; }
interface PO         { id: string; po_number: string; status: 'draft'|'ordered'|'partial'|'received'|'cancelled'; order_date: string; expected_date: string|null; total_amount: number; notes: string|null; branch_id: string; supplier_id: string|null; suppliers: { id: string; name: string }|null; purchase_order_items: POItem[]; }
interface GRNEntry   { ingredient_id: string; ingredient_name: string; ingredient_unit: string; quantity_ordered: number; quantity_received_so_far: number; quantity_receiving: string; unit_cost: string; expiry_date?: string; batch_no?: string; }
interface StoredGRN  { id: string; grn_number: string; created_at: string; notes: string | null; purchase_orders: { po_number: string } | null; grn_items: { ingredient_id: string; quantity_received: number; unit_cost: number | null; ingredients: { name: string; unit: string } | null }[]; }
interface NewItem    { ingredient_id: string; quantity_ordered: string; unit_cost: string; }

// label = a CATALOGUE_PURCHASES_WORDS key (the status stays its English value)
const STATUS: Record<string, { label: PoWord; color: string; bg: string }> = {
  draft:     { label: 'statusDraft',     color: 'text-gray-400',  bg: 'bg-gray-800' },
  ordered:   { label: 'statusOrdered',   color: 'text-blue-400',  bg: 'bg-blue-500/10' },
  partial:   { label: 'statusPartial',   color: 'text-amber-400', bg: 'bg-amber-500/10' },
  received:  { label: 'statusReceived',  color: 'text-green-400', bg: 'bg-green-500/10' },
  cancelled: { label: 'statusCancelled', color: 'text-gray-600',  bg: 'bg-gray-800' },
};
const FILTERS: Array<[string, PoWord]> = [
  ['', 'all'], ['draft', 'statusDraft'], ['ordered', 'statusOrdered'], ['partial', 'statusPartial'], ['received', 'statusReceived'], ['cancelled', 'statusCancelled'],
];
// The ordered-items table: [word, starts the row, desktop only]
const ITEM_COLUMNS: Array<[PoWord, boolean, boolean]> = [
  ['colIngredient', true, false], ['colOrdered', false, true], ['colReceived', false, false], ['colUnitCost', false, true], ['colLineTotal', false, false],
];


export default function PurchaseOrdersPage() {
  usePageLanguage();
  const w = useWords(CATALOGUE_PURCHASES_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { business } = useBusiness();
  const more = useRowMore();   // A464: a phone shows Ingredient, Received, Line Total
  const { activeBranchId } = useBranch();
  const currency = business?.currency ?? 'KES';
  const { toast, showToast } = useToast();

  const [pos, setPOs]                 = useState<PO[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [suppliers, setSuppliers]     = useState<Supplier[]>([]);
  const [branches, setBranches]       = useState<Branch[]>([]);
  const [loading, setLoading]         = useState(true);
  const [selected, setSelected]       = useState<PO | null>(null);
  // Reprint history: a selected PO's goods received notes, fetched on demand.
  const [grns, setGrns]               = useState<StoredGRN[]>([]);
  useEffect(() => {
    if (!selected) { setGrns([]); return; }
    let live = true;
    api.get<StoredGRN[]>(`/api/stock/grn?purchase_order_id=${selected.id}`)
      .then(rows => { if (live) setGrns(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (live) setGrns([]); });
    return () => { live = false; };
  }, [selected]);
  const [filterStatus, setFilterStatus] = useState('');

  // Create modal
  const [showCreate, setShowCreate]       = useState(false);
  const [newBranchId, setNewBranchId]     = useState('');
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newExpected, setNewExpected]     = useState('');
  const [newNotes, setNewNotes]           = useState('');
  const [newItems, setNewItems]           = useState<NewItem[]>([{ ingredient_id: '', quantity_ordered: '', unit_cost: '' }]);
  const [ingSearches, setIngSearches]     = useState<string[]>(['']);
  const [creating, setCreating]           = useState(false);
  const [createError, setCreateError]     = useState('');

  // GRN modal
  const [receiveTarget, setReceiveTarget] = useState<PO | null>(null);
  const [grnItems, setGrnItems]           = useState<GRNEntry[]>([]);
  const [grnNotes, setGrnNotes]           = useState('');
  const [receiving, setReceiving]         = useState(false);
  const [receiveError, setReceiveError]   = useState('');

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<PO | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling]     = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus)   params.set('status', filterStatus);
      if (activeBranchId) params.set('branch_id', activeBranchId);
      const [poData, ingData, supData, brData] = await Promise.all([
        api.get<PO[]>(`/api/stock/purchase-orders?${params}`),
        api.get<Ingredient[]>('/api/stock/ingredients?status=active'),
        api.get<Supplier[]>('/api/stock/suppliers'),
        api.get<Branch[]>('/api/branches'),
      ]);
      setPOs(poData ?? []);
      setIngredients(ingData ?? []);
      setSuppliers(supData ?? []);
      setBranches(brData ?? []);
    } catch { /* silent */ } finally { setLoading(false); }
  }, [filterStatus, activeBranchId]);

  useEffect(() => { load(); }, [load]);

  const ingMap = Object.fromEntries(ingredients.map(i => [i.id, i]));

  // ── ingredient selection in create form ──
  const selectIngredient = (idx: number, ingId: string) => {
    const ing = ingredients.find(i => i.id === ingId);
    setNewItems(p => p.map((it, i) => i === idx ? { ...it, ingredient_id: ingId, unit_cost: ing?.unit_cost != null ? String(ing.unit_cost) : it.unit_cost } : it));
    setIngSearches(p => p.map((s, i) => i === idx ? '' : s));
  };

  const clearIngredient = (idx: number) => {
    setNewItems(p => p.map((it, i) => i === idx ? { ...it, ingredient_id: '' } : it));
  };

  const addLine = () => {
    setNewItems(p => [...p, { ingredient_id: '', quantity_ordered: '', unit_cost: '' }]);
    setIngSearches(p => [...p, '']);
  };

  const removeLine = (idx: number) => {
    setNewItems(p => p.filter((_, i) => i !== idx));
    setIngSearches(p => p.filter((_, i) => i !== idx));
  };

  // ── create PO ──
  const openCreate = () => {
    setNewBranchId(activeBranchId ?? branches[0]?.id ?? '');
    setNewSupplierId(''); setNewExpected(''); setNewNotes('');
    setNewItems([{ ingredient_id: '', quantity_ordered: '', unit_cost: '' }]);
    setIngSearches(['']); setCreateError(''); setShowCreate(true);
  };

  const createPO = async () => {
    if (!newBranchId) { setCreateError(w('selectBranch')); return; }
    const valid = newItems.filter(i => i.ingredient_id && i.quantity_ordered);
    if (!valid.length) { setCreateError(w('addOneIngredient')); return; }
    setCreating(true); setCreateError('');
    try {
      await api.post('/api/stock/purchase-orders', {
        branch_id: newBranchId,
        supplier_id: newSupplierId || undefined,
        expected_date: newExpected || undefined,
        notes: newNotes || undefined,
        items: valid.map(i => ({ ingredient_id: i.ingredient_id, quantity_ordered: Number(i.quantity_ordered), unit_cost: Number(i.unit_cost || 0) })),
      });
      setShowCreate(false); await load();
    } catch (e: any) { setCreateError(e.message ?? w('failedCreate')); }
    finally { setCreating(false); }
  };

  const markOrdered = async (po: PO) => {
    try { await api.patch(`/api/stock/purchase-orders/${po.id}`, { status: 'ordered' }); await load(); } catch { /* silent */ }
  };

  const deletePO = async (po: PO) => {
    // Confirmed by existing cancel button in the UI
    try { await api.delete(`/api/stock/purchase-orders/${po.id}`); setSelected(null); await load(); } catch { /* silent */ }
  };

  // ── GRN ──
  const openReceive = (po: PO) => {
    setGrnItems((po.purchase_order_items ?? []).map(item => ({
      ingredient_id:            item.ingredient_id,
      ingredient_name:          item.ingredients?.name ?? item.ingredient_name ?? w('unknown'),
      ingredient_unit:          item.ingredients?.unit ?? item.ingredient_unit ?? '',
      quantity_ordered:         item.quantity_ordered,
      quantity_received_so_far: item.quantity_received,
      quantity_receiving: '',
      unit_cost: String(item.unit_cost ?? ''),
    })));
    setGrnNotes(''); setReceiveError(''); setReceiveTarget(po);
  };

  const printPO = (po: PO) => {
    printDocument(purchaseOrderDocSpec({
      poNumber: po.po_number, orderDate: dateShort(po.order_date),
      expectedDate: po.expected_date ? dateShort(po.expected_date) : null,
      status: po.status, supplier: po.suppliers?.name ?? null,
      business: business ?? { name: 'ZapTill' }, currency,
      lines: (po.purchase_order_items ?? []).map(it => ({
        name: it.ingredients?.name ?? it.ingredient_name ?? PRINT_ITEM,
        unit: it.ingredients?.unit ?? it.ingredient_unit ?? '',
        ordered: Number(it.quantity_ordered) || 0, unitCost: Number(it.unit_cost) || 0,
      })),
      note: po.notes,
    }));
  };

  const printStoredGRN = (grn: StoredGRN) => {
    printDocument(grnDocSpec({
      grnNumber: grn.grn_number, date: dateShort(grn.created_at),
      poNumber: grn.purchase_orders?.po_number ?? selected?.po_number ?? null,
      supplier: selected?.suppliers?.name ?? null,
      business: business ?? { name: 'ZapTill' }, currency,
      lines: (grn.grn_items ?? []).map(i => ({
        name: i.ingredients?.name ?? PRINT_ITEM, unit: i.ingredients?.unit ?? '',
        received: Number(i.quantity_received) || 0, unitCost: Number(i.unit_cost) || 0,
      })),
      note: grn.notes,
    }));
  };

  const printGRN = (grnNumber: string, po: PO, filled: GRNEntry[], notes: string) => {
    printDocument(grnDocSpec({
      grnNumber, date: dateShort(new Date().toISOString()),
      poNumber: po.po_number, supplier: po.suppliers?.name ?? null,
      business: business ?? { name: 'ZapTill' }, currency,
      lines: filled.map(i => ({
        name: i.ingredient_name, unit: i.ingredient_unit,
        received: Number(i.quantity_receiving) || 0, unitCost: Number(i.unit_cost) || 0,
      })),
      note: notes,
    }));
  };

  const submitGRN = async (alsoPrint = false) => {
    if (!receiveTarget) return;
    const filled = grnItems.filter(i => i.quantity_receiving && Number(i.quantity_receiving) > 0);
    if (!filled.length) { setReceiveError(w('enterReceived')); return; }
    setReceiving(true); setReceiveError('');
    try {
      const grn = await api.post<{ grn_number: string }>('/api/stock/grn', {
        branch_id: receiveTarget.branch_id,
        purchase_order_id: receiveTarget.id,
        notes: grnNotes || undefined,
        // A413: each line's expiry date / batch number becomes a batch on Stock › Expiry.
        items: filled.map(i => ({ ingredient_id: i.ingredient_id, quantity_received: Number(i.quantity_receiving), unit_cost: i.unit_cost ? Number(i.unit_cost) : undefined,
          expiry_date: i.expiry_date || undefined, batch_no: i.batch_no?.trim() || undefined })),
      });
      if (alsoPrint && grn?.grn_number) printGRN(grn.grn_number, receiveTarget, filled, grnNotes);
      setReceiveTarget(null); await load();
    } catch (e: any) { setReceiveError(e.message ?? w('failedGrn')); }
    finally { setReceiving(false); }
  };

  // ── Cancel ──
  const cancelPO = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/api/stock/purchase-orders/${cancelTarget.id}/cancel`, { reason: cancelReason });
      setCancelTarget(null); setCancelReason(''); setSelected(null); await load();
    } catch (e: any) { showToast(e?.message ?? w('failedCancel'), 'error'); }
    finally { setCancelling(false); }
  };

  const runningTotal = newItems.reduce((s, i) => s + Number(i.quantity_ordered || 0) * Number(i.unit_cost || 0), 0);

  return (
    <>
      <Toast toast={toast} />
    <div className="flex-1 flex overflow-hidden">

      {/* ── PO List ── */}
      <div className={`flex-col border-e border-gray-800 ${selected ? 'hidden lg:flex lg:w-96 lg:flex-shrink-0' : 'flex flex-1'}`}>
        <div className="px-5 py-4 border-b border-gray-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-white font-semibold">{w('title')}</h2>
            <button onClick={openCreate} className="px-3 py-1.5 bg-swift hover:bg-swift-light text-black text-xs font-semibold rounded-lg transition-colors">{w('newPo')}</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map(([val, label]) => (
              <button key={val} onClick={() => setFilterStatus(val)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${filterStatus === val ? 'bg-swift text-black' : 'bg-gray-800 text-gray-400 hover:text-white'}`}>
                {w(label)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="py-16 text-center text-gray-500 text-sm">{c('loading')}</div>
          ) : pos.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-3xl mb-3">📦</p>
              <p className="text-gray-400 text-sm font-medium">{w('noPos')}</p>
              <p className="text-gray-600 text-xs mt-1">{w('noPosHelp')}</p>
            </div>
          ) : pos.map(po => {
            const sc = STATUS[po.status] ?? STATUS.draft;
            const isSelected = selected?.id === po.id;
            return (
              <div key={po.id}
                onClick={() => setSelected(isSelected ? null : po)}
                className={`px-5 py-4 border-b border-gray-800/60 cursor-pointer transition-colors ${isSelected ? 'bg-swift/5 border-s-2 border-s-swift' : 'hover:bg-gray-800/40'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-white font-semibold text-sm">{po.po_number}</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${sc.bg} ${sc.color}`}>{w(sc.label)}</span>
                    </div>
                    <p className="text-gray-500 text-xs mt-0.5">{po.suppliers?.name ?? w('noSupplier')} · {dateShort(po.order_date)}</p>
                    <p className="text-gray-400 text-xs mt-0.5">{w('nIngredients', { count: po.purchase_order_items?.length ?? 0 })}</p>
                  </div>
                  <div className="text-end flex-shrink-0">
                    <p className="text-white text-sm font-semibold" dir="ltr">{money(po.total_amount, currency)}</p>
                    {(po.status === 'ordered' || po.status === 'partial') && (
                      <div className="flex gap-1.5 mt-1.5 justify-end">
                        <button onClick={e => { e.stopPropagation(); openReceive(po); }}
                          className="text-xs bg-swift/10 text-swift-text hover:bg-swift/20 px-2 py-1 rounded transition-colors">{w('receive')}</button>
                        <button onClick={e => { e.stopPropagation(); setCancelTarget(po); setCancelReason(''); }}
                          className="text-xs text-gray-500 hover:text-red-400 px-2 py-1 rounded hover:bg-gray-800 transition-colors">{c('cancel')}</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── PO Detail Panel ── */}
      {selected && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-gray-800 flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
            <div>
              <button onClick={() => setSelected(null)} className="lg:hidden text-gray-400 hover:text-white text-xs mb-2 transition-colors">{w('backToList')}</button>
              <div className="flex items-center gap-3">
                <h2 className="text-white font-bold text-base">{selected.po_number}</h2>
                {(() => { const sc = STATUS[selected.status]; return <span className={`px-2 py-0.5 rounded text-xs font-medium ${sc.bg} ${sc.color}`}>{w(sc.label)}</span>; })()}
              </div>
              <p className="text-gray-500 text-xs mt-0.5">
                {selected.suppliers?.name ?? w('noSupplier')} · {dateShort(selected.order_date)}
                {selected.expected_date && w('expectedX', { date: dateShort(selected.expected_date) })}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {selected.status === 'draft' && (
                <>
                  <button onClick={() => markOrdered(selected)} className="px-3 py-1.5 bg-swift-strong hover:bg-swift-deep text-white text-xs font-semibold rounded-lg transition-colors">{w('markOrdered')}</button>
                  <button onClick={() => deletePO(selected)} className="px-3 py-1.5 bg-gray-800 hover:bg-red-500/20 text-red-400 text-xs font-semibold rounded-lg transition-colors">{c('delete')}</button>
                </>
              )}
              {(selected.status === 'ordered' || selected.status === 'partial') && (
                <>
                  <button onClick={() => openReceive(selected)} className="px-3 py-1.5 bg-swift hover:bg-swift-light text-black text-xs font-semibold rounded-lg transition-colors">{w('receiveGoods')}</button>
                  <button onClick={() => { setCancelTarget(selected); setCancelReason(''); }} className="px-3 py-1.5 bg-gray-800 hover:bg-red-500/10 text-red-400 text-xs font-semibold rounded-lg transition-colors">{w('cancelPo')}</button>
                </>
              )}
              <button onClick={() => printPO(selected)} className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold rounded-lg transition-colors">{w('printPo')}</button>
              <button onClick={() => setSelected(null)} className="text-gray-500 hover:text-white transition-colors text-lg ms-1">✕</button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
            <div>
              <p className="text-gray-500 text-xs font-semibold uppercase tracking-wider mb-3">{w('ingredientsOrdered')}</p>
              <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-800">
                        {ITEM_COLUMNS.map(([h, first, desk]) => (
                          <th key={h} className={`text-gray-500 text-xs px-4 py-2.5 uppercase tracking-wider font-semibold ${first ? 'text-start' : 'text-end'} ${desk ? DESK : ''}`}>{w(h)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(selected.purchase_order_items ?? []).map((item, idx) => {
                        const ing = ingMap[item.ingredient_id];
                        const name = ing?.name ?? item.ingredients?.name ?? item.ingredient_name ?? w('unknown');
                        const unit = ing?.unit ?? item.ingredients?.unit ?? item.ingredient_unit ?? '';
                        const fullyRcvd = item.quantity_received >= item.quantity_ordered;
                        return (
                          <Fragment key={item.id ?? idx}>
                          <tr className="border-b border-gray-800/50">
                            <td className="px-4 py-3">
                              <p className="text-white">{name}</p>
                              {(ing?.category ?? '') && <p className="text-gray-600 text-xs">{ing?.category}</p>}
                              <ViewMore open={more.isOpen(String(item.id ?? idx))} onClick={() => more.toggle(String(item.id ?? idx))} />
                            </td>
                            <td className={`px-4 py-3 text-end text-gray-300 ${DESK}`} dir="ltr">{item.quantity_ordered} {unit}</td>
                            <td className="px-4 py-3 text-end" dir="ltr">
                              <span className={fullyRcvd ? 'text-green-400' : item.quantity_received > 0 ? 'text-amber-400' : 'text-gray-600'}>
                                {item.quantity_received} {unit}
                              </span>
                            </td>
                            <td className={`px-4 py-3 text-end text-gray-300 ${DESK}`} dir="ltr">{money(item.unit_cost, currency)}</td>
                            <td className="px-4 py-3 text-end text-white font-medium" dir="ltr">{money(item.unit_cost * item.quantity_ordered, currency)}</td>
                          </tr>
                          <MoreRow open={more.isOpen(String(item.id ?? idx))} colSpan={3} items={[
                            [w('colOrdered'), `${item.quantity_ordered} ${unit}`],
                            [w('colUnitCost'), money(item.unit_cost, currency)],
                          ]} />
                          </Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-gray-700">
                        <td colSpan={4} className={`px-4 py-3 text-gray-500 text-xs font-semibold text-end ${DESK}`}>{w('total')}</td>
                        <td colSpan={2} className="sm:hidden px-4 py-3 text-gray-500 text-xs font-semibold text-end">{w('total')}</td>
                        <td className="px-4 py-3 text-end text-white font-bold" dir="ltr">{money(selected.total_amount, currency)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
            {selected.notes && (
              <div>
                <p className="text-gray-500 text-xs font-semibold uppercase tracking-wider mb-2">{w('notes')}</p>
                <p className="text-gray-300 text-sm whitespace-pre-line bg-gray-900 rounded-xl border border-gray-800 px-4 py-3">{selected.notes}</p>
              </div>
            )}
            {grns.length > 0 && (
              <div>
                <p className="text-gray-500 text-xs font-semibold uppercase tracking-wider mb-2">{w('grns')}</p>
                <div className="space-y-1.5">
                  {grns.map(g => (
                    <div key={g.id} className="flex items-center justify-between bg-gray-900 border border-gray-800 rounded-lg px-4 py-2.5">
                      <div>
                        <p className="text-white text-sm font-medium">{g.grn_number}</p>
                        <p className="text-gray-500 text-xs">{dateShort(g.created_at)} · {w('nItems', { count: g.grn_items?.length ?? 0 })}</p>
                      </div>
                      <button onClick={() => printStoredGRN(g)} className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold rounded-lg transition-colors">{w('reprint')}</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Create PO Modal ── */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-gray-800 flex-shrink-0">
              <h2 className="text-white font-semibold">{w('newTitle')}</h2>
              <p className="text-gray-500 text-xs mt-0.5">{w('newSub')}</p>
            </div>
            <div className="overflow-y-auto flex-1 px-4 sm:px-6 py-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('branch')} <span className="text-red-400">*</span></label>
                  <select value={newBranchId} onChange={e => setNewBranchId(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift">
                    <option value="">{w('selectBranchDots')}</option>
                    {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('supplier')}</label>
                  <select value={newSupplierId} onChange={e => setNewSupplierId(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift">
                    <option value="">{w('noSupplierOpt')}</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('expectedDelivery')}</label>
                  <input type="date" value={newExpected} onChange={e => setNewExpected(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift" />
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('notes')}</label>
                  <input type="text" placeholder={w('optional')} value={newNotes} onChange={e => setNewNotes(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-gray-400 text-xs font-semibold uppercase tracking-wider">{w('toOrder')}</p>
                  <button onClick={addLine} className="text-swift-text hover:text-swift-text-hover text-xs font-medium transition-colors">{w('addLine')}</button>
                </div>
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 mb-1.5">
                  <p className="col-span-5 text-gray-600 text-xs">{w('colIngredient')}</p>
                  <p className="col-span-3 text-gray-600 text-xs">{w('quantity')}</p>
                  <p className="col-span-3 text-gray-600 text-xs">{w('unitCostCur', { currency })}</p>
                  <div className="col-span-1" />
                </div>
                <div className="space-y-2">
                  {newItems.map((item, idx) => {
                    const selIng = ingredients.find(i => i.id === item.ingredient_id);
                    const srch   = ingSearches[idx] ?? '';
                    const opts   = ingredients.filter(i => !srch || i.name.toLowerCase().includes(srch.toLowerCase()) || (i.category ?? '').toLowerCase().includes(srch.toLowerCase()));
                    return (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                        <div className="col-span-12 sm:col-span-5 relative">
                          {selIng ? (
                            <div className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-white text-sm truncate">{selIng.name}</p>
                                <p className="text-gray-500 text-xs">{selIng.unit}{selIng.category ? ` · ${selIng.category}` : ''}</p>
                              </div>
                              <button onClick={() => clearIngredient(idx)} className="text-gray-600 hover:text-white text-xs flex-shrink-0 transition-colors">✕</button>
                            </div>
                          ) : (
                            <div className="relative">
                              <input type="text" placeholder={w('searchIngredient')}
                                value={srch}
                                onChange={e => setIngSearches(p => p.map((s, i) => i === idx ? e.target.value : s))}
                                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                              />
                              {srch && opts.length > 0 && (
                                <div className="absolute top-full inset-x-0 mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-20 max-h-48 overflow-y-auto">
                                  {opts.slice(0, 20).map(ing => (
                                    <button key={ing.id} onClick={() => selectIngredient(idx, ing.id)}
                                      className="w-full text-start px-3 py-2 hover:bg-gray-700 transition-colors">
                                      <p className="text-white text-sm">{ing.name}</p>
                                      <p className="text-gray-500 text-xs">{ing.unit}{ing.category ? ` · ${ing.category}` : ''}</p>
                                    </button>
                                  ))}
                                </div>
                              )}
                              {srch && opts.length === 0 && (
                                <div className="absolute top-full inset-x-0 mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-20 px-3 py-3">
                                  <p className="text-gray-500 text-xs">{w('noMatch')}</p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <p className="sm:hidden text-gray-600 text-xs mb-1">{w('quantity')}</p>
                          <div className="relative">
                            <input type="number" min="0.01" step="0.01" placeholder="0"
                              value={item.quantity_ordered}
                              onChange={e => setNewItems(p => p.map((it, i) => i === idx ? { ...it, quantity_ordered: e.target.value } : it))}
                              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                            />
                            {selIng && <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs pointer-events-none">{selIng.unit}</span>}
                          </div>
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <p className="sm:hidden text-gray-600 text-xs mb-1">{w('unitCostCur', { currency })}</p>
                          <input type="number" min="0" step="0.01" placeholder="0.00"
                            value={item.unit_cost}
                            onChange={e => setNewItems(p => p.map((it, i) => i === idx ? { ...it, unit_cost: e.target.value } : it))}
                            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1 flex items-center justify-center pt-6 sm:pt-2">
                          {newItems.length > 1 && (
                            <button onClick={() => removeLine(idx)} className="text-gray-600 hover:text-red-400 transition-colors text-base">✕</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {runningTotal > 0 && (
                  <div className="flex justify-end mt-3 pt-3 border-t border-gray-800">
                    <div className="text-end">
                      <p className="text-gray-500 text-xs">{w('estimatedTotal')}</p>
                      <p className="text-white font-bold text-lg" dir="ltr">{money(runningTotal, currency)}</p>
                    </div>
                  </div>
                )}
              </div>
              {createError && <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{createError}</p>}
            </div>
            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3 flex-shrink-0">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors">{c('cancel')}</button>
              <button onClick={createPO} disabled={creating}
                className="px-5 py-2 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold rounded-lg transition-colors">
                {creating ? w('creating') : w('createDraft')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Receive Goods Modal ── */}
      {receiveTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-gray-800 flex-shrink-0">
              <h2 className="text-white font-semibold">{w('receiveGoods')}</h2>
              <p className="text-gray-500 text-xs mt-0.5">{w('receiveHelp', { number: receiveTarget.po_number })}</p>
            </div>
            <div className="overflow-y-auto flex-1 px-6 py-4 space-y-3">
              {grnItems.map((item, idx) => {
                const remaining = item.quantity_ordered - item.quantity_received_so_far;
                return (
                  <div key={item.ingredient_id} className="bg-gray-800/50 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-white font-medium text-sm">{item.ingredient_name}</p>
                        <p className="text-gray-500 text-xs mt-0.5">
                          {w('orderedX', { qty: `${item.quantity_ordered} ${item.ingredient_unit}` })}
                          {item.quantity_received_so_far > 0 && w('alreadyReceived', { qty: `${item.quantity_received_so_far} ${item.ingredient_unit}` })}
                        </p>
                      </div>
                      {remaining > 0
                        ? <span className="text-amber-400 text-xs bg-amber-500/10 px-2 py-0.5 rounded">{w('outstanding', { qty: `${remaining} ${item.ingredient_unit}` })}</span>
                        : <span className="text-green-400 text-xs bg-green-500/10 px-2 py-0.5 rounded">{w('fullyReceived')}</span>
                      }
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-gray-500 text-xs mb-1">{w('qtyNow', { unit: item.ingredient_unit })}</label>
                        <input type="number" min="0" step="0.01"
                          placeholder={remaining > 0 ? w('upTo', { count: remaining }) : '0'}
                          value={item.quantity_receiving}
                          onChange={e => setGrnItems(p => p.map((gi, i) => i === idx ? { ...gi, quantity_receiving: e.target.value } : gi))}
                          className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                        />
                      </div>
                      <div>
                        <label className="block text-gray-500 text-xs mb-1">{w('unitCostOptional')}</label>
                        <input type="number" min="0" step="0.01" placeholder="0.00"
                          value={item.unit_cost}
                          onChange={e => setGrnItems(p => p.map((gi, i) => i === idx ? { ...gi, unit_cost: e.target.value } : gi))}
                          className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                        />
                      </div>
                      <div>
                        <label className="block text-gray-500 text-xs mb-1">{w('expiryOptional')}</label>
                        <input type="date" value={item.expiry_date ?? ''}
                          onChange={e => setGrnItems(p => p.map((gi, i) => i === idx ? { ...gi, expiry_date: e.target.value } : gi))}
                          className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                        />
                      </div>
                      <div>
                        <label className="block text-gray-500 text-xs mb-1">{w('batchOptional')}</label>
                        <input value={item.batch_no ?? ''} maxLength={60}
                          onChange={e => setGrnItems(p => p.map((gi, i) => i === idx ? { ...gi, batch_no: e.target.value } : gi))}
                          className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              <div>
                <label className="block text-gray-500 text-xs mb-1.5">{w('grnNotes')}</label>
                <input type="text" placeholder={w('grnPlaceholder')}
                  value={grnNotes} onChange={e => setGrnNotes(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift" />
              </div>
              {receiveError && <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{receiveError}</p>}
            </div>
            <div className="px-6 py-4 border-t border-gray-800 flex gap-3 flex-shrink-0">
              <button onClick={() => setReceiveTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors">{c('cancel')}</button>
              <button onClick={() => submitGRN(false)} disabled={receiving}
                className="flex-1 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-gray-200 text-sm font-semibold py-2.5 rounded-lg transition-colors">
                {receiving ? c('saving') : w('confirmReceipt')}
              </button>
              <button onClick={() => submitGRN(true)} disabled={receiving}
                className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold py-2.5 rounded-lg transition-colors">
                {receiving ? c('saving') : w('confirmPrint')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Cancel Modal ── */}
      {cancelTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-5 border-b border-gray-800">
              <h2 className="text-white font-semibold">{w('cancelTitle')}</h2>
              <p className="text-gray-500 text-xs mt-0.5">{cancelTarget.po_number}</p>
            </div>
            <div className="px-6 py-5 space-y-4">
              {cancelTarget.status === 'partial' && (
                <div className="flex gap-3 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                  <span className="text-amber-400 flex-shrink-0">⚠️</span>
                  <p className="text-amber-300 text-sm">{w('partialA')} <strong>{w('partialB')}</strong>{w('partialC')}</p>
                </div>
              )}
              <p className="text-gray-300 text-sm">{w('cancelAskA')} <span className="text-white font-semibold">{cancelTarget.po_number}</span>{w('cancelAskB')}</p>
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('reasonOptional')}</label>
                <input type="text" placeholder={w('reasonPlaceholder')}
                  value={cancelReason} onChange={e => setCancelReason(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && cancelPO()} autoFocus
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-red-500" />
              </div>
            </div>
            <div className="flex gap-3 px-6 pb-6 pt-3 border-t border-gray-800">
              <button onClick={() => setCancelTarget(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors">{w('keepPo')}</button>
              <button onClick={cancelPO} disabled={cancelling}
                className="flex-1 bg-red-500 hover:bg-red-400 disabled:opacity-50 text-white font-semibold text-sm py-2.5 rounded-lg transition-colors">
                {cancelling ? w('cancelling') : w('cancelPo')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}