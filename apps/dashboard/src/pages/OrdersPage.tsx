/**
 * OrdersPage — owner-dashboard order history (A187, Phase 1: read-only view).
 *
 * The cloud order-history/void machinery existed only on the POS surfaces
 * (POSOrderHistoryTab, bound to usePOSAuth) and the manager dashboard — the OWNER
 * dashboard had no way to see orders at all. This page fills the view half using
 * the owner's own auth: GET /api/orders already scopes by owner-vs-staff
 * (branchScope), so an owner sees every branch's orders with no server change.
 *
 * Gated on `orders.view_all`. Void (sales.void) and Refund (sales.refund — A490, was orders.void for both) are here: the owner approves their own; a manager types
 * their own PIN (A444). A444 also: an opened row lists the order's items, and Reprint is offered as the cloud allows.
 */
import { useState, useEffect, useCallback, Fragment } from 'react';
import { reportPresets, activePreset } from '../lib/reportPeriods';   // A497: Today · Yesterday · This week … (local Kenya days)
import { api } from '../lib/api';
import { usePermissions } from '../context/PermissionsContext';
import { isRefunded } from './orderRefund';
import { reprintOrderReceipt } from '../lib/reprintReceipt';
import OrderItems from '../components/OrderItems';   // A444
import { parseReversalRules, DEFAULT_VOID_WINDOW_MINUTES } from '@zaptill/core/reversalRules';
import { DESK, useRowMore, ViewMore, MoreRow } from '../components/RowMore';   // A464
import { money, dayTime } from '../lib/format';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { DAILY_PRINTING_WORDS } from '@zaptill/core/words/office/daily/printing';
import { useMethodWords } from '@zaptill/ui/methodWords';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_ORDERS_WORDS } from '@zaptill/core/words/office/daily/orders';

/** A date preset's English label (its identity, lib/reportPeriods) → its common word. */
const PRESET_WORD: Record<string, 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth'> = {
  'Today': 'today', 'Yesterday': 'yesterday', 'This week': 'thisWeek', 'Last week': 'lastWeek', 'This month': 'thisMonth', 'Last month': 'lastMonth',
};
/** The "every date" choice's identity (its testid and the picked preset); shown as w('allDates'). */
const ALL_DATES = 'All dates';
const STATUS_WORD = { completed: 'status_completed', voided: 'status_voided', pending: 'status_pending', refunded: 'status_refunded' } as const;
const TYPE_WORD = { dine_in: 'type_dine_in', takeaway: 'type_takeaway', delivery: 'type_delivery' } as const;

/** A497: the start and end of a local calendar day ('YYYY-MM-DD'), as instants for the cloud's created_at filter. */
function localDayStart(day: string): Date { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 0, 0, 0, 0); }
function localDayEnd(day: string): Date { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999); }

interface Payment { method: string; amount: number; status: string; }
interface Order {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  subtotal: number;
  total: number;
  discount_amount: number;
  customer_name: string | null;
  created_at: string;
  branch_id: string | null;
  payments: Payment[];
}
/** can_reprint — 0.6.37: a manager or the owner (the cloud decides; a cashier never reprints). */
interface OrdersResponse { orders: Order[]; total: number; can_reprint?: boolean; }

const PAGE_SIZE = 25;

const ageMin = (iso: string) => (Date.now() - new Date(iso).getTime()) / 60000;

/** Owner login carries isOwner in the token; owners may void at any age. */
function currentUserIsOwner(): boolean {
  try {
    const t = localStorage.getItem('swiftpos_access_token');
    return t ? JSON.parse(atob(t.split('.')[1])).isOwner === true : false;
  } catch { return false; }
}

/**
 * Which actions to offer. Owner: Void anytime + Refund on completed sales (their
 * choice). Staff/manager: Void only within the owner's void window (0.6.30: Settings, default 30 minutes), Refund
 * after — the server enforces the same rule via req.isOwner.
 */
function actionsFor(o: Order, isOwner: boolean, windowMin: number): ('void' | 'refund')[] {
  if (o.status === 'voided' || o.status === 'refunded') return [];
  if (o.status !== 'completed' && o.status !== 'pending') return [];
  if (isOwner) return o.status === 'completed' ? ['void', 'refund'] : ['void'];
  if (ageMin(o.created_at) <= windowMin) return ['void'];
  return o.status === 'completed' ? ['refund'] : [];
}

