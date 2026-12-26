/**
 * POSOrderHistoryTab
 * Paginated, searchable order list scoped to the cashier's branch.
 * Tap an order to expand its line items (A444: they were never shown) and payment detail.
 * Shown to anyone who can sell (desktop A358: History is for everyone). The cloud scopes a cashier to their OWN sales
 * (own_only) and to cash only without sales.history_all_payments; orders.view_all / sales.history_all widen it to the
 * whole branch and every method (A627).
 */

import MethodDot from '@zaptill/ui/MethodDot';
import { useState, useEffect, useCallback } from 'react';
import { usePOSAuth } from '../../context/POSAuthContext';
import { reprintOrderReceipt } from '../../lib/reprintReceipt';
import { canRefundOrder, canVoidOrder, isRefunded, REFUND_REASONS } from '../orderRefund';
import { historyView, orderMethod, type HistorySort } from '@zaptill/core/historyView';
import { customerDeliveryFee } from '@zaptill/core/delivery';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_PRINTING_WORDS } from '@zaptill/core/words/office/daily/printing';
import { useMethodWords } from '@zaptill/ui/methodWords';
import { ORDER_WORDS } from '@zaptill/core/words/orders';
import { SALE_WORDS } from '@zaptill/core/words/sale';
import { businessDateLocal } from '@zaptill/core/businessDay';   // 0.6.34
import { getWebDayCutoff } from '../../lib/webDayCutoff';   // 0.6.33: + free delivery
import OrderItems from '../../components/OrderItems';   // A444
import { parseReversalRules, DEFAULT_VOID_WINDOW_MINUTES } from '@zaptill/core/reversalRules';   // A444

// ── Types ─────────────────────────────────────────────────────────────────────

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
  payments: Payment[];
  delivery_person?: string | null;   // 0.6.27
  delivery_fee?: number | null;      // 0.6.27
  delivery_free?: boolean | null;    // 0.6.33: the shop paid the rider; not in what the customer paid
  tip_amount?: number | null;        // 0.6.29
  history_partial?: boolean;         // 0.6.37 (A387): a cashier sees only the allowed part of this split sale
  history_shown_total?: number;      //   … and this is that part's amount (never the whole bill)
}
/** 0.6.27: own_only — the cloud narrowed the list to this cashier's sales; can_reprint — Reprint is offered. */
interface OrdersResponse { orders: Order[]; total: number; own_only?: boolean; can_reprint?: boolean; history_methods?: string[];
  /** A418: the total of every page the filters show — sent only when this person may see it. */
  totals?: { orders: number; sales: number }; }

