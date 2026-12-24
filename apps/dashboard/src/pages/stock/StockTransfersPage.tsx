import { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useBusiness } from '../../context/BusinessContext';
import { useBranch } from '../../context/BranchContext';
import { printDocument } from '../../lib/printDocument';
import { transferDocSpec } from '../../lib/documentSpecs';
import { dateShort } from '../../lib/format';
import { receiptSeed, receiptLines } from '../../lib/transferReceipt';   // A608 part 3
import { businessTerms } from '@zaptill/core/businessTerms';   // A608 part 3
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4 (the printed notes stay English)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_TRANSFERS_WORDS } from '@zaptill/core/words/office/catalogue/transfers';
import { TERMS_WORDS } from '@zaptill/core/words/terms';

interface Product { id: string; name: string; }
interface Branch  { id: string; name: string; }

interface TransferItem {
  product_id: string;
  quantity: number;
  quantity_received?: number | null;
  products: { name: string };
}

interface Transfer {
  id: string;
  transfer_number: string;
  from_branch_id: string;
  from_branch_name: string;
  to_branch_id: string;
  to_branch_name: string;
  status: 'pending' | 'in_transit' | 'received' | 'cancelled';
  notes: string | null;
  receipt_note?: string | null;
  created_at: string;
  despatched_by: string | null;
  stock_transfer_items: TransferItem[];
}

// label = a CATALOGUE_TRANSFERS_WORDS key (the status stays its English value)
const STATUS_CONFIG: Record<string, { label: keyof typeof CATALOGUE_TRANSFERS_WORDS.en; cls: string }> = {
  pending:    { label: 'statusPending',   cls: 'bg-gray-700 text-gray-300' },
  in_transit: { label: 'statusInTransit', cls: 'bg-blue-500/10 text-blue-400' },
  received:   { label: 'statusReceived',  cls: 'bg-green-500/10 text-green-400' },
  cancelled:  { label: 'statusCancelled', cls: 'bg-red-500/10 text-red-400' },
};
/** The printed despatch / received note stays English — its line name falls back to this. */
const PRINT_ITEM = 'Item';