const STATUS_COLOR: Record<string, string> = {
  completed: 'text-green-400', voided: 'text-red-400', pending: 'text-amber-400',
};
const METHOD_ICON: Record<string, string> = { cash: '💵', mpesa: '📱', card: '💳' };


export default function OrdersPage({ currency = 'KES' }: { currency?: string }) {
  usePageLanguage();
  const w = useWords(DAILY_ORDERS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const pw = useWords(DAILY_PRINTING_WORDS);   // what the print server answered, in the page's language
  const mw = useMethodWords();
  // What is stored stays English (status, type); its word is shown — an unknown value as it came.
  const statusWord = (s: string) => (s in STATUS_WORD ? w(STATUS_WORD[s as keyof typeof STATUS_WORD]) : s);
  const typeWord = (t: string) => (t in TYPE_WORD ? w(TYPE_WORD[t as keyof typeof TYPE_WORD]) : t.replace(/_/g, ' '));
  const presetWord = (label: string) => (PRESET_WORD[label] ? c(PRESET_WORD[label]) : label === ALL_DATES ? w('allDates') : label);
  // core/reversalRules windowLabel, in words: "1 hour 30 minutes".
  const windowWords = (minutes: number) => {
    const h = Math.floor(minutes / 60), m = minutes % 60;
    return [h ? w('hoursN', { count: h }) : '', m ? w('minutesN', { count: m }) : ''].filter(Boolean).join(' ') || w('minutesN', { count: 0 });
  };
  const { can } = usePermissions();
  const allowed = can('orders.view_all');
  // A490: void and refund are separate keys (the owner, who uses this page, holds both: '*').
  const canVoid = can('sales.void');
  const canRefund = can('sales.refund');
  const canAct = canVoid || canRefund;
  const isOwner = currentUserIsOwner();
  const cols = canAct ? 7 : 6;
  const more = useRowMore();   // A464: a phone shows Order, Status, Total; the rest under View more
  // 0.6.30: the owner's void window (business settings; default 30 minutes).
  const [windowMin, setWindowMin] = useState(DEFAULT_VOID_WINDOW_MINUTES);
  useEffect(() => {
    api.get<Array<{ key: string; value: unknown }>>('/api/business/settings')
      .then((rows) => setWindowMin(parseReversalRules(rows ?? []).voidWindowMinutes))
      .catch(() => { /* the default; the cloud enforces the real one */ });
  }, []);

  const [orders, setOrders]   = useState<Order[]>([]);
  const [total, setTotal]     = useState(0);
  const [page, setPage]       = useState(1);
  const [search, setSearch]   = useState('');
  const [status, setStatus]   = useState('');
  // A497 (owner, 2026-10-15): "add a date filter … by default it should only show todays order unless a user select show
  // orders or a date range". Local calendar days (reportPeriods, the Reports presets); null = every date.
  const [range, setRange]     = useState<{ from: string; to: string } | null>(() => {
    const t = reportPresets()[0];
    return { from: t.from, to: t.to };
  });
  const [pickedPreset, setPickedPreset] = useState<string | null>(() => reportPresets()[0].label);   // only the clicked preset lights up
  const [loading, setLoading] = useState(false);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [reprintMsg, setReprintMsg] = useState('');
  const [error, setError]     = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  // Void / refund action (owner self-authorises server-side; reason required).
  const [action, setAction]       = useState<{ order: Order; type: 'void' | 'refund' } | null>(null);
  const [reason, setReason]       = useState('');
  // A444: a manager (not the owner) approves a paid sale's void or refund with their own PIN, as on the till and the
  // web POS — without it the cloud refused every paid one from this page.
  const [pin, setPin]             = useState('');
  const [canReprint, setCanReprint] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async (p = 1, q = search, s = status, r = range) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((p - 1) * PAGE_SIZE),
      });
      if (q) params.set('search', q);
      if (s) params.set('status', s);
      // A497: the chosen days, from the start of the first to the end of the last LOCAL day. A search by order number
      // looks across every date (an old order is found without changing the dates first).
      if (r && !q) {
        params.set('date_from', localDayStart(r.from).toISOString());
        params.set('date_to', localDayEnd(r.to).toISOString());
      }
      const data = await api.get<OrdersResponse>(`/api/orders?${params}`);
      setOrders(data.orders);
      setTotal(data.total);
      setCanReprint(data.can_reprint !== false);   // A444: Reprint as the cloud allows (it was offered to anyone)
      setPage(p);
    } catch (e: any) {
      setError(e?.message ?? w('couldNotLoad'));
    } finally {
      setLoading(false);
    }
  }, [search, status, range]);

  const submitAction = async () => {
    if (!action || !reason.trim()) return;
    setSubmitting(true);
    setActionError('');
    try {
      await api.post(`/api/orders/${action.order.id}/${action.type}`,
        { reason: reason.trim(), ...(!isOwner && pin.trim() ? { override_pin: pin.trim() } : {}) });
      setAction(null);
      setReason('');
      setPin('');
      load(page);
    } catch (e: any) {
      setActionError(e?.message ?? w(action.type === 'void' ? 'couldNotAct_void' : 'couldNotAct_refund'));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => { if (allowed) load(1); }, [allowed, load]);

  if (!allowed) {
    return (
      <div className="p-4 sm:p-6 text-gray-400">
        {w('noPermission')}
      </div>
    );
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-4 sm:p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-white">{c('orders')}</h1>
        <span className="text-sm text-gray-400">{w('ordersN', { count: total })}</span>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') load(1, search, status); }}
          placeholder={w('searchPlaceholder')}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:border-swift focus:outline-none"
        />
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); load(1, search, e.target.value); }}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 focus:border-swift focus:outline-none"
        >
          <option value="">{w('allStatuses')}</option>
          <option value="completed">{w('status_completed')}</option>
          <option value="voided">{w('status_voided')}</option>
          <option value="pending">{w('status_pending')}</option>
        </select>
        <button
          onClick={() => load(1, search, status)}
          className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >{c('search')}</button>
      </div>

      {/* A497: the dates — Today by default; a preset, a range of days, or every date. */}
      <div className="flex flex-wrap items-center gap-2 mb-4" data-testid="orders-dates">
        <div className="flex items-center gap-1 max-w-full overflow-x-auto bg-gray-800 border border-gray-700 rounded-lg p-1">
          {[...reportPresets().map((pr) => ({ label: pr.label, r: { from: pr.from, to: pr.to } as { from: string; to: string } | null })),
            { label: 'All dates', r: null as { from: string; to: string } | null }].map(({ label, r }) => {
            const on = r === null ? range === null : activePreset(reportPresets(), range, pickedPreset) === label;
            return (
              <button key={label} type="button" onClick={() => { setPickedPreset(r ? label : null); setRange(r); }} data-testid={`orders-preset-${label.toLowerCase().replace(/ /g, '-')}`}
                className={`flex-shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-md transition-colors ${on ? 'bg-swift-strong text-white' : 'text-gray-300 hover:bg-gray-700'}`}>
                {presetWord(label)}
              </button>
            );
          })}
        </div>
        <input type="date" value={range?.from ?? ''} max={range?.to || undefined} data-testid="orders-from"
          onChange={(e) => { const v = e.target.value; if (v) setRange((r) => ({ from: v, to: r && r.to >= v ? r.to : v })); }}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-200 focus:border-swift focus:outline-none" />
        <span className="text-gray-500 text-sm rtl:rotate-180">→</span>
        <input type="date" value={range?.to ?? ''} min={range?.from || undefined} data-testid="orders-to"
          onChange={(e) => { const v = e.target.value; if (v) setRange((r) => ({ from: r && r.from <= v ? r.from : v, to: v })); }}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-200 focus:border-swift focus:outline-none" />
        {search.trim() && <span className="text-xs text-gray-400">{w('searchingEveryDate')}</span>}
      </div>

      {error && <div className="mb-3 text-sm text-red-400">{error}</div>}

      {reprintMsg && (
        <div className="mb-3 text-sm text-gray-300 bg-gray-800/60 border border-gray-700 rounded-lg px-3 py-2 flex justify-between">
          <span>{reprintMsg}</span>
          <button onClick={() => setReprintMsg('')} className="text-gray-500 hover:text-gray-300">×</button>
        </div>
      )}
      <div className="border border-gray-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-900 text-gray-400 text-start">
              <tr>
                <th className="px-4 py-2 font-medium text-start">{w('colOrder')}</th>
                <th className={`px-4 py-2 font-medium text-start ${DESK}`}>{c('type')}</th>
                <th className="px-4 py-2 font-medium text-start">{c('status')}</th>
                <th className="px-4 py-2 font-medium text-end">{c('total')}</th>
                <th className={`px-4 py-2 font-medium text-start ${DESK}`}>{w('colWhen')}</th>
                <th className={`px-4 py-2 font-medium text-start ${DESK}`}>{w('colCustomer')}</th>
                {canAct && <th className={`px-4 py-2 font-medium text-end ${DESK}`}>{w('colAction')}</th>}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={cols} className="px-4 py-8 text-center text-gray-500">{c('loading')}</td></tr>
              )}
              {!loading && orders.length === 0 && (
                <tr><td colSpan={cols} className="px-4 py-8 text-center text-gray-500">{w('noOrders')}</td></tr>
              )}
              {!loading && orders.map((o) => {
                const actionBtns = canAct ? (<>
                        {canVoid && actionsFor(o, isOwner, windowMin).includes('void') && (
                          <button
                            onClick={() => { setAction({ order: o, type: 'void' }); setReason(''); setPin(''); setActionError(''); }}
                            className="px-3 py-1 text-xs font-medium rounded-lg border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors"
                          >{w('void')}</button>
                        )}
                        {canRefund && actionsFor(o, isOwner, windowMin).includes('refund') && !isRefunded(o.payments) && (
                          <button
                            onClick={() => { setAction({ order: o, type: 'refund' }); setReason(''); setPin(''); setActionError(''); }}
                            className="ms-1 px-3 py-1 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-400 hover:bg-amber-500/10 transition-colors"
                          >{w('refund')}</button>
                        )}
                </>) : null;
                const hasActions = (canVoid && actionsFor(o, isOwner, windowMin).includes('void'))
                  || (canRefund && actionsFor(o, isOwner, windowMin).includes('refund') && !isRefunded(o.payments));
                return (
                <Fragment key={o.id}>
                  <tr
                    onClick={() => setExpanded(expanded === o.id ? null : o.id)}
                    className="border-t border-gray-800 hover:bg-gray-900/50 cursor-pointer"
                  >
                    <td className="px-4 py-2 text-gray-200 font-medium">{o.order_number}
                      <ViewMore open={more.isOpen(String(o.id))} onClick={() => more.toggle(String(o.id))} />
                    </td>
                    <td className={`px-4 py-2 text-gray-400 capitalize ${DESK}`}>{typeWord(o.order_type)}</td>
                    <td className={`px-4 py-2 capitalize ${STATUS_COLOR[o.status] ?? 'text-gray-300'}`}>
                      {statusWord(o.status)}
                      {/* A195: a refund keeps status 'completed'; without this badge a refunded
                          sale is pixel-identical to a clean one. Amber, distinct from red 'Voided'. */}
                      {isRefunded(o.payments) && (
                        <span className="ms-2 align-middle text-[10px] font-semibold px-1.5 py-0.5 rounded-full border border-amber-500/40 text-amber-400 bg-amber-500/10">
                          {w('refunded')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-end text-gray-200" dir="ltr">{money(o.total, currency)}</td>
                    <td className={`px-4 py-2 text-gray-400 ${DESK}`}>{dayTime(o.created_at)}</td>
                    <td className={`px-4 py-2 text-gray-400 ${DESK}`}>{o.customer_name ?? '—'}</td>
                    {canAct && (
                      <td className={`px-4 py-2 text-end whitespace-nowrap ${DESK}`} onClick={(e) => e.stopPropagation()}>
                        {actionBtns}
                      </td>
                    )}
                  </tr>
                  <MoreRow open={more.isOpen(String(o.id))} colSpan={3} items={[
                    [c('type'), <span className="capitalize">{typeWord(o.order_type)}</span>],
                    [w('colWhen'), dayTime(o.created_at)],
                    [w('colCustomer'), o.customer_name ?? '—'],
                    [w('colAction'), hasActions ? <span className="whitespace-nowrap">{actionBtns}</span> : null],
                  ]} />
                  {expanded === o.id && (
                    <tr className="bg-gray-900/40 border-t border-gray-800">
                      <td colSpan={cols} className="px-4 py-3">
                        <div className="text-xs text-gray-400 space-y-1">
                          <OrderItems orderId={o.id} currency={currency} get={(path) => api.get(path)} />
                          <div>{w('subtotalLine', { amount: money(o.subtotal, currency) })}
                            {o.discount_amount > 0 && <>{w('discountLine', { amount: money(o.discount_amount, currency) })}</>}
                            {' '}{w('totalLabel')} <span className="text-gray-200" dir="ltr">{money(o.total, currency)}</span></div>
                          <div className="flex flex-wrap gap-3 pt-1">
                            {o.payments.length === 0 && <span>{w('noPayments')}</span>}
                            {o.payments.map((p, i) => (
                              <span key={i} className="text-gray-300">
                                {METHOD_ICON[p.method] ?? '•'} {mw.name(p.method, p.method)} <span dir="ltr">{money(p.amount, currency)}</span>
                                {p.status !== 'completed' && <span className="text-amber-400"> ({statusWord(p.status)})</span>}
                              </span>
                            ))}
                          </div>
                          {canReprint && <div className="pt-2">
                            <button
                              onClick={async () => {
                                setReprintingId(o.id); setReprintMsg('');
                                const res = await reprintOrderReceipt(o.id, pw);
                                setReprintMsg(res.message); setReprintingId(null);
                              }}
                              disabled={reprintingId === o.id}
                              className="px-3 py-1 text-xs font-medium rounded-lg border border-swift/40 text-swift-text hover:bg-swift/10 transition-colors disabled:opacity-50"
                            >{reprintingId === o.id ? w('printing') : w('reprintReceipt')}</button>
                          </div>}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between mt-4 text-sm text-gray-400">
          <button
            disabled={page <= 1}
            onClick={() => load(page - 1)}
            className="px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-lg disabled:opacity-40 hover:bg-gray-700 transition-colors"
          >{c('previous')}</button>
          <span>{w('pageOf', { page, pages })}</span>
          <button
            disabled={page >= pages}
            onClick={() => load(page + 1)}
            className="px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-lg disabled:opacity-40 hover:bg-gray-700 transition-colors"
          >{c('next')}</button>
        </div>
      )}

      {action && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !submitting && setAction(null)}
        >
          <div
            className="bg-gray-900 border border-gray-800 rounded-2xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-white mb-1">
              {w(action.type === 'void' ? 'title_void' : 'title_refund', { number: action.order.order_number })}
            </h2>
            <p className={`text-sm mb-4 ${action.type === 'void' && ageMin(action.order.created_at) > windowMin ? 'text-amber-400' : 'text-gray-400'}`}>
              {action.type === 'void'
                ? (ageMin(action.order.created_at) > windowMin
                    ? w('oldVoidWarning', { window: windowWords(windowMin) })
                    : w('voidRemoves'))
                : w('refundReturns')}
              {' '}{w('reasonRequired')}
            </p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={w('reasonPlaceholder')}
              rows={3}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:border-swift focus:outline-none mb-3"
            />
            {!isOwner && (
              <input
                data-testid="orders-action-pin"
                type="password" inputMode="numeric" maxLength={6} value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={action.order.payments.length ? w('managerPin') : w('managerPinNotNeeded')}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 tracking-widest focus:border-swift focus:outline-none mb-3"
              />
            )}
            {actionError && <div className="text-sm text-red-400 mb-3">{actionError}</div>}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setAction(null)}
                disabled={submitting}
                className="px-4 py-2 text-sm text-gray-300 hover:text-white disabled:opacity-40"
              >{c('cancel')}</button>
              <button
                onClick={submitAction}
                disabled={submitting || !reason.trim()}
                className={`px-4 py-2 text-sm font-semibold rounded-lg text-gray-950 disabled:opacity-40 ${action.type === 'void' ? 'bg-red-500 hover:bg-red-400' : 'bg-amber-500 hover:bg-amber-400'}`}
              >{submitting ? w('working') : (action.type === 'void' ? w('voidOrder') : w('refundOrder'))}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