// 0.6.27: the types a filter offers (the cloud filters; the list is paged).
const TYPE_CHOICES = ['dine_in', 'takeaway', 'delivery', 'retail'];
const METHOD_CHOICES = ['cash', 'mpesa', 'card'];

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt = (n: number, currency: string) =>
  `${currency} ${Number(n).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('en-KE', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const METHOD_ICON: Record<string, string> = { cash: '💵', mpesa: '📱', card: '💳' };
const STATUS_COLOR: Record<string, string> = {
  completed: '#22c55e', voided: '#ef4444', pending: '#f59e0b',
};

const PAGE_SIZE = 20;
/** 0.6.29: what the customer paid — the bill, any tip and any delivery fee (the payments add up to this). */
const paidOf = (o: { total: number; tip_amount?: number | null; delivery_fee?: number | null; delivery_free?: boolean | null }) =>
  Number(o.total) + Number(o.tip_amount ?? 0) + customerDeliveryFee(o.delivery_fee, o.delivery_free);   // 0.6.33

// ── Component ─────────────────────────────────────────────────────────────────

/** The refund reasons are recorded in English (the audit trail and the reports read them); the screen says them in its own words. */
const REASON_KEY: Record<string, keyof typeof ORDER_WORDS.en> = {
  'Item returned': 'rr_returned', 'Wrong order given': 'rr_wrongOrder', 'Quality complaint': 'rr_quality', 'Charged twice': 'rr_twice',
  'Order not delivered': 'rr_notDelivered', Other: 'other',
};

export default function POSOrderHistoryTab({ currency }: { currency: string }) {
  const w = useWords(ORDER_WORDS);
  const sw = useWords(SALE_WORDS);
  const pw = useWords(DAILY_PRINTING_WORDS);   // what the print server answered, in the screen's language
  const mw = useMethodWords();
  const typeWords = (t: string | null | undefined, rider?: string | null) => {
    const r = String(rider ?? '').trim();
    if (t === 'delivery') return r ? sw('typeDelivery', { rider: r }) : sw('delivery');
    return t === 'dine_in' ? sw('dineIn') : t === 'takeaway' ? sw('takeaway') : !t || t === 'retail' ? sw('retail') : t.replace(/_/g, ' ');
  };
  const { posApi, session, hasPermission, held } = usePOSAuth();
  // A359: refund from this list (web POS → Orders, manager dashboard → Orders); the cloud asks a manager's (or the
  // owner's) own PIN and records who approved (A355). A490: void is sales.void and refund is sales.refund — each on
  // its own (orders.void stood for both).
  const mayVoid   = hasPermission('sales.void');
  const mayRefund = hasPermission('sales.refund');
  // A518 (A506 left as is): the owner's own void or refund is self-approved by the cloud (A187/A494 — it never reads a PIN
  // for them), so the owner's session is not asked for one. Everyone else still enters a manager's PIN.
  const ownerSelf = held.has('*');
  const [refunding, setRefunding]     = useState<string | null>(null);   // order id with the refund form open
  // A444: Void too (it was refund-only here) — inside the owner's void window, with the same reason + manager PIN.
  const [revMode, setRevMode]         = useState<'void' | 'refund'>('refund');
  const [windowMin, setWindowMin]     = useState(DEFAULT_VOID_WINDOW_MINUTES);
  useEffect(() => {
    posApi.get<Array<{ key: string; value: unknown }>>('/api/business/settings')
      .then((rows) => setWindowMin(parseReversalRules(rows ?? []).voidWindowMinutes))
      .catch(() => { /* the default; the cloud enforces the real one */ });
  }, [posApi]);
  const inVoidWindow = (o: { created_at: string }) => (Date.now() - new Date(o.created_at).getTime()) / 60000 <= windowMin;
  const [refundReason, setRefundReason] = useState('');
  const [refundOther, setRefundOther] = useState('');
  const [refundPin, setRefundPin]     = useState('');
  const [refundBusy, setRefundBusy]   = useState(false);
  const [refundMsg, setRefundMsg]     = useState<{ id: string; text: string; ok: boolean } | null>(null);

  const submitRefund = async (order: Order) => {
    const reason = (refundReason === 'Other' ? refundOther : refundReason).trim();
    if (!reason) { setRefundMsg({ id: order.id, text: w('h_reasonRequired'), ok: false }); return; }
    if (!ownerSelf && !refundPin.trim()) { setRefundMsg({ id: order.id, text: revMode === 'void' ? w('h_pinToVoid') : w('h_pinToRefund'), ok: false }); return; }
    setRefundBusy(true); setRefundMsg(null);
    try {
      await posApi.post(`/api/orders/${order.id}/${revMode}`, { reason, ...(ownerSelf ? {} : { override_pin: refundPin.trim() }) });
      setRefunding(null); setRefundReason(''); setRefundOther(''); setRefundPin('');
      setRefundMsg({ id: order.id, ok: true, text: revMode === 'void'
        ? w('h_voidedHandBack', { amount: fmt(paidOf(order), currency) })
        : w('h_refundedHandBack', { amount: fmt(order.total, currency) }) });
      await load(page);
    } catch (e: any) {
      // The cloud's own words (a wrong PIN, a missing permission, already refunded).
      setRefundMsg({ id: order.id, text: e?.message ?? (revMode === 'void' ? w('voidFailed') : w('refundFailed')), ok: false });
      setRefundPin('');
    } finally { setRefundBusy(false); }
  };

  const [orders, setOrders]       = useState<Order[]>([]);
  const [total, setTotal]         = useState(0);
  // A418: the cloud's total of every page the filters show (a manager; a cashier while the owner's switches are on).
  const [sums, setSums] = useState<{ orders: number; sales: number } | null>(null);
  const [page, setPage]           = useState(1);
  const [search, setSearch]       = useState('');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [expanded, setExpanded]   = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [reprintMsg, setReprintMsg] = useState<{ id: string; text: string } | null>(null);
  // 0.6.27: filters (sent to the cloud), the order of the page, and what the cloud allows this person.
  const [typeFilter, setTypeFilter]     = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [sortBy, setSortBy]             = useState<HistorySort>('time');
  const [ownOnly, setOwnOnly]           = useState(false);
  const [canReprint, setCanReprint]     = useState(true);
  // A627: the payment methods this person actually sees — the cloud's history_methods ([] = every method). A cash-only
  // cashier (no sales.history_all_payments) is not offered mpesa/card filters that would always come back empty.
  const [methodChoices, setMethodChoices] = useState<string[]>(METHOD_CHOICES);

  const load = useCallback(async (p = 1, q = search, t = typeFilter, m = methodFilter) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((p - 1) * PAGE_SIZE),
      });
      // 0.6.29 (owner): "it should show everything of the days sales" — today's (from local midnight), page by page.
      // 0.6.34: from the start of the BUSINESS day (the owner's cut-off) — at 01:30 with a 04:00 cut-off, the evening.
      const cut = getWebDayCutoff();
      const [by, bm, bd] = businessDateLocal(new Date(), cut).split('-').map(Number);
      const dayStart = new Date(new Date(by, bm - 1, bd, 0, 0, 0, 0).getTime() + cut * 60_000);
      params.set('date_from', dayStart.toISOString());
      if (q) params.set('search', q);
      if (t) params.set('order_type', t);
      if (m) params.set('method', m);
      if (session?.branchId) params.set('branch_id', session.branchId);
      params.set('with_totals', '1');   // A418: answered only when this person may see it

      const res = await posApi.get<OrdersResponse>(`/api/orders?${params}`);
      setSums(res.totals ?? null);
      setOrders(res.orders ?? []);
      setTotal(res.total ?? 0);
      setOwnOnly(res.own_only === true);
      setCanReprint(res.can_reprint === true);   // 0.6.37: a cashier never reprints
      { const hm = res.history_methods ?? []; setMethodChoices(hm.length ? hm : METHOD_CHOICES); }   // A627
      setPage(p);
    } catch (e: any) {
      setError(e?.message ?? w('h_loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [posApi, session, search, typeFilter, methodFilter]);

  // Owner, 2026-11-27 ("History opens empty until Search"): load on mount AND once the branch is known — the first mount can
  // fire before the session/branch has settled and come back empty. branchId is stable after sign-in, so this is one extra
  // fetch at most, and a cashier no longer sees a false "No orders found" until they press Search.
  useEffect(() => { void load(1); }, [posApi, session?.branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    load(1, search);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div style={s.root}>
      {/* Search */}
      <form style={s.searchRow} onSubmit={handleSearch}>
        <input
          style={s.searchInput}
          placeholder={w('h_searchPh')}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <button style={s.searchBtn} type="submit">{w('h_search')}</button>
      </form>

      {/* 0.6.27: narrow by type or payment (the cloud filters), order this page by time, payment or type. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 8, fontSize: 12 }} data-testid="history-filters">
        <select style={s.searchInput} value={typeFilter} data-testid="history-type"
          onChange={e => { setTypeFilter(e.target.value); void load(1, search, e.target.value, methodFilter); }}>
          <option value="">{sw('allTypes')}</option>
          {TYPE_CHOICES.map(t => <option key={t} value={t}>{typeWords(t)}</option>)}
        </select>
        {methodChoices.length > 1 && (
          <select style={s.searchInput} value={methodFilter} data-testid="history-method"
            onChange={e => { setMethodFilter(e.target.value); void load(1, search, typeFilter, e.target.value); }}>
            <option value="">{sw('allPayments')}</option>
            {methodChoices.map(m => <option key={m} value={m}>{mw.name(m, m)}</option>)}
          </select>
        )}
        <select style={s.searchInput} value={sortBy} data-testid="history-sort" onChange={e => setSortBy(e.target.value as HistorySort)}>
          <option value="time">{w('h_byTime')}</option>
          <option value="method">{w('h_byPayment')}</option>
          <option value="type">{w('h_byType')}</option>
        </select>
        {ownOnly && <span style={{ color: '#94a3b8' }}>{w('h_yourSalesOnly')}</span>}
      </div>
      {sums && (
        <div data-testid="history-total" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '6px 2px', marginBottom: 8, borderBottom: '1px solid #1e293b' }}>
          <span style={{ color: '#94a3b8' }}>{w(typeFilter || methodFilter || search ? 'h_ordersTodayFiltered' : 'h_ordersToday', { count: sums.orders })}</span>
          <strong>{sw('sales', { amount: fmt(sums.sales, currency) })}</strong>
        </div>
      )}

      {error && <p style={s.error}>{error}</p>}

      {loading && <div style={s.center}><span style={s.spinner} /></div>}

      {!loading && orders.length === 0 && (
        <p style={s.empty}>{w('h_noOrders')}</p>
      )}

      {/* Order list */}
      <div style={s.list}>
        {historyView(orders, { sort: sortBy }).map(order => {
          const isOpen = expanded === order.id;
          const method = orderMethod(order);
          return (
            <div key={order.id} style={s.card}>
              {/* Row */}
              <button style={s.cardHeader} onClick={() => setExpanded(isOpen ? null : order.id)}>
                <div style={s.cardLeft}>
                  <span style={s.orderNum}>#{order.order_number}</span>
                  <span style={s.orderMeta}>
                    {fmtTime(order.created_at)}
                    {` · ${typeWords(order.order_type, order.delivery_person)}`}
                    {order.customer_name ? ` · ${order.customer_name}` : ''}
                  </span>
                </div>
                <div style={s.cardRight}>
                  <span style={s.methodBadge}><MethodDot method={method} />{METHOD_ICON[method] ?? '💰'} {mw.name(method, method)}</span>
                  <span style={{ ...s.statusDot, color: STATUS_COLOR[order.status] ?? '#94a3b8' }}>
                    ●
                  </span>
                  {isRefunded(order.payments) && <span style={s.refundedBadge}>{sw('refunded')}</span>}
                  {/* 0.6.29 (owner, D2): what the customer PAID — the bill + tip + delivery fee (the fee was hidden). */}
                  <span style={s.total} dir="ltr" data-testid="history-paid">{order.history_partial
                    ? w('h_partSplit', { amount: fmt(Number(order.history_shown_total ?? 0), currency) })
                    : <>{fmt(paidOf(order), currency)}{Number(order.delivery_fee ?? 0) > 0 ? (order.delivery_free ? w('h_freeDelivery') : w('h_inclDelivery', { amount: fmt(Number(order.delivery_fee), currency) })) : ''}</>}</span>
                  <span style={s.chevron}>{isOpen ? '▲' : '▼'}</span>
                </div>
              </button>

              {/* Expanded detail */}
              {isOpen && (
                <div style={s.detail}>
                  <div style={s.detailRow}>
                    <span style={s.detailLabel}>{sw('type')}</span>
                    <span style={s.detailVal}>{typeWords(order.order_type, order.delivery_person)}</span>
                  </div>
                  {/* 0.6.37 (A387): a cashier's part of a split sale shows only its allowed payments, not the bill. */}
                  {!order.history_partial && <>
                  <div style={s.detailRow}>
                    <span style={s.detailLabel}>{w('h_subtotal')}</span>
                    <span style={s.detailVal}>{fmt(order.subtotal, currency)}</span>
                  </div>
                  {Number(order.discount_amount) > 0 && (
                    <div style={s.detailRow}>
                      <span style={s.detailLabel}>{w('discount')}</span>
                      <span style={{ ...s.detailVal, color: '#f59e0b' }}>−{fmt(order.discount_amount, currency)}</span>
                    </div>
                  )}
                  <div style={{ ...s.detailRow, borderTop: '1px solid #1e293b', paddingTop: 6, marginTop: 4 }}>
                    <span style={{ ...s.detailLabel, fontWeight: 700, color: '#f1f5f9' }}>{w('h_total')}</span>
                    <span style={{ ...s.detailVal, fontWeight: 700, color: '#22c55e' }}>{fmt(order.total, currency)}</span>
                  </div>
                  </>}
                  {/* A444: what was in it. */}
                  {!order.history_partial && (
                    <div style={{ margin: '6px 0' }}>
                      <OrderItems orderId={order.id} currency={currency} get={(path) => posApi.get(path)} />
                    </div>
                  )}
                  {order.payments.map((p, i) => (
                    <div key={i} style={{ ...s.detailRow, marginTop: 2 }}>
                      <span style={s.detailLabel}><MethodDot method={p.method} />{METHOD_ICON[p.method] ?? '💰'} {mw.name(p.method, p.method)}</span>
                      <span style={s.detailVal}>{fmt(p.amount, currency)}</span>
                    </div>
                  ))}
                  {canReprint && <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      setReprintingId(order.id); setReprintMsg(null);
                      const res = await reprintOrderReceipt(order.id, pw);
                      setReprintMsg({ id: order.id, text: res.message }); setReprintingId(null);
                    }}
                    disabled={reprintingId === order.id}
                    style={{ marginTop: 10, padding: '6px 12px', fontSize: 12, fontWeight: 600,
                      borderRadius: 8, border: '1px solid rgb(var(--act-fill, 59 130 246) / 0.4)', color: 'rgb(var(--act-text, 96 165 250))',
                      background: 'transparent', cursor: 'pointer', opacity: reprintingId === order.id ? 0.5 : 1 }}
                  >{reprintingId === order.id ? w('printing') : w('reprintReceipt')}</button>}
                  {reprintMsg?.id === order.id && (
                    <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>{reprintMsg.text}</div>
                  )}
                  {/* A359: Refund (sales.refund) / A444: Void (sales.void, inside the window) — completed, not refunded. */}
                  {refunding !== order.id && ((canVoidOrder(order, mayVoid) && inVoidWindow(order)) || canRefundOrder(order, mayRefund)) && (<>
                    {canVoidOrder(order, mayVoid) && inVoidWindow(order) && (
                      <button data-testid="history-void"
                        onClick={(e) => { e.stopPropagation(); setRevMode('void'); setRefunding(order.id); setRefundReason(''); setRefundOther(''); setRefundPin(''); setRefundMsg(null); }}
                        style={{ ...s.refundBtn, marginInlineEnd: 6 }}
                        title={w('h_insideWindow', { window: [Math.floor(windowMin / 60) ? w('hours', { count: Math.floor(windowMin / 60) }) : '', windowMin % 60 || windowMin < 60 ? w('minutes', { count: windowMin % 60 }) : ''].filter(Boolean).join(' ') })}
                      >{sw('void')}</button>
                    )}
                    {canRefundOrder(order, mayRefund) && (
                    <button
                      onClick={(e) => { e.stopPropagation(); setRevMode('refund'); setRefunding(order.id); setRefundReason(''); setRefundOther(''); setRefundPin(''); setRefundMsg(null); }}
                      style={s.refundBtn}
                    >{sw('refund')}</button>
                    )}
                  </>)}
                  {refunding === order.id && (
                    <div style={s.refundForm} onClick={e => e.stopPropagation()}>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 6 }}>
                        {revMode === 'void'
                          ? w('h_voidExplain', { amount: fmt(paidOf(order), currency) })
                          : w('h_refundExplain', { amount: fmt(order.total, currency) })}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                        {REFUND_REASONS.map(r => (
                          <button key={r} type="button" onClick={() => setRefundReason(r)}
                            style={{ ...s.reasonBtn, ...(refundReason === r ? s.reasonOn : {}) }}>{w(REASON_KEY[r] ?? 'other')}</button>
                        ))}
                      </div>
                      {refundReason === 'Other' && (
                        <input style={{ ...s.searchInput, width: '100%', marginBottom: 6 }} placeholder={w('h_reason')}
                          value={refundOther} onChange={e => setRefundOther(e.target.value)} />
                      )}
                      {!ownerSelf && (
                      <input type="password" inputMode="numeric" maxLength={6} placeholder={w('managerOrOwnerPin')}
                        style={{ ...s.searchInput, width: '100%', marginBottom: 6, letterSpacing: 4 }}
                        value={refundPin} onChange={e => setRefundPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                      )}
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" disabled={refundBusy} onClick={() => void submitRefund(order)}
                          style={{ ...s.refundBtn, marginTop: 0, opacity: refundBusy ? 0.5 : 1 }}>
                          {refundBusy ? (revMode === 'void' ? w('voiding') : w('refunding')) : (revMode === 'void' ? w('h_voidThisSale') : w('refundAmount', { amount: fmt(order.total, currency) }))}
                        </button>
                        <button type="button" disabled={refundBusy} onClick={() => setRefunding(null)} style={s.searchBtn}>{w('cancel')}</button>
                      </div>
                    </div>
                  )}
                  {refundMsg?.id === order.id && (
                    <div style={{ marginTop: 6, fontSize: 12, color: refundMsg.ok ? '#94a3b8' : '#fca5a5' }}>{refundMsg.text}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={s.pagination}>
          <button
            style={{ ...s.pageBtn, opacity: page === 1 ? 0.4 : 1 }}
            disabled={page === 1}
            onClick={() => load(page - 1)}
          >{w('h_prev')}</button>
          <span style={s.pageInfo}>{page} / {totalPages}</span>
          <button
            style={{ ...s.pageBtn, opacity: page >= totalPages ? 0.4 : 1 }}
            disabled={page >= totalPages}
            onClick={() => load(page + 1)}
          >{w('h_next')}</button>
        </div>
      )}
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  root:        { paddingBottom: 24 },
  searchRow:   { display: 'flex', gap: 8, marginBottom: 12 },
  searchInput: {
    flex: 1, padding: '8px 12px', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 7, color: '#f1f5f9', fontSize: 13, outline: 'none',
  },
  searchBtn: {
    padding: '8px 16px', background: '#334155', border: 'none', borderRadius: 7,
    color: '#94a3b8', fontWeight: 600, fontSize: 13, cursor: 'pointer',
  },
  error:   { color: '#fca5a5', fontSize: 13, margin: '8px 0' },
  center:  { display: 'flex', justifyContent: 'center', padding: 24 },
  spinner: {
    display: 'inline-block', width: 22, height: 22,
    border: '2px solid #334155', borderTop: '2px solid rgb(var(--act-fill, 59 130 246))', borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  empty:   { color: '#475569', fontSize: 13, textAlign: 'center', padding: '24px 0' },
  list:    { display: 'flex', flexDirection: 'column', gap: 6 },
  card:    { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, overflow: 'hidden' },
  cardHeader: {
    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px', background: 'transparent', border: 'none', cursor: 'pointer',
    textAlign: 'left' as const, gap: 8,
  },
  cardLeft:   { display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 },
  orderNum:   { fontSize: 13, fontWeight: 700, color: '#f1f5f9' },
  orderMeta:  { fontSize: 11, color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  cardRight:  { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 },
  methodBadge:{ fontSize: 11, color: '#64748b' },
  statusDot:  { fontSize: 10 },
  total:      { fontSize: 13, fontWeight: 700, color: '#f1f5f9' },
  chevron:    { fontSize: 10, color: '#475569' },
  detail:     { padding: '0 12px 10px', borderTop: '1px solid #1e293b' },
  detailRow:  { display: 'flex', justifyContent: 'space-between', padding: '4px 0' },
  detailLabel:{ fontSize: 12, color: '#64748b' },
  detailVal:  { fontSize: 12, color: '#94a3b8' },
  pagination: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, paddingTop: 12 },
  pageBtn:    {
    padding: '6px 14px', background: '#1e293b', border: '1px solid #334155',
    borderRadius: 7, color: '#94a3b8', fontSize: 12, cursor: 'pointer',
  },
  pageInfo:   { fontSize: 12, color: '#475569' },
  // A359
  refundedBadge: { fontSize: 10, fontWeight: 700, color: '#f59e0b', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 999, padding: '1px 6px' },
  refundBtn:  { marginTop: 10, marginLeft: 6, padding: '6px 12px', fontSize: 12, fontWeight: 600, borderRadius: 8,
                border: '1px solid rgba(239,68,68,0.45)', color: '#f87171', background: 'transparent', cursor: 'pointer' },
  refundForm: { marginTop: 10, padding: 10, border: '1px solid #334155', borderRadius: 8, background: '#0b1220' },
  reasonBtn:  { padding: '4px 8px', fontSize: 11, borderRadius: 6, border: '1px solid #334155', background: 'transparent', color: '#cbd5e1', cursor: 'pointer' },
  reasonOn:   { borderColor: 'rgba(245,158,11,0.6)', color: '#fbbf24', background: 'rgba(245,158,11,0.1)' },
};