export default function StockTransfersPage() {
  usePageLanguage();
  const w = useWords(CATALOGUE_TRANSFERS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const termWords = useWords(TERMS_WORDS);
  const { user } = useAuth();
  const { business } = useBusiness();

  // Reprint a transfer document via the shared spec builder (received note once
  // received, else a despatch note).
  const printTransferDoc = (t: Transfer) => {
    printDocument(transferDocSpec({
      number: t.transfer_number,
      date: new Date(t.created_at).toLocaleDateString('en-KE'),
      from: t.from_branch_name, to: t.to_branch_name, status: t.status, received: t.status === 'received',
      business: business ?? { name: 'ZapTill' },
      lines: t.stock_transfer_items.map(it => ({
        name: it.products?.name ?? PRINT_ITEM, sent: Number(it.quantity) || 0, received: it.quantity_received,
      })),
      note: t.receipt_note || t.notes || undefined,
    }));
  };
  const { activeBranchId } = useBranch();

  const [transfers, setTransfers]   = useState<Transfer[]>([]);
  const [branches, setBranches]     = useState<Branch[]>([]);
  const [products, setProducts]     = useState<Product[]>([]);
  const [loading, setLoading]       = useState(true);
  const [expanded, setExpanded]     = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm]             = useState({ from_branch_id: '', to_branch_id: '', notes: '' });
  const [lines, setLines]           = useState<{ product_id: string; quantity: string }[]>([
    { product_id: '', quantity: '' },
  ]);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating]       = useState(false);

  // Row status actions (A144)
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [actionErr, setActionErr]     = useState<{ id: string; msg: string } | null>(null);
  // A203: in-app confirmation for the same-user separation-of-duty override,
  // replacing a native window.confirm() that blocked the page (and automation),
  // which made "Mark received" look like it hung.
  const [sameUserPrompt, setSameUserPrompt] = useState<{ t: Transfer; status: 'in_transit' | 'received' | 'cancelled'; msg: string } | null>(null);
  // A204: cancelling needs a reason; capture it in an in-app modal (no native confirm).
  const [cancelPrompt, setCancelPrompt] = useState<{ t: Transfer; reason: string } | null>(null);
  // A608 part 3 (owner, 2026-10-30: receiving a transfer line by line is the one feature of the retired manager portal the
  // dashboard needs): the receive step — each line's sent and received (received starts at sent, may be lowered to 0), a
  // note, then what arrived is recorded (stock gets what arrived, not what was sent). Its printed received note too.
  const [rxTarget, setRxTarget] = useState<Transfer | null>(null);
  const [rxLines, setRxLines]   = useState<Record<string, string>>({});
  const [rxNote, setRxNote]     = useState('');
  const [rxError, setRxError]   = useState('');
  const [rxBusy, setRxBusy]     = useState(false);
  const [rxSameUser, setRxSameUser] = useState(false);   // A203: they despatched it — receiving is recorded as an override
  const words = businessTerms(business?.type, termWords);   // A573 words, shown only

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tData, bData, pData] = await Promise.all([
        api.get<Transfer[]>(activeBranchId ? `/api/stock/transfers?branch_id=${activeBranchId}` : '/api/stock/transfers'),
        api.get<Branch[]>('/api/branches'),
        api.get<Product[]>('/api/products?status=active'),
      ]);
      setTransfers(tData);
      setBranches(bData);
      setProducts(Array.isArray(pData) ? pData : []);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => { load(); }, [load]);

  // A564: opened from Analytics' "Start a transfer →" (A565: ?from=&to=&products=) — the new transfer opens with the two
  // branches and the items filled in and the quantities LEFT BLANK (the owner's call). Once, after the lists load.
  const [params] = useSearchParams();
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || loading) return;
    const from = params.get('from') ?? '', to = params.get('to') ?? '';
    if (!from || !to || from === to) return;
    prefilled.current = true;
    const known = new Set(products.map(p => p.id));
    const picked = (params.get('products') ?? '').split(',').filter(id => known.has(id)).slice(0, 20);
    setForm({ from_branch_id: branches.some(b => b.id === from) ? from : '', to_branch_id: branches.some(b => b.id === to) ? to : '', notes: '' });
    setLines(picked.length ? picked.map(id => ({ product_id: id, quantity: '' })) : [{ product_id: '', quantity: '' }]);
    setCreateError('');
    setShowCreate(true);
  }, [loading, params, products, branches]);

  // Advance a transfer along its state machine (pending → in_transit → received,
  // or → cancelled). The server owns the allowed transitions and the stock
  // effects; the UI only offers valid next moves and surfaces the two 409s:
  // an out-of-state move, and the separation-of-duty block on self-receipt.
  async function advance(
    t: Transfer,
    status: 'in_transit' | 'received' | 'cancelled',
    allowSameUser = false,
    reason?: string,
  ) {
    setActioningId(t.id);
    setActionErr(null);
    try {
      // A204: cancelling requires a reason (server returns 400 reason_required
      // without one). Include it when provided; the cancel modal always supplies it.
      const body: Record<string, unknown> = { status };
      if (allowSameUser) body.allow_same_user = true;
      if (reason) body.reason = reason;
      await api.patch(`/api/stock/transfers/${t.id}/status`, body);
      await load();
    } catch (e: any) {
      if (e?.code === 'same_user_receipt' && !allowSameUser) {
        // Open the in-app modal; the user completes the override there (no native
        // dialog to block the page / tests). The modal calls advance(t, status, true).
        setSameUserPrompt({ t, status, msg: e?.message ?? w('youDespatched') });
      } else {
        setActionErr({ id: t.id, msg: e?.message ?? w('couldNotUpdate') });
      }
    } finally {
      setActioningId(null);
    }
  }

  const addLine = () => setLines(l => [...l, { product_id: '', quantity: '' }]);

  // A203: decide the same-user case on the CLIENT, before any server call. If the
  // current user despatched this transfer, open the in-app modal directly — we
  // never fire the allowSameUser=false request, so the server's 409 (and any
  // native dialog that could gate it) is never reached. A different user marks it
  // received straight through. Makes the flow impossible to hang on a dialog.
  // A608 part 3: "Mark received" opens the receive step (it used to record everything sent as arrived, in one go).
  const markReceived = (t: Transfer) => {
    setRxLines(receiptSeed(t.stock_transfer_items.map(it => ({ product_id: it.product_id, quantity: it.quantity }))));
    setRxNote(''); setRxError('');
    setRxSameUser(!!(t.despatched_by && user?.id && t.despatched_by === user.id));
    setRxTarget(t);
  };

  const printReceivedNote = (t: Transfer, receivedById: Record<string, number>, note: string) => {
    printDocument(transferDocSpec({
      number: t.transfer_number, date: new Date().toLocaleDateString('en-KE'),
      from: t.from_branch_name, to: t.to_branch_name, status: 'received', received: true,
      business: business ?? { name: 'ZapTill' },
      lines: t.stock_transfer_items.map(it => ({
        name: it.products?.name ?? PRINT_ITEM, sent: Number(it.quantity) || 0, received: receivedById[it.product_id] ?? 0,
      })),
      note: note || undefined,
    }));
  };

  const submitReceipt = async (alsoPrint = false) => {
    const t = rxTarget;
    if (!t) return;
    // 0..sent on each line — the cloud checks the same; this says which line first.
    const lines = receiptLines(t.stock_transfer_items.map(it => ({ product_id: it.product_id, quantity: it.quantity, name: it.products?.name })), rxLines);
    if (lines.ok === false) { setRxError(lines.error); return; }
    const note = rxNote.trim();
    setRxBusy(true); setRxError('');
    try {
      await api.patch(`/api/stock/transfers/${t.id}/status`, {
        status: 'received', received_items: lines.received_items, receipt_note: note || undefined,
        ...(rxSameUser ? { allow_same_user: true } : {}),
      });
      if (alsoPrint) {
        const byId: Record<string, number> = {};
        lines.received_items.forEach(r => { byId[r.product_id] = r.quantity_received; });
        printReceivedNote(t, byId, note);
      }
      setRxTarget(null);
      await load();
    } catch (e: any) {
      // A203: the cloud knows who despatched it — say so, and the next Confirm records the override.
      if (e?.code === 'same_user_receipt' && !rxSameUser) { setRxSameUser(true); setRxError(e?.message ?? w('youDespatched')); }
      else setRxError(e?.message ?? w('couldNotReceive'));
    } finally { setRxBusy(false); }
  };
  const removeLine = (i: number) => setLines(l => l.filter((_, idx) => idx !== i));
  const updateLine = (i: number, field: string, val: string) =>
    setLines(l => l.map((item, idx) => idx === i ? { ...item, [field]: val } : item));

  const create = async () => {
    if (!form.from_branch_id || !form.to_branch_id) { setCreateError(w('selectBoth')); return; }
    if (form.from_branch_id === form.to_branch_id) { setCreateError(w('mustDiffer')); return; }
    const valid = lines.filter(l => l.product_id && Number(l.quantity) > 0);
    if (!valid.length) { setCreateError(w('addOneItem')); return; }

    setCreating(true); setCreateError('');
    try {
      await api.post('/api/stock/transfers', {
        from_branch_id: form.from_branch_id,
        to_branch_id: form.to_branch_id,
        notes: form.notes || null,
        items: valid.map(l => ({ product_id: l.product_id, quantity: Number(l.quantity) })),
      });
      setShowCreate(false);
      setForm({ from_branch_id: '', to_branch_id: '', notes: '' });
      setLines([{ product_id: '', quantity: '' }]);
      await load();
    } catch (e: any) {
      setCreateError(e?.message ?? w('transferFailed'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-white">{w('title')}</h1>
          <p className="text-gray-500 text-sm mt-0.5">{w('sub')}</p>
        </div>
        <button
          onClick={() => { setCreateError(''); setShowCreate(true); }}
          className="flex items-center gap-2 bg-swift hover:bg-swift-light text-black font-semibold text-sm px-4 py-2 rounded-lg transition-colors"
        >
          {w('newTransfer')}
        </button>
      </div>

      {/* Transfer list */}
      <div className="space-y-2">
        {loading ? (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 sm:p-12 text-center text-gray-500 text-sm">{c('loading')}</div>
        ) : transfers.length === 0 ? (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 sm:p-12 text-center">
            <p className="text-3xl mb-3">🔄</p>
            <p className="text-white font-medium mb-1">{w('noTransfers')}</p>
            <p className="text-gray-500 text-sm">{w('createHelp')}</p>
          </div>
        ) : transfers.map(t => {
          const st = STATUS_CONFIG[t.status];
          const isOpen = expanded === t.id;
          return (
            <div
              key={t.id}
              className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden"
            >
              <div
                onClick={() => setExpanded(isOpen ? null : t.id)}
                className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-4 cursor-pointer hover:bg-gray-800/30 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${st.cls}`}>
                    {w(st.label)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-white font-semibold text-sm">{t.transfer_number}</p>
                    <p className="text-gray-500 text-xs mt-0.5">
                      {t.from_branch_name} → {t.to_branch_name}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:flex-shrink-0">
                  <button onClick={(e) => { e.stopPropagation(); printTransferDoc(t); }}
                    className="text-xs font-medium px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors">
                    {w('print')}
                  </button>
                  <span className="text-gray-400 text-xs">{w('nItems', { count: t.stock_transfer_items.length })}</span>
                  <span className="text-gray-500 text-xs">{dateShort(t.created_at)}</span>
                  <span className="text-gray-600 text-xs">{isOpen ? '▲' : '▼'}</span>
                </div>
              </div>

              {isOpen && (
                <div className="px-4 sm:px-5 pb-4 border-t border-gray-800">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs mt-3">
                      <thead>
                        <tr className="text-gray-500 uppercase tracking-wide">
                          <th className="text-start pb-2">{words.product}</th>
                          <th className="text-end pb-2">{w('sent')}</th>
                          <th className="text-end pb-2">{w('received')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.stock_transfer_items.map((item, i) => {
                          const rec = item.quantity_received;
                          const short = rec != null && Number(rec) < Number(item.quantity);
                          return (
                            <tr key={i} className="border-t border-gray-800/50">
                              <td className="py-1.5 text-gray-300">{item.products?.name ?? item.product_id}</td>
                              <td className="py-1.5 text-white text-end font-medium" dir="ltr">{item.quantity}</td>
                              <td dir="ltr" className={`py-1.5 text-end font-medium ${rec == null ? 'text-gray-600' : short ? 'text-amber-400' : 'text-white'}`}>
                                {rec == null ? '—' : rec}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {t.notes && <p className="text-gray-500 text-xs mt-3 italic">{w('despatchNote', { note: t.notes })}</p>}
                  {t.receipt_note && <p className="text-amber-400/90 text-xs mt-1 italic">{w('receiptNote', { note: t.receipt_note })}</p>}

                  {(t.status === 'pending' || t.status === 'in_transit') && (
                    <div className="flex items-center gap-2 mt-4">
                      {t.status === 'pending' && (
                        <button
                          disabled={actioningId === t.id}
                          onClick={() => advance(t, 'in_transit')}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-swift-strong hover:bg-swift-deep disabled:opacity-40 text-white transition-colors"
                        >{w('markInTransit')}</button>
                      )}
                      {t.status === 'in_transit' && (
                        <button
                          disabled={actioningId === t.id}
                          onClick={() => markReceived(t)}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-swift-strong hover:bg-swift-deep disabled:opacity-40 text-white transition-colors"
                        >{w('markReceived')}</button>
                      )}
                      <button
                        disabled={actioningId === t.id}
                        onClick={() => setCancelPrompt({ t, reason: '' })}
                        className="text-xs px-3 py-1.5 rounded-lg border border-gray-700 text-gray-400 hover:border-gray-600 hover:text-gray-200 disabled:opacity-40 transition-colors"
                      >{c('cancel')}</button>
                    </div>
                  )}
                  {actionErr?.id === t.id && (
                    <p className="text-red-400 text-xs mt-2">{actionErr.msg}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── A608 part 3: RECEIVE STEP — line by line ─────────────────────────────── */}
      {rxTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" data-testid="transfer-receive">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-800 flex-shrink-0">
              <div className="min-w-0">
                <h2 className="text-white font-semibold text-base">{w('receiveX', { number: rxTarget.transfer_number })}</h2>
                <p className="text-gray-500 text-xs mt-0.5">{w('fromToEnter', { from: rxTarget.from_branch_name, to: rxTarget.to_branch_name })}</p>
              </div>
              <button onClick={() => setRxTarget(null)} disabled={rxBusy} className="text-gray-500 hover:text-white text-lg">✕</button>
            </div>
            <div className="overflow-auto flex-1 px-6 py-5 space-y-3">
              <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-center text-[10px] uppercase tracking-wider text-gray-500">
                <span>{words.product}</span><span className="text-end w-14">{w('sent')}</span><span className="text-end w-20 pe-1">{w('received')}</span>
              </div>
              {rxTarget.stock_transfer_items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2 items-center text-sm">
                  <span className="text-gray-300 min-w-0 truncate">{it.products?.name ?? w('item')}</span>
                  <span className="text-gray-400 tabular-nums text-end w-14" dir="ltr">{it.quantity}</span>
                  <input type="number" min={0} max={it.quantity} step="any" data-testid="transfer-received-qty"
                    value={rxLines[it.product_id] ?? ''}
                    onChange={e => setRxLines(prev => ({ ...prev, [it.product_id]: e.target.value }))}
                    dir="ltr" className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-white text-sm text-end outline-none focus:border-swift" />
                </div>
              ))}
              <textarea value={rxNote} onChange={e => setRxNote(e.target.value)} rows={2} data-testid="transfer-receipt-note"
                placeholder={w('rxNotePlaceholder')}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-swift" />
              {rxSameUser && (
                <p className="text-amber-400 text-xs">{w('sameUserNote')}</p>
              )}
              {rxError && <p className="text-red-400 text-xs" data-testid="transfer-receive-error">{rxError}</p>}
            </div>
            <div className="flex flex-wrap gap-2 justify-end px-6 py-4 border-t border-gray-800">
              <button onClick={() => setRxTarget(null)} disabled={rxBusy}
                className="text-xs px-3 py-1.5 rounded-lg text-gray-400 hover:text-white disabled:opacity-40 transition-colors">{c('cancel')}</button>
              <button onClick={() => void submitReceipt(false)} disabled={rxBusy}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-200 transition-colors">
                {rxBusy ? w('receiving') : w('confirmReceived')}
              </button>
              <button onClick={() => void submitReceipt(true)} disabled={rxBusy}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-swift-strong hover:bg-swift-deep disabled:opacity-40 text-white transition-colors">
                {rxBusy ? w('receiving') : w('confirmPrint')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CREATE MODAL ──────────────────────────────────────────────────────── */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-800 flex-shrink-0">
              <h2 className="text-white font-semibold text-base">{w('newStockTransfer')}</h2>
              <button onClick={() => setShowCreate(false)} className="text-gray-500 hover:text-white text-lg">✕</button>
            </div>

            <div className="overflow-auto flex-1 px-6 py-5 space-y-4">
              <p className="text-gray-400 text-sm">{w('immediateHelp')}</p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('fromBranch')}</label>
                  <select
                    className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                    value={form.from_branch_id}
                    onChange={e => setForm(f => ({ ...f, from_branch_id: e.target.value }))}
                  >
                    <option value="">{w('select')}</option>
                    {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('toBranch')}</label>
                  <select
                    className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                    value={form.to_branch_id}
                    onChange={e => setForm(f => ({ ...f, to_branch_id: e.target.value }))}
                  >
                    <option value="">{w('select')}</option>
                    {branches
                      .filter(b => b.id !== form.from_branch_id)
                      .map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>

              {/* Line items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs text-gray-500 uppercase tracking-wide">{w('items')}</label>
                  <button onClick={addLine} className="text-xs text-swift-text hover:text-swift-text-hover">{w('addRow')}</button>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2 text-xs text-gray-500 uppercase tracking-wide px-1">
                    <span className="col-span-7 sm:col-span-8">{words.product}</span>
                    <span className="col-span-4 sm:col-span-3 text-end">{w('quantity')}</span>
                    <span className="col-span-1"></span>
                  </div>
                  {lines.map((line, i) => (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-7 sm:col-span-8">
                        <select
                          className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-2 py-2 outline-none focus:border-swift"
                          value={line.product_id}
                          onChange={e => updateLine(i, 'product_id', e.target.value)}
                        >
                          <option value="">{w('selectProduct', { product: words.product.toLowerCase() })}</option>
                          {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-3">
                        <input
                          type="number"
                          min="1"
                          dir="ltr" className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-2 py-2 outline-none focus:border-swift text-end"
                          value={line.quantity}
                          onChange={e => updateLine(i, 'quantity', e.target.value)}
                          placeholder="0"
                        />
                      </div>
                      <div className="col-span-1 flex justify-center">
                        {lines.length > 1 && (
                          <button onClick={() => removeLine(i)} className="text-gray-600 hover:text-red-400 text-sm">✕</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('notes')}</label>
                <input
                  className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder={w('reasonPlaceholder')}
                />
              </div>

              {createError && <p className="text-red-400 text-sm">{createError}</p>}
            </div>

            <div className="flex gap-3 px-6 pb-6 pt-3 flex-shrink-0 border-t border-gray-800">
              <button
                onClick={() => setShowCreate(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors"
              >
                {c('cancel')}
              </button>
              <button
                onClick={create}
                disabled={creating}
                className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-50 text-black font-semibold text-sm py-2.5 rounded-lg transition-colors"
              >
                {creating ? w('transferring') : w('transferStock')}
              </button>
            </div>
          </div>
        </div>
      )}
      {sameUserPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">
            <h3 className="text-white font-semibold text-lg mb-2">{w('confirmOwn')}</h3>
            <p className="text-gray-400 text-sm mb-5">{sameUserPrompt.msg}</p>
            <div className="flex gap-3">
              <button
                onClick={() => setSameUserPrompt(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors"
              >{w('notNow')}</button>
              <button
                onClick={() => { const p = sameUserPrompt; setSameUserPrompt(null); void advance(p.t, p.status, true); }}
                className="flex-1 bg-swift hover:bg-swift-light text-black font-semibold text-sm py-2.5 rounded-lg transition-colors"
              >{w('proceedRecord')}</button>
            </div>
          </div>
        </div>
      )}

      {/* A204: cancel a transfer with a required reason (no native confirm). */}
      {cancelPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">
            <h3 className="text-white font-semibold text-lg mb-2">{w('cancelAsk')}</h3>
            <p className="text-gray-400 text-sm mb-4">{w('cancelHelp')}</p>
            <textarea
              autoFocus
              value={cancelPrompt.reason}
              onChange={e => setCancelPrompt(p => p ? { ...p, reason: e.target.value } : p)}
              placeholder={w('cancelReasonPlaceholder')}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-500 resize-none h-20 mb-4"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setCancelPrompt(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors"
              >{w('keepTransfer')}</button>
              <button
                disabled={!cancelPrompt.reason.trim()}
                onClick={() => { const p = cancelPrompt; setCancelPrompt(null); void advance(p.t, 'cancelled', false, p.reason.trim()); }}
                className="flex-1 bg-red-500 hover:bg-red-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 rounded-lg transition-colors"
              >{w('cancelTransfer')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
