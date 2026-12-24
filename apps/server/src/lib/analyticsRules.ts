/**
 * analyticsRules.ts — A549 (Analytics v1, premium): the pure rules behind /api/analytics. No database here: the four
 * aggregate functions of migration 158 hand over a few hundred grouped rows; these functions classify, summarise and
 * write the plain-English insights, so the tests can run every rule directly.
 *
 *   Menu engineering — the standard matrix. Popularity is HIGH when a product's share of the quantity sold is at least
 *     70% of an even share (1/N × 0.7, N = the products sold). Margin is HIGH when its unit margin (average selling price
 *     − the cost of one serving) is at least the QUANTITY-WEIGHTED average unit margin of the costed products. Star
 *     (high, high) · Plowhorse (popular, low margin) · Puzzle (unpopular, high margin) · Dog (low, low). A product with no
 *     cost set is listed as "no cost set" and not classified (it still counts in N and in the popularity shares).
 *   Heatmap — revenue and orders by weekday × hour (East Africa Time); the busiest and quietest TWO-HOUR slots inside
 *     the trading hours (the first to the last hour with a sale), on the days that traded.
 *   Money leaks — per cashier and per business day. A cashier is FLAGGED when their void rate (voided orders + kitchen
 *     item voids, over the orders they rang) or discount rate (discounted orders over their completed orders) is at
 *     least 2× the median of the cashiers in view, with at least 5 such events and a rate above zero.
 *   Credit ageing — totals per bucket (0–30, 31–60, 61–90, 90+ days) from the ledger allocation of migration 158.
 *   Insights — short sentences from fixed rules (no AI), each with a type and a severity so the page can sort them.
 *   A558 — what sells when (each product by business weekday × hour; the dayparts' top 5, each hour's top 3), the
 *     "Do this next" recommendations (rules only, each with a KES estimate a month or once and the assumption it rests
 *     on, ranked by the KES at stake; none without enough data; none that tells a margin to someone who may not see
 *     costs) and the one- or two-sentence "How was this period?" summary.
 *   A560 — never a price rise (the owner: prices must stay competitive). What to stock instead: "Stock up for Friday"
 *     (an item's typical Friday at least 1.5× its average day), "Order more before Friday" (the cloud's stock level below
 *     what sells until the end of its next busy day), the week at a glance (each weekday's top 3) and the slow movers. A
 *     cashier's voids or discounts are a warning to look into, with no KES estimate and out of the value line.
 *   A561 — how fast stock goes (use a day, days left at one branch, the wastage share; "runs out in about 2 days — order
 *     now"), who comes back (new and returning, the top spenders, regulars gone quiet, the order-type mix), what each
 *     sale really earns (food cost, the thinnest margins, ingredient cost rises — never a price rise) and the items with
 *     no cost; the analytics tiles' one-line hooks.
 *   A565 — between branches (a viewer who sees every branch, two or more branches): which stock to move from a branch
 *     where it sits to one where it runs low — worked out in units to decide and rank, shown as a plain recommendation
 *     with no quantity and no KES (the owner's call) — and the branches side by side, a branch flagged when its sales fall
 *     against its own previous period more than the other branches'.
 *   A575 — what sells together (migration 164's analytics_together: the product pairs found in the same order): the
 *     pairs in plain words ("People who buy Chicken Wrap often add Soda 500ml (38 of 120 orders)"), ranked by how much
 *     more often than chance they go together, the top 10; one or two "Do this next" cards in the business's own way of
 *     selling (lib/analyticsTerms.ts togetherAdvice: a combo, the same shelf, at the pumps) — never a price, no KES. And
 *     the business type's words on the cards (a shop's "cost of sales", never its "food cost").
 *   Multilingual phase 5 (part C) — every sentence a client reads is made from a word list (packages/core/src/words/
 *     server/screen/: recs.ts, analytics.ts, common.ts, together.ts) as a phrase, and its English made FROM that phrase
 *     (inEnglish): the cards carry `say` (title, why, assumption), the summary, the tiles, a branch's reason, a pair of
 *     what sells together the same — the dashboard says them in the screen's language, an older one shows the English.
 */
import { togetherAdvice, togetherAdvicePhrases, analyticsWords, type TogetherAdvice } from '@zaptill/core/analyticsTerms';
import { lowered, phrasesOf, type Phrase, type PhraseValue } from '@zaptill/core/words/server/screen/phrase';
import { inEnglish } from '@zaptill/core/words/server/screen/say';
import { SCREEN_COMMON_WORDS } from '@zaptill/core/words/server/screen/common';
import { SCREEN_RECS_WORDS } from '@zaptill/core/words/server/screen/recs';
import { SCREEN_ANALYTICS_WORDS } from '@zaptill/core/words/server/screen/analytics';
import type { TogetherAdvicePhrases } from '@zaptill/core/words/server/screen/together';

export const ANALYTICS_FLAG = 'analytics';
export const ANALYTICS_OFF_MESSAGE = 'Analytics is part of ZapTill Premium — contact ZapTill to enable it.';
export const MAX_RANGE_DAYS = 366;
export const DEFAULT_RANGE_DAYS = 30;
export const POPULARITY_FACTOR = 0.7;
export const FLAG_MULTIPLE = 2;
export const FLAG_MIN_EVENTS = 5;

const DAY_MS = 86_400_000;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const n0 = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// ── Range ─────────────────────────────────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function dayNumber(s: string): number | null {
  if (!ISO_DATE.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null;
  return t / DAY_MS;
}

/** The days a range covers (both ends included), or null when either end is not a real YYYY-MM-DD. */
export function rangeDays(from: string, to: string): number | null {
  const a = dayNumber(from), b = dayNumber(to);
  return a === null || b === null ? null : b - a + 1;
}

/** Why a requested period is refused (400), or null. At most 366 days, from on or before to. */
export function rangeError(from: string, to: string): { error: string; code: string } | null {
  const days = rangeDays(from, to);
  if (days === null) return { error: 'from and to must be dates (YYYY-MM-DD).', code: 'BAD_RANGE' };
  if (days < 1) return { error: 'from must be on or before to.', code: 'BAD_RANGE' };
  if (days > MAX_RANGE_DAYS) return { error: `Choose a period of at most ${MAX_RANGE_DAYS} days.`, code: 'RANGE_TOO_LONG' };
  return null;
}

/** The last 30 business days up to `today` (YYYY-MM-DD) — the period when none is asked. */
export function defaultRange(today: string): { from: string; to: string } {
  const t = (dayNumber(today) ?? Math.floor(Date.now() / DAY_MS)) * DAY_MS;
  return { from: new Date(t - (DEFAULT_RANGE_DAYS - 1) * DAY_MS).toISOString().slice(0, 10), to: new Date(t).toISOString().slice(0, 10) };
}

// ── Menu engineering ──────────────────────────────────────────────────────────

export interface MenuRow {
  product_id: string | null; product_name: string | null; category_name: string | null;
  qty: number | string; revenue: number | string; unit_cost: number | string | null; cost_source: string | null;
}
export type MenuClass = 'star' | 'plowhorse' | 'puzzle' | 'dog' | 'no_cost';
export interface MenuItem {
  productId: string | null; name: string; category: string | null;
  qty: number; revenue: number; avgPrice: number; share: number; rank: number; popular: boolean;
  unitCost: number | null; costSource: string | null; unitMargin: number | null; totalMargin: number | null;
  highMargin: boolean | null; class: MenuClass | null;
}
export interface MenuResult {
  items: MenuItem[];
  /** The share of the quantity sold at which a product counts as popular (0.7 / N). */
  popularityThreshold: number;
  /** The quantity-weighted average unit margin of the costed products (null when none has a cost). */
  avgUnitMargin: number | null;
  counts: Record<MenuClass, number>;
  totals: { items: number; qty: number; revenue: number; margin: number | null };
  costsHidden: boolean;
}

export function classifyMenu(rows: MenuRow[]): MenuResult {
  const sold = (rows ?? []).map((r) => ({ ...r, qty: n0(r.qty), revenue: n0(r.revenue), cost: r.unit_cost === null || r.unit_cost === undefined ? null : n0(r.unit_cost) }))
    .filter((r) => r.qty > 0);
  const totalQty = sold.reduce((s, r) => s + r.qty, 0);
  const N = sold.length;
  const threshold = N ? POPULARITY_FACTOR / N : 0;
  const costed = sold.filter((r) => r.cost !== null);
  const costedQty = costed.reduce((s, r) => s + r.qty, 0);
  const totalMargin = costed.reduce((s, r) => s + (r.revenue - (r.cost as number) * r.qty), 0);
  const avg = costedQty > 0 ? totalMargin / costedQty : null;
  const byQty = [...sold].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
  const counts: Record<MenuClass, number> = { star: 0, plowhorse: 0, puzzle: 0, dog: 0, no_cost: 0 };
  const items: MenuItem[] = byQty.map((r, i) => {
    const share = totalQty > 0 ? r.qty / totalQty : 0;
    const popular = share >= threshold - 1e-12;
    const avgPrice = r.revenue / r.qty;
    const unitMargin = r.cost === null ? null : avgPrice - r.cost;
    const highMargin = unitMargin === null || avg === null ? null : unitMargin >= avg - 1e-9;
    const cls: MenuClass = highMargin === null ? 'no_cost'
      : popular ? (highMargin ? 'star' : 'plowhorse') : (highMargin ? 'puzzle' : 'dog');
    counts[cls] += 1;
    return {
      productId: r.product_id, name: r.product_name || 'Unnamed item', category: r.category_name, qty: r4(r.qty),
      revenue: r2(r.revenue), avgPrice: r2(avgPrice), share: r4(share), rank: i + 1, popular,
      unitCost: r.cost === null ? null : r2(r.cost), costSource: r.cost_source, unitMargin: unitMargin === null ? null : r2(unitMargin),
      totalMargin: unitMargin === null ? null : r2(unitMargin * r.qty), highMargin, class: cls,
    };
  });
  return {
    items, popularityThreshold: r4(threshold), avgUnitMargin: avg === null ? null : r2(avg), counts,
    totals: { items: N, qty: r4(totalQty), revenue: r2(sold.reduce((s, r) => s + r.revenue, 0)), margin: costed.length ? r2(totalMargin) : null },
    costsHidden: false,
  };
}

/** A490: the same answer with every cost, margin and the classes (which tell the margin) removed. */
export function menuWithoutCosts(m: MenuResult): MenuResult {
  return {
    ...m, avgUnitMargin: null, totals: { ...m.totals, margin: null }, costsHidden: true,
    counts: { star: 0, plowhorse: 0, puzzle: 0, dog: 0, no_cost: 0 },
    items: m.items.map((i) => ({ ...i, unitCost: null, costSource: null, unitMargin: null, totalMargin: null, highMargin: null, class: null })),
  };
}

// ── Heatmap ───────────────────────────────────────────────────────────────────

export interface HeatRow { dow: number | string; hour: number | string; revenue: number | string; orders: number | string }
export interface Slot { dow: number; day: string; startHour: number; endHour: number; label: string; revenue: number; orders: number }
export interface HeatmapResult {
  /** [weekday 0 = Monday … 6 = Sunday][hour 0 … 23] */
  revenue: number[][]; orders: number[][];
  maxRevenue: number; totalRevenue: number; totalOrders: number;
  tradingHours: { from: number; to: number } | null;
  busiest: Slot | null; quietest: Slot | null;
}

const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
export const slotLabel = (dow: number, start: number, end: number) => `${WEEKDAYS[dow]} ${hh(start)}–${hh(end)}`;

export function summariseHeatmap(rows: HeatRow[]): HeatmapResult {
  const revenue = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const orders = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const r of rows ?? []) {
    const d = n0(r.dow) - 1, h = n0(r.hour);   // ISO weekday 1 (Monday) … 7 (Sunday)
    if (d < 0 || d > 6 || h < 0 || h > 23) continue;
    revenue[d][h] += n0(r.revenue);
    orders[d][h] += n0(r.orders);
  }
  let lo = 24, hi = -1, max = 0, tr = 0, to = 0;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    revenue[d][h] = r2(revenue[d][h]);
    if (orders[d][h] > 0) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
    max = Math.max(max, revenue[d][h]); tr += revenue[d][h]; to += orders[d][h];
  }
  let busiest: Slot | null = null, quietest: Slot | null = null;
  if (hi >= 0) {
    const width = hi > lo ? 2 : 1;
    for (let d = 0; d < 7; d++) {
      if (!orders[d].some((x) => x > 0)) continue;   // a day the business did not trade (closed) is not "quiet"
      for (let h = lo; h + width - 1 <= hi; h++) {
        let rev = 0, ord = 0;
        for (let k = 0; k < width; k++) { rev += revenue[d][h + k]; ord += orders[d][h + k]; }
        const slot: Slot = { dow: d, day: WEEKDAYS[d], startHour: h, endHour: h + width, label: slotLabel(d, h, h + width), revenue: r2(rev), orders: ord };
        if (!busiest || rev > busiest.revenue) busiest = slot;
        if (!quietest || rev < quietest.revenue) quietest = slot;
      }
    }
  }
  return { revenue, orders, maxRevenue: max, totalRevenue: r2(tr), totalOrders: to, tradingHours: hi >= 0 ? { from: lo, to: hi } : null, busiest, quietest };
}

// ── Money leaks ───────────────────────────────────────────────────────────────

export interface LeakRow {
  by_cashier: boolean; cashier_id: string | null; day: string | null;
  orders: number | string; voids: number | string; void_value: number | string; item_voids: number | string; item_void_value: number | string;
  refunds: number | string; refund_value: number | string; discounts: number | string; discount_value: number | string;
  wastage: number | string; wastage_value: number | string; drawer_variance: number | string; day_close_variance: number | string;
}
export interface LeakFlag { kind: 'void' | 'discount'; rate: number; median: number; multiple: number | null; events: number }
interface LeakFigures {
  orders: number; voids: number; voidValue: number; itemVoids: number; itemVoidValue: number; refunds: number; refundValue: number;
  discounts: number; discountValue: number; wastage: number; wastageValue: number | null;
}
export interface CashierLeak extends LeakFigures {
  cashierId: string | null; name: string; voidEvents: number; voidRate: number | null; discountRate: number | null;
  drawerVariance: number; flags: LeakFlag[];
}
export interface DayLeak extends LeakFigures { day: string; dayCloseVariance: number; drawerVariance: number }
export interface LeaksResult {
  cashiers: CashierLeak[]; days: DayLeak[];
  medians: { voidRate: number | null; discountRate: number | null };
  totals: LeakFigures & { dayCloseShort: number; dayCloseOver: number; drawerVariance: number };
  wastageHidden: boolean;
}

/** The median of the numbers (the mean of the middle two for an even count); null for none. */
export function median(xs: number[]): number | null {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The flag rule: at least FLAG_MIN_EVENTS events, a rate above zero, and at least FLAG_MULTIPLE × the median. */
export function leakFlag(kind: LeakFlag['kind'], rate: number | null, events: number, med: number | null): LeakFlag | null {
  if (rate === null || med === null || events < FLAG_MIN_EVENTS || rate <= 0) return null;
  if (rate < FLAG_MULTIPLE * med - 1e-12) return null;
  return { kind, rate: r4(rate), median: r4(med), multiple: med > 0 ? Math.round((rate / med) * 10) / 10 : null, events };
}

function figures(r: LeakRow): LeakFigures {
  return {
    orders: n0(r.orders), voids: n0(r.voids), voidValue: r2(n0(r.void_value)), itemVoids: n0(r.item_voids), itemVoidValue: r2(n0(r.item_void_value)),
    refunds: n0(r.refunds), refundValue: r2(n0(r.refund_value)), discounts: n0(r.discounts), discountValue: r2(n0(r.discount_value)),
    wastage: n0(r.wastage), wastageValue: r2(n0(r.wastage_value)),
  };
}

export function summariseLeaks(rows: LeakRow[], names: Record<string, string>): LeaksResult {
  const cashierRows = (rows ?? []).filter((r) => r.by_cashier);
  const dayRows = (rows ?? []).filter((r) => !r.by_cashier && r.day);
  const cashiers: CashierLeak[] = cashierRows.map((r) => {
    const f = figures(r);
    const voidEvents = f.voids + f.itemVoids;
    const completed = f.orders - f.voids;
    return {
      ...f, cashierId: r.cashier_id, name: r.cashier_id ? (names[r.cashier_id] ?? 'Unknown staff') : 'Not attributed',
      voidEvents, voidRate: f.orders > 0 ? voidEvents / f.orders : null, discountRate: completed > 0 ? f.discounts / completed : null,
      drawerVariance: r2(n0(r.drawer_variance)), flags: [],
    };
  });
  // the medians over the people who rang sales (the unattributed bucket is not a cashier)
  const people = cashiers.filter((c) => c.cashierId);
  const medVoid = median(people.map((c) => c.voidRate).filter((x): x is number => x !== null));
  const medDisc = median(people.map((c) => c.discountRate).filter((x): x is number => x !== null));
  for (const c of people) {
    const v = leakFlag('void', c.voidRate, c.voidEvents, medVoid);
    const d = leakFlag('discount', c.discountRate, c.discounts, medDisc);
    if (v) c.flags.push(v);
    if (d) c.flags.push(d);
  }
  for (const c of cashiers) {
    if (c.voidRate !== null) c.voidRate = r4(c.voidRate);
    if (c.discountRate !== null) c.discountRate = r4(c.discountRate);
  }
  cashiers.sort((a, b) => b.flags.length - a.flags.length || (b.voidValue + b.itemVoidValue + b.refundValue + b.discountValue)
    - (a.voidValue + a.itemVoidValue + a.refundValue + a.discountValue) || a.name.localeCompare(b.name));
  const days: DayLeak[] = dayRows.map((r) => ({ ...figures(r), day: String(r.day).slice(0, 10), dayCloseVariance: r2(n0(r.day_close_variance)), drawerVariance: r2(n0(r.drawer_variance)) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const sum = (k: keyof LeakFigures) => r2(days.reduce((s, d) => s + (Number(d[k]) || 0), 0));
  return {
    cashiers, days,
    medians: { voidRate: medVoid === null ? null : r4(medVoid), discountRate: medDisc === null ? null : r4(medDisc) },
    totals: {
      orders: sum('orders'), voids: sum('voids'), voidValue: sum('voidValue'), itemVoids: sum('itemVoids'), itemVoidValue: sum('itemVoidValue'),
      refunds: sum('refunds'), refundValue: sum('refundValue'), discounts: sum('discounts'), discountValue: sum('discountValue'),
      wastage: sum('wastage'), wastageValue: sum('wastageValue'),
      dayCloseShort: r2(days.reduce((s, d) => s + Math.min(0, d.dayCloseVariance), 0)),
      dayCloseOver: r2(days.reduce((s, d) => s + Math.max(0, d.dayCloseVariance), 0)),
      drawerVariance: r2(days.reduce((s, d) => s + d.drawerVariance, 0)),
    },
    wastageHidden: false,
  };
}

/** A490: wastage is valued at cost — removed for a caller who may not see costs (the count stays). */
export function leaksWithoutWastageValue(l: LeaksResult): LeaksResult {
  return {
    ...l, wastageHidden: true, totals: { ...l.totals, wastageValue: null },
    cashiers: l.cashiers.map((c) => ({ ...c, wastageValue: null })), days: l.days.map((d) => ({ ...d, wastageValue: null })),
  };
}

// ── Credit ageing ─────────────────────────────────────────────────────────────

export interface CreditRow {
  customer_id: string; customer_name: string | null; phone: string | null; balance: number | string; owed: number | string;
  d0_30: number | string; d31_60: number | string; d61_90: number | string; d90_plus: number | string; unaged: number | string;
  oldest_at: string | null; disputed_count: number | string; disputed_amount: number | string;
}
export interface CreditCustomer {
  customerId: string; name: string; phone: string | null; balance: number; owed: number;
  d0_30: number; d31_60: number; d61_90: number; d90_plus: number; unaged: number; oldestAt: string | null;
  disputedCount: number; disputedAmount: number;
}
export interface CreditResult {
  customers: CreditCustomer[];
  totals: { customers: number; owed: number; d0_30: number; d31_60: number; d61_90: number; d90_plus: number; disputedCount: number; disputedAmount: number };
  over60: { amount: number; customers: number };
}

export function summariseCredit(rows: CreditRow[]): CreditResult {
  const customers: CreditCustomer[] = (rows ?? []).map((r) => ({
    customerId: r.customer_id, name: r.customer_name || 'Unnamed customer', phone: r.phone ?? null, balance: r2(n0(r.balance)), owed: r2(n0(r.owed)),
    d0_30: r2(n0(r.d0_30)), d31_60: r2(n0(r.d31_60)), d61_90: r2(n0(r.d61_90)), d90_plus: r2(n0(r.d90_plus)), unaged: r2(n0(r.unaged)),
    oldestAt: r.oldest_at ?? null, disputedCount: n0(r.disputed_count), disputedAmount: r2(n0(r.disputed_amount)),
  })).sort((a, b) => (b.d61_90 + b.d90_plus) - (a.d61_90 + a.d90_plus) || b.owed - a.owed || a.name.localeCompare(b.name));
  const sum = (k: 'owed' | 'd0_30' | 'd31_60' | 'd61_90' | 'd90_plus' | 'disputedCount' | 'disputedAmount') => r2(customers.reduce((s, c) => s + c[k], 0));
  const old = customers.filter((c) => c.d61_90 + c.d90_plus > 0);
  return {
    customers,
    totals: { customers: customers.filter((c) => c.owed > 0).length, owed: sum('owed'), d0_30: sum('d0_30'), d31_60: sum('d31_60'), d61_90: sum('d61_90'), d90_plus: sum('d90_plus'), disputedCount: sum('disputedCount'), disputedAmount: sum('disputedAmount') },
    over60: { amount: r2(old.reduce((s, c) => s + c.d61_90 + c.d90_plus, 0)), customers: old.length },
  };
}

// ── Insights ──────────────────────────────────────────────────────────────────

export type InsightType = 'menu' | 'timing' | 'leaks' | 'credit';
export type Severity = 'high' | 'medium' | 'low';
export interface Insight { id: string; type: InsightType; severity: Severity; text: string }
export interface InsightInput {
  menu: MenuResult | null; heatmap: HeatmapResult | null; leaks: LeaksResult | null; credit: CreditResult | null; currency?: string;
}

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const TYPE_ORDER: Record<InsightType, number> = { leaks: 0, credit: 1, menu: 2, timing: 3 };
export const MAX_INSIGHTS = 12;

/** "KES 42,000" — whole shillings for a sentence. */
export function moneyText(n: number, currency = 'KES'): string {
  const v = Math.round(Math.abs(n));
  return `${n < 0 && v > 0 ? '-' : ''}${currency || 'KES'} ${v.toLocaleString('en-US')}`;
}
/** A561: a unit cost for a sentence — whole shillings, or two decimals under KES 100 when it has cents ("KES 0.40"). */
export function costText(n: number, currency = 'KES'): string {
  const v = Math.abs(n);
  if (v >= 100 || Number.isInteger(Math.round(v * 100) / 100)) return moneyText(n, currency);
  return `${n < 0 ? '-' : ''}${currency || 'KES'} ${v.toFixed(2)}`;
}
const times = (x: number) => `${(Math.round(x * 10) / 10).toFixed(1)}×`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const list = (names: string[], max = 3) => names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`;

export function buildInsights(input: InsightInput): Insight[] {
  const cur = input.currency || 'KES';
  const out: Insight[] = [];
  const add = (id: string, type: InsightType, severity: Severity, text: string) => out.push({ id, type, severity, text });

  // menu
  const m = input.menu;
  if (m && !m.costsHidden && m.avgUnitMargin !== null) {
    const avg = m.avgUnitMargin;
    for (const it of m.items.filter((i) => i.class === 'plowhorse' && i.rank <= 3)) {
      add(`menu.plowhorse.${it.productId ?? it.name}`, 'menu', 'medium',
        `${it.name} is a Plowhorse: top 3 seller but margin ${moneyText(avg - (it.unitMargin ?? 0), cur)} below average – check the recipe cost or portion, or pair it with a higher-margin item`);
    }
    const puzzle = m.items.filter((i) => i.class === 'puzzle').sort((a, b) => (b.unitMargin ?? 0) - (a.unitMargin ?? 0))[0];
    if (puzzle) {
      add(`menu.puzzle.${puzzle.productId ?? puzzle.name}`, 'menu', 'low',
        `${puzzle.name} is a Puzzle: margin ${moneyText((puzzle.unitMargin ?? 0) - avg, cur)} above average but only ${puzzle.qty} sold – feature it or have staff suggest it`);
    }
    const dogs = m.items.filter((i) => i.class === 'dog');
    if (dogs.length) {
      add('menu.dogs', 'menu', 'low', `${plural(dogs.length, 'item is a Dog', 'items are Dogs')} (low sales and low margin) – consider reworking or dropping ${list(dogs.map((d) => d.name))}`);
    }
  }
  if (m && !m.costsHidden && m.counts.no_cost > 0) {
    const names = m.items.filter((i) => i.class === 'no_cost').map((i) => i.name);
    add('menu.no_cost', 'menu', 'low', `${plural(names.length, 'item sold has', 'items sold have')} no cost set (${list(names)}) – set a cost or a recipe to see the margin`);
  }

  // timing
  const h = input.heatmap;
  if (h && h.totalOrders > 0) {
    if (h.quietest && h.busiest && h.quietest.label !== h.busiest.label) add('timing.quietest', 'timing', 'low', `${h.quietest.label} is your quietest slot`);
    if (h.busiest) add('timing.busiest', 'timing', 'low', `${h.busiest.label} is your busiest slot (${moneyText(h.busiest.revenue, cur)} in the period)`);
  }

  // money leaks
  const l = input.leaks;
  if (l) {
    for (const c of l.cashiers) {
      for (const f of c.flags) {
        const what = f.kind === 'void' ? 'voided' : 'gave discounts';
        const text = f.multiple !== null
          ? `Cashier ${c.name} ${what} ${times(f.multiple)} the branch median this period (${plural(f.events, f.kind === 'void' ? 'void' : 'discount', f.kind === 'void' ? 'voids' : 'discounts')})`
          : `Cashier ${c.name} ${what} ${plural(f.events, 'time', 'times')} this period while the median cashier did not at all`;
        add(`leaks.${f.kind}.${c.cashierId}`, 'leaks', f.kind === 'void' ? 'high' : 'medium', text);
      }
    }
    if (l.totals.dayCloseShort < 0) add('leaks.day_close_short', 'leaks', 'medium', `Day closes came up ${moneyText(-l.totals.dayCloseShort, cur)} short in total this period`);
    if (!l.wastageHidden && (l.totals.wastageValue ?? 0) > 0) {
      const sales = h?.totalRevenue ?? 0;
      const pct = sales > 0 ? ((l.totals.wastageValue ?? 0) / sales) * 100 : null;
      add('leaks.wastage', 'leaks', pct !== null && pct >= 3 ? 'medium' : 'low',
        `Wastage cost ${moneyText(l.totals.wastageValue ?? 0, cur)} this period${pct !== null ? ` (${pct.toFixed(1)}% of sales)` : ''}`);
    }
  }

  // credit
  const c = input.credit;
  if (c) {
    if (c.over60.amount > 0) add('credit.over60', 'credit', 'high', `${moneyText(c.over60.amount, cur)} is over 60 days old on credit (${plural(c.over60.customers, 'customer', 'customers')})`);
    if (c.totals.disputedCount > 0) {
      add('credit.disputed', 'credit', 'medium', `${plural(c.totals.disputedCount, 'disputed credit sale', 'disputed credit sales')} (${moneyText(c.totals.disputedAmount, cur)}) still ${c.totals.disputedCount === 1 ? 'needs' : 'need'} resolving – void or refund what was wrong`);
    }
  }

  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]).slice(0, MAX_INSIGHTS);
}

// ── A553: the overview (KPI row, revenue trend, payment mix) ──────────────────

/** The day `n` days after (or before, negative) a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const d = dayNumber(date);
  return new Date(((d ?? 0) + n) * DAY_MS).toISOString().slice(0, 10);
}
/** Every date from `from` to `to`, both included. */
export function datesIn(from: string, to: string): string[] {
  const days = rangeDays(from, to) ?? 0;
  return Array.from({ length: Math.max(0, days) }, (_, i) => addDays(from, i));
}
/** The previous period of the same length: the `days` days that end the day before `from`. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const days = rangeDays(from, to) ?? 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}
/** The change from `prev` to `now` as a fraction (0.25 = up 25%); null when there is nothing to compare against. */
export function pctChange(now: number, prev: number): number | null {
  if (!Number.isFinite(now) || !Number.isFinite(prev) || prev <= 0) return null;
  return r4((now - prev) / prev);
}

export interface DailyRow { day: string | null; method: string | null; revenue: number | string; orders: number | string }
export type MethodGroup = 'cash' | 'mpesa' | 'card' | 'account' | 'other';
export const METHOD_GROUPS: { key: MethodGroup; label: string }[] = [
  { key: 'cash', label: 'Cash' }, { key: 'mpesa', label: 'M-Pesa' }, { key: 'card', label: 'Card' },
  { key: 'account', label: 'On account' }, { key: 'other', label: 'Other' },
];
/** A payment method (free text since migration 89) → one of the five groups the payment-mix chart shows. */
export function methodGroup(method: string | null | undefined): MethodGroup {
  const m = String(method ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (m === 'cash') return 'cash';
  if (m.startsWith('mpesa') || m === 'mobilemoney') return 'mpesa';
  if (m === 'card' || m === 'visa' || m === 'mastercard' || m === 'pdq' || m.endsWith('card')) return 'card';
  if (m === 'credit' || m === 'account' || m === 'onaccount') return 'account';
  return 'other';
}

/** Gross margin as a share of the revenue of the items WITH a cost (the margin is only known for those); null without. */
export function grossMarginPct(m: MenuResult | null): number | null {
  if (!m || m.costsHidden || m.totals.margin === null) return null;
  const costedRevenue = m.items.filter((i) => i.unitMargin !== null).reduce((s, i) => s + i.revenue, 0);
  return costedRevenue > 0 ? r4(m.totals.margin / costedRevenue) : null;
}

type RiskFigures = Pick<LeakFigures, 'voidValue' | 'itemVoidValue' | 'refundValue' | 'discountValue' | 'wastageValue'>;
/** Money at risk on a day or a period: voids (orders + kitchen items) + refunds + discounts + wastage (when shown). */
export function moneyAtRisk(f: RiskFigures): number {
  return r2(f.voidValue + f.itemVoidValue + f.refundValue + f.discountValue + (f.wastageValue ?? 0));
}

export interface Kpi { value: number | null; prev: number | null; change: number | null }
export interface OverviewDay {
  day: string; revenue: number; orders: number; avgBill: number | null; atRisk: number;
  prevDay: string; prevRevenue: number; prevOrders: number;
}
export interface OverviewResult {
  previous: { from: string; to: string };
  days: OverviewDay[];
  kpis: { revenue: Kpi; orders: Kpi; avgBill: Kpi; margin: Kpi | null; atRisk: Kpi };
  atRiskParts: { voids: number; refunds: number; discounts: number; wastage: number | null };
  paymentMix: { key: MethodGroup; label: string; amount: number; share: number }[];
  marginHidden: boolean; wastageHidden: boolean;
}

/**
 * The overview: the period's days (each against the same day of the previous period, by position), the five KPIs with
 * their change, the money-at-risk split and the payment mix (the period only). `daily` covers BOTH periods (one call);
 * `leaksNow` / `leaksPrev` and `menuNow` / `menuPrev` are each period's answers. Without costs (A490) the margin KPI is
 * null and wastage (valued at cost) is left out of money at risk.
 */
export function buildOverview(input: {
  from: string; to: string; daily: DailyRow[]; leaksNow: LeaksResult; leaksPrev: LeaksResult;
  menuNow: MenuResult | null; menuPrev: MenuResult | null; costs: boolean;
}): OverviewResult {
  const { from, to, costs } = input;
  const prev = previousPeriod(from, to);
  const sales = new Map<string, { revenue: number; orders: number }>();
  const mix: Record<MethodGroup, number> = { cash: 0, mpesa: 0, card: 0, account: 0, other: 0 };
  for (const r of input.daily ?? []) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    if (r.method === null || r.method === undefined) {
      const s = sales.get(day) ?? { revenue: 0, orders: 0 };
      s.revenue += n0(r.revenue); s.orders += n0(r.orders);
      sales.set(day, s);
    } else if (day >= from && day <= to) {
      mix[methodGroup(r.method)] += n0(r.revenue);
    }
  }
  const risky = (f: RiskFigures) => moneyAtRisk(costs ? f : { ...f, wastageValue: null });
  const riskNow = new Map(input.leaksNow.days.map((d) => [d.day, risky(d)]));
  const now = datesIn(from, to), before = datesIn(prev.from, prev.to);
  const days: OverviewDay[] = now.map((day, i) => {
    const s = sales.get(day) ?? { revenue: 0, orders: 0 };
    const p = sales.get(before[i]) ?? { revenue: 0, orders: 0 };
    return {
      day, revenue: r2(s.revenue), orders: s.orders, avgBill: s.orders > 0 ? r2(s.revenue / s.orders) : null,
      atRisk: riskNow.get(day) ?? 0, prevDay: before[i], prevRevenue: r2(p.revenue), prevOrders: p.orders,
    };
  });
  const total = (ds: string[]) => ds.reduce((t, d) => {
    const s = sales.get(d);
    return { revenue: t.revenue + (s?.revenue ?? 0), orders: t.orders + (s?.orders ?? 0) };
  }, { revenue: 0, orders: 0 });
  const a = total(now), b = total(before);
  const kpi = (value: number | null, prevValue: number | null): Kpi => ({
    value, prev: prevValue, change: value === null || prevValue === null ? null : pctChange(value, prevValue),
  });
  const avgA = a.orders > 0 ? r2(a.revenue / a.orders) : null, avgB = b.orders > 0 ? r2(b.revenue / b.orders) : null;
  const t = input.leaksNow.totals;
  let margin: Kpi | null = null;
  if (costs) {
    const mA = grossMarginPct(input.menuNow), mB = grossMarginPct(input.menuPrev);
    // the margin's change is in percentage POINTS (0.02 = up 2 points), not a change of a percentage
    margin = { value: mA, prev: mB, change: mA === null || mB === null ? null : r4(mA - mB) };
  }
  const mixTotal = Object.values(mix).reduce((s, v) => s + v, 0);
  return {
    previous: prev, days,
    kpis: {
      revenue: kpi(r2(a.revenue), r2(b.revenue)), orders: kpi(a.orders, b.orders), avgBill: kpi(avgA, avgB), margin,
      atRisk: kpi(risky(t), risky(input.leaksPrev.totals)),
    },
    atRiskParts: {
      voids: r2(t.voidValue + t.itemVoidValue), refunds: t.refundValue, discounts: t.discountValue,
      wastage: costs ? (t.wastageValue ?? 0) : null,
    },
    paymentMix: METHOD_GROUPS.map((g) => ({ ...g, amount: r2(mix[g.key]), share: mixTotal > 0 ? r4(mix[g.key] / mixTotal) : 0 }))
      .filter((g) => g.amount > 0),
    marginHidden: !costs, wastageHidden: !costs,
  };
}

// ── A558: what sells when (item × time) ───────────────────────────────────────

export interface ItemTimeRow {
  is_total: boolean; product_id: string | null; product_name: string | null;
  qty: number | string; revenue: number | string; cells: unknown;
}
export type DaypartKey = 'morning' | 'lunch' | 'afternoon' | 'evening' | 'late';
export interface Daypart { key: DaypartKey; label: string; from: number; to: number }
/** The dayparts, by the clock hour (East Africa Time). Late runs from 22:00 to the start of the morning. */
export const DAYPARTS: Daypart[] = [
  { key: 'morning', label: 'Morning', from: 5, to: 11 },
  { key: 'lunch', label: 'Lunch', from: 11, to: 15 },
  { key: 'afternoon', label: 'Afternoon', from: 15, to: 18 },
  { key: 'evening', label: 'Evening', from: 18, to: 22 },
  { key: 'late', label: 'Late', from: 22, to: 5 },
];
export const ITEM_TIMES_LIMIT = 100;
export const DAYPART_TOP = 5;
export const HOUR_TOP = 3;

/** The hour the morning starts: 05:00, or later when the owner's day runs past it (a 06:00 cut-off → 06:00). */
export function morningStart(cutoffMinutes = 0): number {
  const c = Math.max(0, Math.min(360, Math.round(n0(cutoffMinutes))));
  return Math.max(5, Math.ceil(c / 60));
}
/** The daypart a clock hour falls in. Hours before the morning (the small hours, or before the cut-off) are Late. */
export function daypartOf(hour: number, cutoffMinutes = 0): DaypartKey {
  const h = ((Math.floor(n0(hour)) % 24) + 24) % 24;
  if (h >= 22 || h < morningStart(cutoffMinutes)) return 'late';
  if (h < 11) return 'morning';
  if (h < 15) return 'lunch';
  if (h < 18) return 'afternoon';
  return 'evening';
}
/** The dayparts with their hours for this business (the morning starts at morningStart). */
export function daypartsFor(cutoffMinutes = 0): Daypart[] {
  const m = morningStart(cutoffMinutes);
  return DAYPARTS.map((d) => (d.key === 'morning' ? { ...d, from: m } : d.key === 'late' ? { ...d, to: m } : d));
}

/** One weekday × hour cell: weekday 0 = Monday … 6 = Sunday (the business day), the clock hour, quantity, revenue. */
export type ItemCell = [number, number, number, number];
export interface ItemTimes {
  productId: string | null; name: string; qty: number; revenue: number; cells: ItemCell[];
  /** quantity per daypart */
  dayparts: Record<DaypartKey, number>;
  bestDaypart: DaypartKey | null; bestDaypartShare: number | null;
  /** the weekday × hour it sells most in */
  peak: { dow: number; day: string; hour: number; qty: number } | null;
}
export interface TopItem { productId: string | null; name: string; qty: number; share: number }
export interface DaypartSummary extends Daypart { qty: number; revenue: number; share: number; top: TopItem[] }
export interface HourSummary { hour: number; label: string; qty: number; revenue: number; top: TopItem[] }
export interface ItemTimesResult {
  items: ItemTimes[];
  totals: { qty: number; revenue: number };
  dayparts: DaypartSummary[];
  hours: HourSummary[];
  /** A560: everything sold (the total row) per business weekday, 0 = Monday — a weekday with 0 did not trade */
  weekdays: number[];
  /** true when only the best ITEM_TIMES_LIMIT sellers were sent (the totals and shares still count every product) */
  limited: boolean;
}

function cellsOf(raw: unknown): ItemCell[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch { arr = []; } }
  if (!Array.isArray(arr)) return [];
  const out: ItemCell[] = [];
  for (const c of arr) {
    if (!Array.isArray(c) || c.length < 4) continue;
    const d = n0(c[0]) - 1, h = n0(c[1]);   // ISO weekday 1 (Monday) … 7 (Sunday)
    if (d < 0 || d > 6 || h < 0 || h > 23) continue;
    out.push([d, h, r4(n0(c[2])), r2(n0(c[3]))]);
  }
  return out;
}
const emptyParts = (): Record<DaypartKey, number> => ({ morning: 0, lunch: 0, afternoon: 0, evening: 0, late: 0 });

/**
 * What sells when: each product's cells and dayparts (its best daypart and peak hour), each daypart's top 5 and each
 * trading hour's top 3 — every share against the TOTAL row (all products, not only the ones sent).
 */
export function summariseItemTimes(rows: ItemTimeRow[], cutoffMinutes = 0, limit = ITEM_TIMES_LIMIT): ItemTimesResult {
  const totalRow = (rows ?? []).find((r) => r.is_total);
  const all = totalRow ? cellsOf(totalRow.cells) : [];
  const items: ItemTimes[] = (rows ?? []).filter((r) => !r.is_total && n0(r.qty) > 0).map((r) => {
    const cells = cellsOf(r.cells);
    const parts = emptyParts();
    let peak: ItemTimes['peak'] = null;
    for (const [d, h, q] of cells) {
      parts[daypartOf(h, cutoffMinutes)] += q;
      if (!peak || q > peak.qty) peak = { dow: d, day: WEEKDAYS[d], hour: h, qty: q };
    }
    const qty = r4(n0(r.qty));
    const keys = Object.keys(parts) as DaypartKey[];
    const best = keys.reduce<DaypartKey | null>((b, k) => (parts[k] > 0 && (b === null || parts[k] > parts[b]) ? k : b), null);
    return {
      productId: r.product_id, name: r.product_name || 'Unnamed item', qty, revenue: r2(n0(r.revenue)), cells,
      dayparts: Object.fromEntries(keys.map((k) => [k, r4(parts[k])])) as Record<DaypartKey, number>,
      bestDaypart: best, bestDaypartShare: best && qty > 0 ? r4(parts[best] / qty) : null, peak,
    };
  }).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || a.name.localeCompare(b.name));

  // the denominators: every product's quantity per daypart and per hour (the total row)
  const partQty = emptyParts(), partRev = emptyParts();
  const hourQty = Array(24).fill(0) as number[], hourRev = Array(24).fill(0) as number[];
  const dayQty = Array(7).fill(0) as number[];
  for (const [d, h, q, v] of all) {
    const k = daypartOf(h, cutoffMinutes);
    partQty[k] += q; partRev[k] += v; hourQty[h] += q; hourRev[h] += v; dayQty[d] += q;
  }
  const totalQty = all.reduce((s, c) => s + c[2], 0);
  const top = (inIt: (c: ItemCell) => boolean, denom: number, n: number): TopItem[] => items
    .map((i) => ({ i, q: i.cells.reduce((s, c) => s + (inIt(c) ? c[2] : 0), 0) })).filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q || b.i.revenue - a.i.revenue || a.i.name.localeCompare(b.i.name)).slice(0, n)
    .map(({ i, q }) => ({ productId: i.productId, name: i.name, qty: r4(q), share: denom > 0 ? r4(q / denom) : 0 }));
  const dayparts: DaypartSummary[] = daypartsFor(cutoffMinutes).map((d) => ({
    ...d, qty: r4(partQty[d.key]), revenue: r2(partRev[d.key]), share: totalQty > 0 ? r4(partQty[d.key] / totalQty) : 0,
    top: top((c) => daypartOf(c[1], cutoffMinutes) === d.key, partQty[d.key], DAYPART_TOP),
  }));
  // the hours that sold, in the day's order: from the morning start round to the small hours
  const start = morningStart(cutoffMinutes);
  const hours: HourSummary[] = [];
  for (let k = 0; k < 24; k++) {
    const h = (start + k) % 24;
    if (hourQty[h] <= 0) continue;
    hours.push({ hour: h, label: hh(h), qty: r4(hourQty[h]), revenue: r2(hourRev[h]), top: top((c) => c[1] === h, hourQty[h], HOUR_TOP) });
  }
  return {
    items, dayparts, hours, weekdays: dayQty.map(r4),
    totals: { qty: r4(totalQty), revenue: r2(totalRow ? n0(totalRow.revenue) : 0) },
    limited: items.length >= limit,
  };
}

// ── A558: "Do this next" — the recommendations ────────────────────────────────

export const MONTH_DAYS = 30;
export const MENU_MIN_QTY = 50;          // no menu advice on fewer items sold than this in the period
export const MENU_MIN_DAYS = 7;          // …or on less than a week
export const PROMOTE_MIN_QTY = 3;
export const PROMOTE_UPLIFT = 0.2;       // the assumed lift from featuring a Puzzle
export const DROP_MIN_DAYS = 14;         // never "drop it" on less than two weeks
export const DROP_TOP = 3;
export const TIMING_MIN_ORDERS = 100;    // no staffing or happy-hour advice on fewer orders
export const TIMING_MIN_DAYS = 7;
export const STAFF_BLOCK_HOURS = 3;
export const STAFF_MIN_MULTIPLE = 2;     // the block takes at least 2× an even share of the sales
export const STAFF_UPLIFT = 0.05;        // the assumed gain from quicker service in the rush
export const QUIET_MAX_RATIO = 0.5;      // the quietest two hours at most half a typical two hours
export const QUIET_FILL = 0.25;          // the assumed share of that gap an offer fills
export const LEAK_TOP = 3;
export const DAY_CLOSE_MIN_SHORT = 500;
export const CREDIT_MIN_OVER60 = 1000;
export const COST_MIN_QTY = 5;
export const MAX_RECOMMENDATIONS = 7;
// A560: what to stock
export const STOCK_MIN_DAYS = 14;        // no stock advice on less than two weeks
export const STOCK_MIN_WEEKDAYS = 2;     // a weekday needs at least two of itself in the period
export const STOCK_UP_MULTIPLE = 1.5;    // a busy day for an item: its typical sales that weekday ≥ 1.5× its average day
export const STOCK_UP_MIN_QTY = 10;      // …and at least 10 units on that weekday
export const STOCK_BUFFER = 0.1;         // 10% over the typical day, so a busier one does not run you out
export const STOCK_UP_ITEMS = 3;         // items named per weekday card
export const STOCK_UP_TOP = 2;           // weekday cards at most
export const STOCK_COVER_DAYS = 2;       // no busy day ahead: today and tomorrow
export const STOCK_LOW_MIN_SHORT = 3;    // units short before a "running low" card
export const STOCK_LOW_TOP = 2;
export const WEEK_TOP = 3;               // the week at a glance: the top 3 per weekday
export const SLOW_MIN_DAYS = 28;         // never "stock less" on less than four weeks
export const SLOW_MAX_PER_WEEK = 2;      // a slow mover sells under 2 a week
export const SLOW_MIN_ITEMS = 5;         // a list of at least 5 items sold to compare with
export const SLOW_TOP = 3;

export type RecKind = 'stock_low' | 'stock_up' | 'slow' | 'promote' | 'rework' | 'staffing' | 'quiet' | 'leak' | 'day_close' | 'credit' | 'cost'
  | 'stock_out' | 'wastage' | 'lapsed' | 'food_cost' | 'thin_margin' | 'cost_rise' | 'stock_move' | 'branch_drop' | 'together';
export type Confidence = 'high' | 'medium' | 'low';
export type Evidence = 'menu' | 'heatmap' | 'leaks' | 'credit' | 'times' | 'stock' | 'customers' | 'costs' | 'branches' | 'together';
export interface Recommendation {
  id: string; kind: RecKind;
  /** verb first: "Stock up for Friday: 140 Tusker lager" */
  title: string;
  /** why, in one sentence, with the numbers */
  why: string;
  /**
   * the estimate in KES (null: no honest KES figure), a month or once, and what kind of money it is. A560: 'at_risk' —
   * the sales lost if an item runs out (units short × what it sells for), never called profit.
   */
  impact: number | null; impactPer: 'month' | 'once' | null; impactKind: 'gain' | 'recover' | 'collect' | 'at_risk' | null;
  /** A560: a stock card's estimate in units — what to have in by `by` (and, running low, what is on hand and to order) */
  stock: (StockBy & { items: StockLine[] }) | null;
  /** A560: a warning to look into (a cashier's voids or discounts) — no estimate, drawn as a warning */
  warning: boolean;
  /** the assumption the estimate rests on, said plainly */
  assumption: string;
  confidence: Confidence;
  /** the tab (or section) that shows the evidence */
  evidence: Evidence;
  /** A565: a stock move to consider — the items and the two branches, never a quantity (the owner decides how much) */
  move?: MoveLine;
  /** A565: the branch a card is about (an underperforming branch) — "What sells when" there */
  branchId?: string;
  /** A565: internal only — orders cards with no estimate inside their group; the route never sends it */
  score?: number;
  /** Multilingual phase 5: the three sentences as phrases (the English above is made from them) — said on the screen */
  say?: { title: Phrase; why: Phrase; assumption: Phrase };
}
export interface StockLine { name: string; qty: number; onHand?: number; order?: number }
/** A stock card's `by` as a phrase (a weekday, "tomorrow", "a week") — multilingual phase 5. */
export type StockBy = { by: string; bySay?: Phrase };
/** A560: an item's stock level now at the branch in view (stock_levels, tracked products only). */
export interface StockLevel { productId: string; onHand: number }
export interface RecInput {
  days: number; costs: boolean; currency?: string;
  menu: MenuResult | null; heatmap: HeatmapResult | null; leaks: LeaksResult | null; credit: CreditResult | null;
  times: ItemTimesResult | null;
  /** A560: the period (business dates) — the weekday counts; without it no stock rule */
  from?: string; to?: string;
  /** A560: the business date now — where "the next busy day" counts from */
  today?: string;
  /** A560: stock levels now (one branch); null or absent — no "running low" card */
  stock?: StockLevel[] | null;
  /** A561: how fast stock goes (on hand only for one branch); null or absent — no run-out or wastage card */
  stockUse?: StockUseResult | null;
  /** A561: who comes back (customers.view / customers.credit only); null or absent — no lapsed-regulars card */
  customers?: CustomersResult | null;
  /** A561: costs and margins (seesCosts only); null or absent — no food-cost, thin-margin or cost-rise card */
  costWatch?: CostsResult | null;
  /** A565: the stock moves worked out across every branch (all-branch viewers, 2+ branches); null or absent — none */
  moves?: StockMove[] | null;
  /** A565: the branch comparison (all-branch viewers, 2+ branches); null or absent — no underperforming card */
  branchCompare?: BranchCompare | null;
  /** A565: the branch in view (null: every branch) — moves touching it, and the run-out cards a move replaces */
  branchInView?: string | null;
  /** A575: what sells together (migration 164); null or absent — no together card */
  together?: TogetherResult | null;
  /** A575: the business type (businesses.type) — the words of the cards; absent: a restaurant's, as before */
  businessType?: string | null;
}

const perMonth = (x: number, days: number) => (days > 0 ? (x * MONTH_DAYS) / days : 0);
const pctText = (x: number) => { const p = x * 100; return `${p < 10 && p > 0 ? p.toFixed(1) : Math.round(p)}%`; };
const qtyText = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : (Math.round(n * 10) / 10).toLocaleString('en-US'));
// ── multilingual phase 5: the phrases the sentences are made of ──
const cw = phrasesOf(SCREEN_COMMON_WORDS);
const rw = phrasesOf(SCREEN_RECS_WORDS);
const aw = phrasesOf(SCREEN_ANALYTICS_WORDS);
/** A counted word ("30 days", "1 order"): the number as written, and the count that picks the plural form. */
const counted = (key: 'nDays' | 'nOrders' | 'nItems' | 'nWeeks', n: number) => cw(key, { count: n });
const daysP = (n: number) => counted('nDays', n);
/** A plural word's count (say.ts writes it "1,234"). */
const nOf = (n: number) => ({ count: n });
/** "3 more" */
const moreP = (n: number) => cw('more', nOf(n));
const weekdayP = (d: number) => cw(`day_${d}` as `day_${0 | 1 | 2 | 3 | 4 | 5 | 6}`);
const slotP = (dow: number, start: number, end: number) => cw('slot', { day: weekdayP(dow), from: hh(start), to: hh(end) });
const partP = (k: DaypartKey) => cw(`part_${k}`);
/** A list said "a, b and c" — with "N more" at the end when some are left out. */
const listP = (xs: PhraseValue[], more = 0): PhraseValue[] => (more > 0 ? [...xs, moreP(more)] : xs);
/** A card's three sentences: the English made from the phrases, the phrases beside it (`say`). */
function said(title: Phrase, why: Phrase, assumption: Phrase): Pick<Recommendation, 'title' | 'why' | 'assumption' | 'say'> {
  return { title: inEnglish(title), why: inEnglish(why), assumption: inEnglish(assumption), say: { title, why, assumption } };
}
/** The menu, when menu advice may be given: costs shown, a margin line, enough sold over enough days. */
function menuReady(i: RecInput): MenuResult | null {
  const m = i.menu;
  if (!i.costs || !m || m.costsHidden || m.avgUnitMargin === null) return null;
  if (m.totals.qty < MENU_MIN_QTY || i.days < MENU_MIN_DAYS) return null;
  return m;
}
const timesFor = (t: ItemTimesResult | null, it: { productId: string | null; name: string }) =>
  t?.items.find((x) => (it.productId ? x.productId === it.productId : !x.productId && x.name === it.name)) ?? null;

/** The best Puzzle (high margin, low popularity): feature it at its best daypart. Impact = margin × 20% more a month. */
export function recPromote(i: RecInput): Recommendation[] {
  const m = menuReady(i); if (!m) return [];
  const cur = i.currency || 'KES';
  const avg = m.avgUnitMargin as number;
  const best = m.items.filter((it) => it.class === 'puzzle' && it.unitMargin !== null && it.qty >= PROMOTE_MIN_QTY)
    .map((it) => ({ it, monthly: perMonth(it.qty, i.days) }))
    .sort((a, b) => (b.it.unitMargin as number) * b.monthly - (a.it.unitMargin as number) * a.monthly)[0];
  if (!best) return [];
  const { it, monthly } = best;
  const t = timesFor(i.times, it);
  const part = t?.bestDaypart ?? null;
  const extra = monthly * PROMOTE_UPLIFT;
  const why = { each: moneyText(it.unitMargin as number, cur), more: moneyText((it.unitMargin as number) - avg, cur), qty: qtyText(it.qty), days: daysP(i.days) };
  return [{
    id: `promote.${it.productId ?? it.name}`, kind: 'promote',
    ...said(part ? rw('promote.titlePart', { name: it.name, part: partP(part) }) : rw('promote.title', { name: it.name }),
      part && t?.bestDaypartShare ? rw('promote.whyPart', { ...why, share: pctText(t.bestDaypartShare), part: partP(part) }) : rw('promote.why', why),
      rw('promote.assumption', { pct: String(Math.round(PROMOTE_UPLIFT * 100)), from: qtyText(Math.round(monthly)), to: qtyText(Math.round(monthly + extra)) })),
    impact: Math.round((it.unitMargin as number) * extra), impactPer: 'month', impactKind: 'gain', stock: null, warning: false,
    confidence: 'low', evidence: 'menu',
  }];
}

/** Dogs (slow and low margin): rework or drop. No KES estimate — it says how little they earn. */
export function recRework(i: RecInput): Recommendation[] {
  const m = menuReady(i); if (!m || i.days < DROP_MIN_DAYS) return [];
  const cur = i.currency || 'KES';
  const dogs = m.items.filter((it) => it.class === 'dog').sort((a, b) => (a.totalMargin ?? 0) - (b.totalMargin ?? 0) || a.qty - b.qty).slice(0, DROP_TOP);
  if (!dogs.length) return [];
  const margin = perMonth(dogs.reduce((s, d) => s + (d.totalMargin ?? 0), 0), i.days);
  const sold = dogs.reduce((s, d) => s + d.qty, 0);
  const one = dogs.length === 1;
  const why = { names: dogs.map((d) => d.name), qty: qtyText(sold), days: daysP(i.days), money: moneyText(margin, cur) };
  return [{
    id: 'rework.dogs', kind: 'rework',
    ...said(one ? rw('rework.titleOne', { name: dogs[0].name }) : rw('rework.title', { count: dogs.length }),
      rw(one ? 'rework.whyOne' : 'rework.why', why),
      rw(analyticsWords(i.businessType).costOfSales === 'Food cost' ? 'rework.assumptionFood' : 'rework.assumptionShop')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: 'medium', evidence: 'menu',
  }];
}

/** Every `width`-hour slot inside the trading hours, on the days that traded (as summariseHeatmap's busiest / quietest). */
export function slotsOf(h: HeatmapResult, width: number): Slot[] {
  const out: Slot[] = [];
  if (!h.tradingHours) return out;
  const { from, to } = h.tradingHours;
  for (let d = 0; d < 7; d++) {
    if (!h.orders[d]?.some((x) => x > 0)) continue;
    for (let s = from; s + width - 1 <= to; s++) {
      let rev = 0, ord = 0;
      for (let k = 0; k < width; k++) { rev += h.revenue[d][s + k]; ord += h.orders[d][s + k]; }
      out.push({ dow: d, day: WEEKDAYS[d], startHour: s, endHour: s + width, label: slotLabel(d, s, s + width), revenue: r2(rev), orders: ord });
    }
  }
  return out;
}
function timingReady(i: RecInput): HeatmapResult | null {
  const h = i.heatmap;
  return h && h.tradingHours && h.totalOrders >= TIMING_MIN_ORDERS && i.days >= TIMING_MIN_DAYS && h.totalRevenue > 0 ? h : null;
}
/** The items sold most in a weekday's hours [fromHour, toHour) (from item × time), by quantity. */
export function topItemsIn(t: ItemTimesResult | null, dow: number, fromHour: number, toHour: number, n = 3): string[] {
  if (!t) return [];
  return t.items.map((it) => ({ it, q: it.cells.reduce((s, c) => s + (c[0] === dow && c[1] >= fromHour && c[1] < toHour ? c[2] : 0), 0) }))
    .filter((x) => x.q > 0).sort((a, b) => b.q - a.q || a.it.name.localeCompare(b.it.name)).slice(0, n).map((x) => x.it.name);
}

/** The busiest three hours of the week: an extra cashier. Impact = 5% more of those hours' sales a month. */
export function recStaffing(i: RecInput): Recommendation[] {
  const h = timingReady(i); if (!h || !h.tradingHours) return [];
  const span = h.tradingHours.to - h.tradingHours.from + 1;
  if (span <= STAFF_BLOCK_HOURS) return [];
  const cur = i.currency || 'KES';
  const block = slotsOf(h, STAFF_BLOCK_HOURS).sort((a, b) => b.revenue - a.revenue || a.dow - b.dow || a.startHour - b.startHour)[0];
  if (!block) return [];
  const share = block.revenue / h.totalRevenue;
  const even = STAFF_BLOCK_HOURS / (7 * span);
  if (share < STAFF_MIN_MULTIPLE * even) return [];
  const items = topItemsIn(i.times, block.dow, block.startHour, block.endHour);
  const why = { share: pctText(share), money: moneyText(block.revenue, cur), orders: counted('nOrders', block.orders), days: daysP(i.days) };
  return [{
    id: `staffing.${block.dow}.${block.startHour}`, kind: 'staffing',
    ...said(rw('staffing.title', { slot: slotP(block.dow, block.startHour, block.endHour) }),
      items.length ? rw('staffing.whyItems', { ...why, items }) : rw('staffing.why', why),
      rw('staffing.assumption', { pct: String(Math.round(STAFF_UPLIFT * 100)) })),
    impact: Math.round(perMonth(block.revenue, i.days) * STAFF_UPLIFT), impactPer: 'month', impactKind: 'gain', stock: null, warning: false,
    confidence: 'low', evidence: 'heatmap',
  }];
}

/** The quietest two hours (at most half a typical two hours): a happy-hour offer. Impact = a quarter of the gap a month. */
export function recQuietSlot(i: RecInput): Recommendation[] {
  const h = timingReady(i); if (!h || !h.quietest || !h.busiest || h.quietest.label === h.busiest.label) return [];
  const cur = i.currency || 'KES';
  const q = h.quietest;
  const typical = median(slotsOf(h, q.endHour - q.startHour).map((s) => s.revenue));
  if (typical === null || typical <= 0 || q.revenue > QUIET_MAX_RATIO * typical) return [];
  return [{
    id: `quiet.${q.dow}.${q.startHour}`, kind: 'quiet',
    ...said(rw('quiet.title', { slot: slotP(q.dow, q.startHour, q.endHour) }),
      rw('quiet.why', { money: moneyText(q.revenue, cur), days: daysP(i.days), typical: moneyText(typical, cur) }),
      rw('quiet.assumption')),
    impact: Math.round(perMonth(typical - q.revenue, i.days) * QUIET_FILL), impactPer: 'month', impactKind: 'gain', stock: null, warning: false,
    confidence: 'low', evidence: 'heatmap',
  }];
}

/**
 * A flagged cashier (A549's flag: ≥ 2× the median, ≥ 5 events). A560 (the owner: "warning only for investigation"): a
 * warning to look into — no KES estimate (a void before payment is not always a loss) and never in the value line.
 */
export function recLeaks(i: RecInput): Recommendation[] {
  const l = i.leaks; if (!l) return [];
  const cur = i.currency || 'KES';
  const out: { rec: Recommendation; value: number }[] = [];
  for (const c of l.cashiers) {
    for (const f of c.flags) {
      const isVoid = f.kind === 'void';
      const value = isVoid ? c.voidValue + c.itemVoidValue : c.discountValue;
      const events = rw(isVoid ? 'leak.voids' : 'leak.discounts', { ...nOf(f.events), money: moneyText(value, cur), days: daysP(i.days) });
      const why = f.multiple !== null
        ? rw(isVoid ? 'leak.whyVoids' : 'leak.whyDiscounts', { events, times: times(f.multiple) })
        : rw(isVoid ? 'leak.whyVoidsNone' : 'leak.whyDiscountsNone', { events });
      out.push({
        value,
        rec: {
          id: `leak.${f.kind}.${c.cashierId ?? c.name}`, kind: 'leak',
          ...said(rw(isVoid ? 'leak.titleVoids' : 'leak.titleDiscounts', { name: c.name }), why, rw('leak.assumption')),
          impact: null, impactPer: null, impactKind: null, stock: null, warning: true,
          confidence: isVoid ? 'high' : 'medium', evidence: 'leaks',
        },
      });
    }
  }
  return out.sort((a, b) => b.value - a.value || a.rec.id.localeCompare(b.rec.id)).slice(0, LEAK_TOP).map((x) => x.rec);
}

/** Day closes short in total: check them. Impact = the shortfall a month. */
export function recDayClose(i: RecInput): Recommendation[] {
  const l = i.leaks; if (!l || -l.totals.dayCloseShort < DAY_CLOSE_MIN_SHORT) return [];
  const cur = i.currency || 'KES';
  const short = -l.totals.dayCloseShort;
  const daysShort = l.days.filter((d) => d.dayCloseVariance < 0).length;
  return [{
    id: 'day_close.short', kind: 'day_close',
    ...said(rw('dayClose.title'), rw('dayClose.why', { money: moneyText(short, cur), days: daysP(daysShort), total: String(i.days) }), rw('dayClose.assumption')),
    impact: Math.round(perMonth(short, i.days)), impactPer: 'month', impactKind: 'recover', stock: null, warning: false,
    confidence: 'medium', evidence: 'leaks',
  }];
}

/** Credit over 60 days: chase it, the top names first. Impact = the amount, once. */
export function recCredit(i: RecInput): Recommendation[] {
  const c = i.credit; if (!c || c.over60.amount < CREDIT_MIN_OVER60) return [];
  const cur = i.currency || 'KES';
  const old = c.customers.filter((x) => x.d61_90 + x.d90_plus > 0)
    .sort((a, b) => (b.d61_90 + b.d90_plus) - (a.d61_90 + a.d90_plus) || a.name.localeCompare(b.name));
  const names = old.slice(0, 3).map((x) => rw('nameMoney', { name: x.name, money: moneyText(x.d61_90 + x.d90_plus, cur) }));
  const more = old.length - names.length;
  return [{
    id: 'credit.over60', kind: 'credit',
    ...said(rw('credit.title', { money: moneyText(c.over60.amount, cur) }), rw('credit.why', { names: listP(names, more) }), rw('credit.assumption')),
    impact: Math.round(c.over60.amount), impactPer: 'once', impactKind: 'collect', stock: null, warning: false,
    confidence: 'high', evidence: 'credit',
  }];
}

/** Items sold with no cost: set one. No KES estimate. Costs only (it tells which items have a cost). */
export function recCostData(i: RecInput): Recommendation[] {
  const m = i.menu; if (!i.costs || !m || m.costsHidden) return [];
  const cur = i.currency || 'KES';
  const missing = m.items.filter((it) => it.class === 'no_cost' && it.qty >= COST_MIN_QTY).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  if (!missing.length) return [];
  const shown = missing.slice(0, 3).map((x) => x.name);
  const revenue = missing.reduce((s, x) => s + x.revenue, 0);
  return [{
    id: 'cost.missing', kind: 'cost',
    ...said(missing.length === 1 ? rw('cost.titleOne', { name: missing[0].name }) : rw('cost.title', { name: missing[0].name, count: missing.length - 1 }),
      rw('cost.why', { names: listP(shown, missing.length - shown.length), money: moneyText(revenue, cur), days: daysP(i.days) }),
      rw('cost.assumption')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: 'medium', evidence: 'costs',
  }];
}

// ── A560: what to stock ───────────────────────────────────────────────────────

/** The weekday of a business date, 0 = Monday … 6 = Sunday. */
export function weekdayOf(date: string): number {
  const d = dayNumber(date) ?? 0;   // 1970-01-01 was a Thursday (3)
  return (((d + 3) % 7) + 7) % 7;
}
/** How many of each weekday (0 = Monday) the period holds. */
export function weekdayCounts(from: string, to: string): number[] {
  const out = Array(7).fill(0) as number[];
  for (const d of datesIn(from, to)) out[weekdayOf(d)] += 1;
  return out;
}
/** What to have in for a typical day's `typical` sales: 10% more, rounded UP (to 1 under 20, to 5 under 100, else to 10). */
export function stockQty(typical: number): number {
  const v = Math.max(0, typical) * (1 + STOCK_BUFFER);
  const step = v < 20 ? 1 : v < 100 ? 5 : 10;
  return Math.ceil(v / step - 1e-9) * step;
}

export interface WeekdayProfile {
  productId: string | null; name: string;
  /** what it sells for on average (revenue / quantity) */
  avgPrice: number;
  /** its typical sales on each weekday (the weekday's quantity / how many of that weekday the period held); null: none */
  perDay: (number | null)[];
  /** its average day: the mean of perDay over the weekdays the business traded */
  avgDay: number;
}
/** Each item's typical sales by weekday — the period's weekday totals over the number of that weekday in it. */
export function weekdayProfiles(t: ItemTimesResult, counts: number[]): WeekdayProfile[] {
  const traded = counts.map((c, d) => c > 0 && (t.weekdays?.[d] ?? 0) > 0);
  const n = traded.filter(Boolean).length;
  return t.items.map((it) => {
    const q = Array(7).fill(0) as number[];
    for (const [d, , qty] of it.cells) q[d] += qty;
    const perDay = q.map((x, d) => (counts[d] > 0 ? x / counts[d] : null));
    const avgDay = n > 0 ? perDay.reduce<number>((s, x, d) => s + (traded[d] ? x ?? 0 : 0), 0) / n : 0;
    return { productId: it.productId, name: it.name, avgPrice: it.qty > 0 ? it.revenue / it.qty : 0, perDay, avgDay };
  });
}
/** A busy day for an item: at least two of that weekday, ≥ 10 units typically, and ≥ 1.5× its average day. */
export function isBusyDay(p: WeekdayProfile, d: number, counts: number[]): boolean {
  const x = p.perDay[d];
  return x !== null && counts[d] >= STOCK_MIN_WEEKDAYS && x >= STOCK_UP_MIN_QTY && p.avgDay > 0 && x >= STOCK_UP_MULTIPLE * p.avgDay - 1e-9;
}
function stockReady(i: RecInput): { counts: number[]; profiles: WeekdayProfile[] } | null {
  const t = i.times;
  if (!t || !t.items.length || !i.from || !i.to || i.days < STOCK_MIN_DAYS) return null;
  const counts = weekdayCounts(i.from, i.to);
  return { counts, profiles: weekdayProfiles(t, counts) };
}
const round0 = (x: number) => Math.round(x);

/**
 * "Stock up for Friday": for each weekday, the items whose typical sales that day are ≥ 1.5× their average day (≥ 10
 * units, ≥ 2 of that weekday in the period). One card per weekday — the two weekdays with the most extra sales (the
 * extra units × what each sells for) — naming its top 3 items by the extra units. The estimate is units, not KES: the
 * typical day plus 10%, rounded up (stockQty).
 */
export function recStockUp(i: RecInput): Recommendation[] {
  const r = stockReady(i); if (!r) return [];
  const { counts, profiles } = r;
  const days: { d: number; score: number; items: { p: WeekdayProfile; typical: number; extra: number }[] }[] = [];
  for (let d = 0; d < 7; d++) {
    const items = profiles.filter((p) => isBusyDay(p, d, counts))
      .map((p) => ({ p, typical: p.perDay[d] as number, extra: (p.perDay[d] as number) - p.avgDay }))
      .sort((a, b) => b.extra - a.extra || a.p.name.localeCompare(b.p.name));
    if (items.length) days.push({ d, score: items.reduce((s, x) => s + x.extra * x.p.avgPrice, 0), items });
  }
  return days.sort((a, b) => b.score - a.score || a.d - b.d).slice(0, STOCK_UP_TOP).map(({ d, items }): Recommendation => {
    const day = WEEKDAYS[d];
    const shown = items.slice(0, STOCK_UP_ITEMS);
    const more = items.length - shown.length;
    const lines = shown.map((x, k) => rw(k === 0 ? 'stockUp.lineFirst' : 'stockUp.line',
      { qty: qtyText(round0(x.typical)), name: x.p.name, avg: qtyText(round0(x.p.avgDay)) }));
    const dayP = weekdayP(d);
    return {
      id: `stock_up.${d}`, kind: 'stock_up',
      ...said(shown.length === 1 ? rw('stockUp.titleOne', { day: dayP, qty: qtyText(stockQty(shown[0].typical)), name: shown[0].p.name })
        : rw('stockUp.title', { day: dayP, name: shown[0].p.name, count: items.length - 1 }),
      rw('stockUp.why', { days: cw(`days_${d}` as `days_${0 | 1 | 2 | 3 | 4 | 5 | 6}`), lines: listP(lines, more) }),
      rw('stockUp.assumption', { day: dayP, count: counts[d] })),
      impact: null, impactPer: null, impactKind: null, warning: false,
      stock: { by: day, bySay: dayP, items: shown.map((x) => ({ name: x.p.name, qty: stockQty(x.typical) })) },
      confidence: counts[d] >= 4 ? 'high' : 'medium', evidence: 'times',
    };
  });
}

/**
 * "Running low before your busy day" — only with stock levels (one branch, tracked items): from today to the end of the
 * item's next busy day (isBusyDay, within the week; none: today and tomorrow) it typically sells `expected`; when what
 * is on hand is below that, order up to the expected sales + 10% (rounded up). KES = the units short (expected − on
 * hand) × what it sells for on average: sales at risk if it runs out, not profit. The two with the most at risk.
 */
export function recRunningLow(i: RecInput): Recommendation[] {
  const r = stockReady(i); if (!r || !i.stock?.length || !i.today) return [];
  const cur = i.currency || 'KES';
  const { counts, profiles } = r;
  const levels = new Map(i.stock.filter((x) => Number.isFinite(x.onHand) && x.onHand >= 0).map((x) => [x.productId, x.onHand]));
  const d0 = weekdayOf(i.today);
  const out: Recommendation[] = [];
  for (const p of profiles) {
    const onHand = p.productId ? levels.get(p.productId) : undefined;
    if (onHand === undefined) continue;
    let k = -1;
    for (let j = 0; j < 7; j++) if (isBusyDay(p, (d0 + j) % 7, counts)) { k = j; break; }
    const horizon = k >= 0 ? k : STOCK_COVER_DAYS - 1;
    let expected = 0;
    for (let j = 0; j <= horizon; j++) expected += p.perDay[(d0 + j) % 7] ?? 0;
    if (expected <= 0 || onHand >= expected) continue;
    const need = stockQty(expected);
    const order = Math.ceil(need - onHand - 1e-9);
    if (order < STOCK_LOW_MIN_SHORT) continue;
    const busy = k >= 0 ? WEEKDAYS[(d0 + k) % 7] : null;
    const busyP = k >= 0 ? weekdayP((d0 + k) % 7) : null;
    const typicalBusy = k >= 0 ? round0(p.perDay[(d0 + k) % 7] ?? 0) : 0;
    const have = rw('low.have', { qty: qtyText(Math.round(onHand * 100) / 100), name: p.name });
    const t = { qty: qtyText(order), name: p.name };
    out.push({
      id: `stock_low.${p.productId}`, kind: 'stock_low',
      ...said(busyP === null ? rw('low.title', t) : k === 0 ? rw('low.titleToday', t) : rw('low.titleBefore', { ...t, day: busyP }),
        busyP === null ? rw('low.why', { have, qty: qtyText(round0(expected)) })
          : k === 0 ? rw('low.whyToday', { have, day: busyP, qty: qtyText(typicalBusy) })
          : rw('low.whyBefore', { have, day: busyP, qty: qtyText(typicalBusy), total: qtyText(round0(expected)) }),
        rw('low.assumption', { cur })),
      impact: Math.round((expected - onHand) * p.avgPrice), impactPer: 'once', impactKind: 'at_risk', warning: false,
      stock: { by: busy ?? 'tomorrow', ...(busyP ? { bySay: busyP } : {}), items: [{ name: p.name, qty: need, onHand, order }] },
      confidence: 'medium', evidence: 'times',
    });
  }
  return out.sort((a, b) => (b.impact ?? 0) - (a.impact ?? 0) || a.id.localeCompare(b.id)).slice(0, STOCK_LOW_TOP);
}

/** The Dogs recRework names (none when it does not run) — the slow movers leave them out, so no item is named twice. */
function reworkNames(i: RecInput): Set<string> {
  const m = menuReady(i); if (!m || i.days < DROP_MIN_DAYS) return new Set();
  return new Set(m.items.filter((it) => it.class === 'dog').sort((a, b) => (a.totalMargin ?? 0) - (b.totalMargin ?? 0) || a.qty - b.qty)
    .slice(0, DROP_TOP).map((it) => it.productId ?? it.name));
}

/**
 * "Slow movers": items sold under 2 a week over at least 4 weeks, from the menu's full list (every product sold), else
 * from what sells when when it holds every product. Not when half the list or more is slow (a quiet business, not a slow
 * item), and not the Dogs the rework card already names. No KES estimate, no talk of what it sells for.
 */
export function recSlowMovers(i: RecInput): Recommendation[] {
  if (i.days < SLOW_MIN_DAYS) return [];
  const fromMenu = !!(i.menu && i.menu.items.length);
  const src: { key: string; name: string; qty: number }[] | null = fromMenu
    ? (i.menu as MenuResult).items.map((x) => ({ key: x.productId ?? x.name, name: x.name, qty: x.qty }))
    : i.times && !i.times.limited ? i.times.items.map((x) => ({ key: x.productId ?? x.name, name: x.name, qty: x.qty })) : null;
  if (!src || src.length < SLOW_MIN_ITEMS) return [];
  const slowAll = src.filter((x) => x.qty > 0 && (x.qty * 7) / i.days < SLOW_MAX_PER_WEEK);
  if (!slowAll.length || slowAll.length * 2 >= src.length) return [];
  const named = reworkNames(i);
  const slow = slowAll.filter((x) => !named.has(x.key)).sort((a, b) => a.qty - b.qty || a.name.localeCompare(b.name));
  if (!slow.length) return [];
  const shown = slow.slice(0, SLOW_TOP);
  const more = slow.length - shown.length;
  const parts = shown.map((x) => rw('nameQty', { name: x.name, qty: qtyText(x.qty) }));
  const one = slow.length === 1;
  return [{
    id: 'slow.items', kind: 'slow',
    ...said(one ? rw('slow.titleOne', { name: slow[0].name }) : rw('slow.title', { count: slow.length }),
      rw(one ? 'slow.whyOne' : 'slow.why', { items: listP(parts, more), days: daysP(i.days), max: String(SLOW_MAX_PER_WEEK) }),
      rw('slow.assumption')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: i.days >= 56 ? 'high' : 'medium', evidence: fromMenu ? 'menu' : 'times',
  }];
}

export interface WeekPlanDay { dow: number; day: string; count: number; top: { productId: string | null; name: string; qty: number }[] }
/**
 * "Your week at a glance — what to prepare each day": for each weekday the period holds, its top 3 items by quantity and
 * their typical sales that day (the weekday's quantity / how many of that weekday, rounded, at least 1).
 */
export function weekPlan(t: ItemTimesResult | null, from: string, to: string): WeekPlanDay[] {
  if (!t) return [];
  const counts = weekdayCounts(from, to);
  const out: WeekPlanDay[] = [];
  for (let d = 0; d < 7; d++) {
    if (!counts[d]) continue;
    const top = t.items.map((it) => ({ it, q: it.cells.reduce((s, c) => s + (c[0] === d ? c[2] : 0), 0) })).filter((x) => x.q > 0)
      .sort((a, b) => b.q - a.q || a.it.name.localeCompare(b.it.name)).slice(0, WEEK_TOP)
      .map(({ it, q }) => ({ productId: it.productId, name: it.name, qty: Math.max(1, Math.round(q / counts[d])) }));
    out.push({ dow: d, day: WEEKDAYS[d], count: counts[d], top });
  }
  return out;
}

// ── Ranking and the value line ────────────────────────────────────────────────

const CONFIDENCE_ORDER: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };
/** A560: stock-out risks first, then stocking up for a busy day, then the rest. */
const kindGroup = (k: RecKind | undefined) => (k === 'stock_low' || k === 'stock_out' || k === 'stock_move' ? 0 : k === 'stock_up' ? 1 : 2);
/**
 * Stock-out risks first, then stock-up-for-a-day, then the rest — each group by the KES at stake (a month, or once),
 * biggest first, no estimate last, then by confidence. At most 7.
 */
export function rankRecommendations(recs: Recommendation[]): Recommendation[] {
  const all = [...recs].sort((a, b) => kindGroup(a.kind) - kindGroup(b.kind) || (b.impact ?? -1) - (a.impact ?? -1)
    || (b.score ?? 0) - (a.score ?? 0) || CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence] || a.id.localeCompare(b.id));
  const top = all.slice(0, MAX_RECOMMENDATIONS);
  // A560: a warning has no estimate, so it would always sort last — the strongest one keeps a place, in the last slot
  // of "the rest" (never in place of a stock card)
  const warning = all.find((r) => r.warning);
  if (warning && !top.includes(warning) && top.length === MAX_RECOMMENDATIONS && kindGroup(top[top.length - 1].kind) === 2) top[top.length - 1] = warning;
  return top;
}

/** Every rule, ranked. A575: what sells together comes from migration 164's analytics_together (the baskets in SQL). */
export function buildRecommendations(i: RecInput): Recommendation[] {
  return rankRecommendations(allRecommendations(i));
}
/** A561: every card the rules give, before the ranking keeps 7 — the tiles' "To do" badge counts them all. */
export function allRecommendations(i: RecInput): Recommendation[] {
  const low = recRunningLow(i);
  // A561: a run-out card never repeats an item A560's running-low card already names (one card per item)
  const named = new Set(low.map((r) => r.id.replace(/^stock_low\./, '')));
  const out = recRunOut(i).filter((r) => !named.has(r.id.replace(/^stock_out\.product\./, '')));
  // A565: a move INTO the branch in view replaces its run-out / running-low card for that item (merged into the move)
  const moves = recStockMoves(i);
  const into = new Map<string, Recommendation>();
  for (const m of moves) if (i.branchInView && m.move && m.move.toId === i.branchInView) for (const it of m.move.items) into.set(`${it.kind}.${it.itemId}`, m);
  const keep = (r: Recommendation, k: string) => {
    const m = into.get(k);
    if (!m || !m.move) return true;
    // once per move, however many of its items replace a card
    if (m.say && !m.say.why.k.endsWith('.moveNote')) {
      const why = rw('moveNote', { why: m.say.why, from: m.move.from });
      m.why = inEnglish(why); m.say = { ...m.say, why };
    }
    return false;
  };
  return [
    ...low.filter((r) => keep(r, `product.${r.id.replace(/^stock_low\./, '')}`)), ...out.filter((r) => keep(r, r.id.replace(/^stock_out\./, ''))),
    ...moves, ...recStockUp(i), ...recSlowMovers(i), ...recBranchDrop(i),
    ...recPromote(i), ...recRework(i), ...recStaffing(i), ...recQuietSlot(i), ...recLeaks(i), ...recDayClose(i), ...recCredit(i),
    ...recCostData(i), ...recWastage(i), ...recLapsed(i), ...recFoodCost(i), ...recThinMargin(i), ...recCostRise(i),
    ...recTogether(i),
  ];
}

export interface Found {
  /** the monthly estimates added up: gains and recoveries only — never a warning, never sales at risk */
  monthly: number;
  /** old credit to collect, once */
  once: number;
  /** sales at risk if the items running low run out */
  atRisk: number;
  /** cards with a KES estimate */
  count: number;
  /** every card; the busy days to stock for; the items running low; the warnings */
  actions: number; stockDays: number; lowItems: number; warnings: number;
  /** A565: stock moves to consider — counted, never valued */
  moves: number;
  /** the line above the cards: "This period: 6 things to act on — …" (null with no card) */
  line: string | null;
  /** Multilingual phase 5: the line as a phrase */
  lineSay: Phrase | null;
}
/**
 * A560: the value line counts what to do rather than one big KES total — the monthly figure is only the gains and
 * recoveries (no price rise exists, and a cashier's voids are a warning, never counted); sales at risk and old credit
 * stand apart.
 */
export function valueFound(recs: Recommendation[], currency = 'KES'): Found {
  const sum = (f: (r: Recommendation) => boolean) => Math.round(recs.filter(f).reduce((s, r) => s + (r.impact ?? 0), 0));
  const monthly = sum((r) => r.impactPer === 'month' && !r.warning && (r.impactKind === 'gain' || r.impactKind === 'recover'));
  const once = sum((r) => r.impactKind === 'collect');
  const atRisk = sum((r) => r.impactKind === 'at_risk');
  const stockDays = recs.filter((r) => r.kind === 'stock_up').length;
  const lowItems = recs.filter((r) => r.kind === 'stock_low' || r.kind === 'stock_out').length;   // A561: running out too
  const warnings = recs.filter((r) => r.warning).length;
  const moves = recs.filter((r) => r.kind === 'stock_move').length;
  const parts: Phrase[] = [];
  if (stockDays) parts.push(aw('partStockDays', nOf(stockDays)));
  if (lowItems) parts.push(atRisk > 0 ? aw('partLowRisk', { ...nOf(lowItems), money: moneyText(atRisk, currency) }) : aw('partLow', nOf(lowItems)));
  if (moves) parts.push(aw('partMoves', nOf(moves)));
  if (once > 0) parts.push(aw('partCredit', { money: moneyText(once, currency) }));
  if (monthly > 0) parts.push(aw('partMonthly', { money: moneyText(monthly, currency) }));
  if (warnings) parts.push(aw('partWarnings', nOf(warnings)));
  const lineSay = recs.length ? (parts.length ? aw('foundParts', { ...nOf(recs.length), parts }) : aw('found', nOf(recs.length))) : null;
  return {
    monthly, once, atRisk, count: recs.filter((r) => r.impact !== null).length, actions: recs.length, stockDays, lowItems, warnings, moves,
    line: lineSay ? inEnglish(lineSay) : null, lineSay,
  };
}

// ── A558: "How was this period?" ──────────────────────────────────────────────

/** "4 Dec" */
const dateP = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return cw('date', { day: String(d), month: cw(`month_${m}` as `month_${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}`) }); };
export interface Summary {
  good: string; worry: string | null; tone: 'up' | 'down' | 'flat';
  /** Multilingual phase 5: the two sentences as phrases */
  say: { good: Phrase; worry: Phrase | null };
}

/**
 * One or two plain sentences from the overview: the good news first (sales up, or else the best other good figure), then
 * the biggest worry (sales down, money at risk up, else the top recommendation). `today` is the business date now: a
 * period ending today reads "in the last N days".
 */
export function buildSummary(input: { from: string; to: string; today: string; overview: OverviewResult; recommendations: Recommendation[]; currency?: string }): Summary {
  const cur = input.currency || 'KES';
  const k = input.overview.kpis;
  const days = rangeDays(input.from, input.to) ?? 1;
  const span = input.to === input.today ? (days === 1 ? aw('spanToday') : aw('spanLast', { days: daysP(days) }))
    : (days === 1 ? aw('spanOn', { date: dateP(input.from) }) : aw('spanFromTo', { from: dateP(input.from), to: dateP(input.to) }));
  const before = days === 1 ? aw('beforeDay') : aw('beforeDays', { days: daysP(days) });
  const sales = k.revenue.value ?? 0;
  const ch = k.revenue.change;
  const risk = aw(input.overview.wastageHidden ? 'riskNoWaste' : 'riskAll');
  const money = moneyText(sales, cur);
  const goods: Phrase[] = [];
  const worries: Phrase[] = [];
  let tone: Summary['tone'] = 'flat';
  let salesLine: Phrase;
  if (sales <= 0) { salesLine = aw('noSales', { span }); tone = 'down'; }
  else if (ch === null) salesLine = aw('sold', { money, span });
  else if (ch >= 0.005) { salesLine = aw('soldMore', { money, span, pct: pctText(ch), before }); goods.push(salesLine); tone = 'up'; }
  else if (ch <= -0.005) { salesLine = aw('soldLess', { money, span, pct: pctText(-ch), before }); worries.push(salesLine); tone = 'down'; }
  else salesLine = aw('soldSame', { money, span, before });
  if (k.avgBill.change !== null && k.avgBill.value !== null && k.avgBill.change >= 0.05) goods.push(aw('billRose', { pct: pctText(k.avgBill.change), money: moneyText(k.avgBill.value, cur) }));
  if (k.margin && k.margin.change !== null && k.margin.change >= 0.01) goods.push(aw('marginRose', { points: (k.margin.change * 100).toFixed(1) }));
  if (k.atRisk.change !== null && k.atRisk.change <= -0.1) goods.push(aw('riskFell', { risk, pct: pctText(-k.atRisk.change) }));
  if (k.atRisk.change !== null && k.atRisk.change >= 0.1 && (k.atRisk.value ?? 0) > 0) worries.push(aw('riskRose', { risk, pct: pctText(k.atRisk.change), money: moneyText(k.atRisk.value ?? 0, cur) }));
  const top = input.recommendations[0];
  if (top) worries.push(aw('biggest', { what: top.say ? lowered(top.say.title) : top.title.charAt(0).toLowerCase() + top.title.slice(1) }));
  // good news first: the sales line when it is good, else the best other good figure, else the sales line as it is
  const goodSay = goods[0] ?? salesLine;
  const worrySay = worries.find((w) => w !== goodSay) ?? null;
  return { good: inEnglish(goodSay), worry: worrySay ? inEnglish(worrySay) : null, tone, say: { good: goodSay, worry: worrySay } };
}

// ── A561: how fast your stock goes ────────────────────────────────────────────

export const STOCK_USE_MIN_DAYS = 7;     // no run-out or wastage card on less than a week
export const STOCK_OUT_DAYS = 3;         // a run-out card when an item lasts under 3 days at the current rate
export const STOCK_OUT_MIN_USED = 5;     // …and it used at least 5 in the period
export const STOCK_OUT_TOP = 2;
export const STOCK_WEEK_DAYS = 7;        // what to order: a week's worth (+10%, rounded up)
export const WASTE_MIN_SHARE = 0.15;     // a wastage card when 15% or more of what was used was thrown away
export const WASTE_MIN_QTY = 5;          // …and at least 5 thrown away
export const TABLE_TOP = 10;             // every table: the top 10
export const STOCK_NOTE_ALL = inEnglish(aw('stockNoteAll'));
/** What the stock tab covers and what it does not, said once. */
export const STOCK_COVERS = inEnglish(aw('stockCovers'));

export interface StockUseRow {
  kind: string; item_id: string | null; item_name: string | null; unit: string | null; by_piece: boolean | null;
  sold: number | string; wasted: number | string; prev_sold: number | string; prev_wasted: number | string; on_hand: number | string | null;
}
export interface StockItem {
  kind: 'product' | 'ingredient'; id: string | null; name: string; unit: string | null;
  /** sold + wasted in the period, and the parts */
  used: number; sold: number; wasted: number;
  prevUsed: number; change: number | null;
  /** average use a day over the period */
  perDay: number;
  /** on hand now at the branch in view (null: every branch, or no level, or a negative level nobody counts) */
  onHand: number | null;
  /** on hand ÷ use a day (null when unknown or nothing is used) */
  daysLeft: number | null;
  /** wasted ÷ used (null when nothing was used) */
  wasteShare: number | null;
}
export interface StockUseResult {
  days: number;
  /** every item used, by what was used */
  items: StockItem[];
  /** the top 10 by days left (soonest out first) and by wastage share; and how many qualified for each */
  runOut: StockItem[]; runOutTotal: number;
  wasted: StockItem[]; wastedTotal: number;
  /** on hand is known (one branch in view) */
  onHandKnown: boolean;
  /** why days left is missing (every branch in view) */
  note: string | null;
  covers: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The stock use rows → each item's use, use a day, days left (one branch) and wastage share; the two top-10 lists. */
export function summariseStockUse(rows: StockUseRow[], days: number, onHandKnown: boolean, note: string | null = null): StockUseResult {
  const d = Math.max(1, days);
  const items: StockItem[] = (rows ?? []).map((r): StockItem => {
    const sold = Math.max(0, n0(r.sold)), wasted = Math.max(0, n0(r.wasted));
    const used = sold + wasted;
    const prevUsed = Math.max(0, n0(r.prev_sold)) + Math.max(0, n0(r.prev_wasted));
    const raw = r.on_hand === null || r.on_hand === undefined ? null : n0(r.on_hand);
    const onHand = onHandKnown && raw !== null && raw >= 0 ? r2(raw) : null;
    const perDay = used / d;
    return {
      kind: r.kind === 'ingredient' ? 'ingredient' : 'product', id: r.item_id, name: r.item_name || 'Unnamed item', unit: r.unit ?? null,
      used: r4(used), sold: r4(sold), wasted: r4(wasted), prevUsed: r4(prevUsed), change: pctChange(used, prevUsed),
      perDay: r4(perDay), onHand, daysLeft: onHand !== null && perDay > 0 ? r1(onHand / perDay) : null,
      wasteShare: used > 0 ? r4(wasted / used) : null,
    };
  }).filter((x) => x.used > 0 || x.prevUsed > 0)
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name));
  const runAll = items.filter((x) => x.daysLeft !== null).sort((a, b) => (a.daysLeft as number) - (b.daysLeft as number) || b.perDay - a.perDay || a.name.localeCompare(b.name));
  const wasteAll = items.filter((x) => x.wasted > 0).sort((a, b) => (b.wasteShare ?? 0) - (a.wasteShare ?? 0) || b.wasted - a.wasted || a.name.localeCompare(b.name));
  return {
    days: d, items, runOut: runAll.slice(0, TABLE_TOP), runOutTotal: runAll.length, wasted: wasteAll.slice(0, TABLE_TOP), wastedTotal: wasteAll.length,
    onHandKnown, note: onHandKnown ? null : note, covers: STOCK_COVERS,
  };
}

const unitText = (it: { unit: string | null }) => (it.unit ? ` ${it.unit}` : '');
/** "about 2 days" — never "0 days" for an item still on the shelf. */
export function daysLeftPhrase(daysLeft: number): Phrase {
  return rw('out.left', nOf(Math.max(1, Math.round(daysLeft))));
}
export function daysLeftText(daysLeft: number): string {
  return inEnglish(daysLeftPhrase(daysLeft));
}

/**
 * "Tusker lager runs out in about 2 days at your current rate — order now": an item (product or ingredient) whose stock
 * at the branch in view lasts under 3 days at this period's average use a day (sales + wastage), used ≥ 5 in the
 * period, ≥ 7 days of data. What to order: a week's worth (7 days of use + 10%, rounded up) less what is on hand. No KES.
 */
export function recRunOut(i: RecInput): Recommendation[] {
  const s = i.stockUse;
  if (!s || !s.onHandKnown || i.days < STOCK_USE_MIN_DAYS) return [];
  return s.items.filter((x) => x.daysLeft !== null && x.daysLeft < STOCK_OUT_DAYS && x.used >= STOCK_OUT_MIN_USED && x.perDay > 0)
    .sort((a, b) => (a.daysLeft as number) - (b.daysLeft as number) || b.perDay - a.perDay || a.name.localeCompare(b.name))
    .slice(0, STOCK_OUT_TOP).map((x): Recommendation => {
      const onHand = x.onHand as number;
      const need = stockQty(x.perDay * STOCK_WEEK_DAYS);
      const order = Math.max(0, Math.ceil(need - onHand - 1e-9));
      const title = onHand <= 0 ? rw('out.titleGone', { name: x.name })
        : rw('out.title', { name: x.name, left: daysLeftPhrase(x.daysLeft as number) });
      const why = { qty: qtyText(onHand), unit: unitText(x), perDay: qtyText(r1(x.perDay)), used: qtyText(r1(x.used)), days: daysP(i.days) };
      return {
        id: `stock_out.${x.kind}.${x.id ?? x.name}`, kind: 'stock_out',
        ...said(title, x.wasted > 0 ? rw('out.whyWasted', { ...why, wasted: qtyText(r1(x.wasted)) }) : rw('out.why', why), rw('out.assumption')),
        impact: null, impactPer: null, impactKind: null, warning: false,
        stock: { by: 'a week', items: [{ name: x.name, qty: need, onHand, order }] },
        confidence: i.days >= 14 ? 'high' : 'medium', evidence: 'stock',
      };
    });
}

/** "You throw away 20% of your milk — …": 15% or more of what an item used was thrown away (≥ 5, ≥ 7 days). One card. */
export function recWastage(i: RecInput): Recommendation[] {
  const s = i.stockUse;
  if (!s || i.days < STOCK_USE_MIN_DAYS) return [];
  const bad = s.items.filter((x) => (x.wasteShare ?? 0) >= WASTE_MIN_SHARE - 1e-9 && x.wasted >= WASTE_MIN_QTY)
    .sort((a, b) => (b.wasteShare ?? 0) - (a.wasteShare ?? 0) || b.wasted - a.wasted || a.name.localeCompare(b.name));
  if (!bad.length) return [];
  const top = bad[0];
  const others = bad.slice(1, 3).map((x) => rw('namePct', { name: x.name, pct: pctText(x.wasteShare ?? 0) }));
  const more = bad.length - 1 - others.length;
  const why = { wasted: qtyText(r1(top.wasted)), unit: unitText(top), used: qtyText(r1(top.used)), days: daysP(i.days) };
  return [{
    id: `wastage.${top.kind}.${top.id ?? top.name}`, kind: 'wastage',
    ...said(rw('waste.title', { pct: pctText(top.wasteShare ?? 0), name: top.name }),
      others.length ? rw('waste.whyAlso', { ...why, others: listP(others, more) }) : rw('waste.why', why),
      rw('waste.assumption')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: top.used >= 20 ? 'high' : 'medium', evidence: 'stock',
  }];
}

// ── A561: who comes back ──────────────────────────────────────────────────────

export const CUSTOMER_COVERAGE_LOW = 0.2;   // under 20% of orders with a customer: say so
export const REGULAR_MIN_VISITS = 4;        // a regular: at least 4 visits in the 90 days to the period's end
export const REGULAR_MAX_GAP = 15;          // …about every two weeks or more often (at least 2 a month)
export const LAPSED_MULTIPLE = 2;           // gone quiet: no visit for twice their usual gap
export const LAPSED_MIN_DAYS = 14;          // …and at least two weeks
export const LAPSED_NAMED = 3;

export interface CustomerAggRow {
  kind: string; which: string | null; day: string | null; order_type: string | null; orders: number | string | null; sales: number | string | null;
  linked_orders: number | string | null; linked_sales: number | string | null; customers: number | string | null; new_customers: number | string | null;
  customer_id: string | null; customer_name: string | null; phone: string | null; visits: number | string | null; spend: number | string | null;
  prev_visits: number | string | null; visits_90: number | string | null; first_90: string | null; last_visit: string | null;
}
export interface PeriodCustomers { orders: number; sales: number; linkedOrders: number; linkedSales: number; customers: number; newCustomers: number; returning: number }
export interface CustomerLine {
  customerId: string; name: string; phone: string | null; visits: number; spend: number; lastVisit: string | null;
  visits90: number; gap: number | null; regular: boolean; daysSince: number | null;
}
export type OrderTypeKey = 'dine_in' | 'takeaway' | 'delivery' | 'other';
export const ORDER_TYPES: { key: OrderTypeKey; label: string }[] = [
  { key: 'dine_in', label: 'Dine-in' }, { key: 'takeaway', label: 'Takeaway' }, { key: 'delivery', label: 'Delivery' }, { key: 'other', label: 'Counter and other' },
];
export interface MixBucket { from: string; to: string; orders: Record<OrderTypeKey, number>; total: number; sales: number; avgBill: number | null }
export interface CustomersResult {
  customersHidden: boolean;
  now: PeriodCustomers; prev: PeriodCustomers;
  change: { customers: number | null; newCustomers: number | null; returning: number | null };
  coverage: { share: number | null; low: boolean; note: string | null };
  /** the top 10 by spend; how many customers came in the period */
  top: CustomerLine[]; totalCustomers: number;
  frequency: { regulars: number; medianGap: number | null };
  /** regulars gone quiet, the best regulars first */
  lapsed: CustomerLine[];
  avgBill: { customer: number | null; walkIn: number | null };
  /** the order-type mix and the average bill, per day (≤ 31 days) or per 7-day block */
  mix: MixBucket[]; byWeek: boolean;
  mixTotals: { key: OrderTypeKey; label: string; orders: number; share: number }[];
  asOf: string;
}

/** An order type (free text) → one of the four groups the mix shows. */
export function orderTypeGroup(t: string | null | undefined): OrderTypeKey {
  const s = String(t ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'dine_in' || s === 'dinein' || s === 'table') return 'dine_in';
  if (s === 'takeaway' || s === 'take_away' || s === 'pickup' || s === 'collection') return 'takeaway';
  if (s === 'delivery') return 'delivery';
  return 'other';
}
const daysFrom = (a: string, b: string) => (rangeDays(a, b) ?? 1) - 1;   // b − a in days
const emptyPeriod = (): PeriodCustomers => ({ orders: 0, sales: 0, linkedOrders: 0, linkedSales: 0, customers: 0, newCustomers: 0, returning: 0 });

/**
 * Who comes back: new against returning in this and the previous period, the top 10 by spend, how often regulars come,
 * the regulars gone quiet, the average bill with a customer against a walk-in, and the order-type mix over the period.
 * `asOf` (a business date): the end of the period, or today when the period runs past it.
 */
export function summariseCustomers(rows: CustomerAggRow[], from: string, to: string, asOf: string, customersHidden = false): CustomersResult {
  const pe = { now: emptyPeriod(), prev: emptyPeriod() };
  for (const r of (rows ?? []).filter((x) => x.kind === 'period')) {
    const p = r.which === 'prev' ? pe.prev : pe.now;
    p.orders = n0(r.orders); p.sales = r2(n0(r.sales)); p.linkedOrders = n0(r.linked_orders); p.linkedSales = r2(n0(r.linked_sales));
    p.customers = n0(r.customers); p.newCustomers = n0(r.new_customers); p.returning = Math.max(0, p.customers - p.newCustomers);
  }
  const share = pe.now.orders > 0 ? r4(pe.now.linkedOrders / pe.now.orders) : null;
  const low = share !== null && share < CUSTOMER_COVERAGE_LOW;
  const note = share !== null && low
    ? inEnglish(aw('coverageLow', { pct: pctText(share) })) : null;

  const lines: CustomerLine[] = (rows ?? []).filter((x) => x.kind === 'customer' && x.customer_id).map((r): CustomerLine => {
    const v90 = n0(r.visits_90);
    const last = r.last_visit ? String(r.last_visit).slice(0, 10) : null;
    const first90 = r.first_90 ? String(r.first_90).slice(0, 10) : null;
    const gap = v90 >= 2 && first90 && last ? r1(daysFrom(first90, last) / (v90 - 1)) : null;
    return {
      customerId: r.customer_id as string, name: r.customer_name || 'Unnamed customer', phone: r.phone ?? null,
      visits: n0(r.visits), spend: r2(n0(r.spend)), lastVisit: last, visits90: v90, gap,
      regular: v90 >= REGULAR_MIN_VISITS && gap !== null && gap <= REGULAR_MAX_GAP,
      daysSince: last ? Math.max(0, daysFrom(last, asOf)) : null,
    };
  });
  const top = lines.filter((c) => c.visits > 0).sort((a, b) => b.spend - a.spend || b.visits - a.visits || a.name.localeCompare(b.name)).slice(0, TABLE_TOP);
  const regulars = lines.filter((c) => c.regular);
  const lapsed = regulars.filter((c) => c.daysSince !== null && c.daysSince > LAPSED_MULTIPLE * (c.gap as number) && c.daysSince >= LAPSED_MIN_DAYS)
    .sort((a, b) => b.visits90 - a.visits90 || (b.daysSince ?? 0) - (a.daysSince ?? 0) || a.name.localeCompare(b.name));

  // the order-type mix and the average bill: per day (≤ 31 days), else per 7-day block from the period's start
  const days = datesIn(from, to);
  const byWeek = days.length > 31;
  const step = byWeek ? 7 : 1;
  const buckets: MixBucket[] = [];
  for (let k = 0; k < days.length; k += step) {
    buckets.push({ from: days[k], to: days[Math.min(days.length - 1, k + step - 1)], orders: { dine_in: 0, takeaway: 0, delivery: 0, other: 0 }, total: 0, sales: 0, avgBill: null });
  }
  const totals: Record<OrderTypeKey, number> = { dine_in: 0, takeaway: 0, delivery: 0, other: 0 };
  for (const r of (rows ?? []).filter((x) => x.kind === 'type' && x.day)) {
    const idx = rangeDays(from, String(r.day).slice(0, 10));
    if (idx === null || idx < 1 || idx > days.length) continue;
    const b = buckets[Math.floor((idx - 1) / step)];
    const g = orderTypeGroup(r.order_type);
    b.orders[g] += n0(r.orders); b.total += n0(r.orders); b.sales += n0(r.sales); totals[g] += n0(r.orders);
  }
  for (const b of buckets) { b.sales = r2(b.sales); b.avgBill = b.total > 0 ? r2(b.sales / b.total) : null; }
  const allOrders = Object.values(totals).reduce((s, v) => s + v, 0);
  const walkOrders = pe.now.orders - pe.now.linkedOrders;
  const out: CustomersResult = {
    customersHidden: false, now: pe.now, prev: pe.prev,
    change: {
      customers: pctChange(pe.now.customers, pe.prev.customers), newCustomers: pctChange(pe.now.newCustomers, pe.prev.newCustomers),
      returning: pctChange(pe.now.returning, pe.prev.returning),
    },
    coverage: { share, low, note },
    top, totalCustomers: pe.now.customers,
    frequency: { regulars: regulars.length, medianGap: median(regulars.map((c) => c.gap as number)) },
    lapsed,
    avgBill: {
      customer: pe.now.linkedOrders > 0 ? r2(pe.now.linkedSales / pe.now.linkedOrders) : null,
      walkIn: walkOrders > 0 ? r2((pe.now.sales - pe.now.linkedSales) / walkOrders) : null,
    },
    mix: buckets, byWeek,
    mixTotals: ORDER_TYPES.map((t) => ({ ...t, orders: totals[t.key], share: allOrders > 0 ? r4(totals[t.key] / allOrders) : 0 })).filter((t) => t.orders > 0),
    asOf,
  };
  return customersHidden ? customersWithheld(out) : out;
}
/** Without customers.view / customers.credit: the order-type mix and the average bill stay (no customer in them). */
export function customersWithheld(c: CustomersResult): CustomersResult {
  return {
    ...c, customersHidden: true, top: [], lapsed: [], totalCustomers: 0, frequency: { regulars: 0, medianGap: null },
    change: { customers: null, newCustomers: null, returning: null }, coverage: { share: null, low: false, note: null },
    avgBill: { customer: null, walkIn: null },
    now: { ...emptyPeriod(), orders: c.now.orders, sales: c.now.sales }, prev: { ...emptyPeriod(), orders: c.prev.orders, sales: c.prev.sales },
  };
}

/**
 * "5 regulars have not been back in over 3 weeks — call or message them": regulars (≥ 4 visits in 90 days, about every
 * two weeks or more often) with no visit for twice their usual gap and at least two weeks. Three names in the card, then
 * "N more"; the Customers tab lists them (10 at a time). No KES estimate.
 */
export function recLapsed(i: RecInput): Recommendation[] {
  const c = i.customers;
  if (!c || c.customersHidden || !c.lapsed.length) return [];
  const n = c.lapsed.length;
  const minSince = Math.min(...c.lapsed.map((x) => x.daysSince ?? 0));
  const weeks = Math.floor(minSince / 7);
  const named = c.lapsed.slice(0, LAPSED_NAMED).map((x) => rw('lapsed.name', { name: x.name, gap: qtyText(Math.round(x.gap ?? 0)), since: String(x.daysSince) }));
  const more = n - named.length;
  return [{
    id: 'lapsed.regulars', kind: 'lapsed',
    ...said(n === 1 ? rw('lapsed.titleOne', { name: c.lapsed[0].name, days: daysP(c.lapsed[0].daysSince ?? 0) })
      : rw('lapsed.title', { count: n, weeks: counted('nWeeks', weeks) }),
      rw('lapsed.why', { names: listP(named, more) }),
      rw('lapsed.assumption', { visits: String(REGULAR_MIN_VISITS) })),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: 'medium', evidence: 'customers',
  }];
}

// ── A561: what each sale really earns ─────────────────────────────────────────

export const FOOD_COST_RISE = 0.02;      // a food-cost card when it rose 2 points or more
export const THIN_MIN_QTY = 5;           // the thinnest-margin table: items sold at least 5
export const THIN_MAX = 0.2;             // a thin-margin card under 20% …
export const THIN_CARD_MIN_QTY = 10;     // … sold at least 10
export const COST_RISE_MIN = 0.05;       // a cost-rise card when an ingredient's cost rose 5% or more
export const NO_COST_BANNER = 0.05;      // the page's call-out when 5% or more of sales have no cost

export interface CostWatchRow {
  kind: string; item_id: string | null; item_name: string | null; unit: string | null; cost_start: number | string | null; cost_end: number | string | null;
  changes: number | string | null; used_in: number | string | null; delta: number | string | null; cost_now: number | string | null; names: string[] | null;
}
export interface ThinItem { productId: string | null; name: string; qty: number; avgPrice: number; unitCost: number; unitMargin: number; marginPct: number; topIngredient: string | null }
export interface CostRise {
  ingredientId: string | null; name: string; unit: string | null; from: number; to: number; change: number; changes: number; usedIn: number;
  products: { name: string; delta: number; qty: number; extra: number }[]; extraMonth: number;
}
export interface NoCostItem { productId: string | null; name: string; category: string | null; qty: number; revenue: number }
export interface CostsResult {
  days: number;
  foodCost: { now: number | null; prev: number | null; change: number | null; costedShare: number | null; movers: { name: string; now: number; prev: number }[] };
  thin: ThinItem[]; thinTotal: number;
  rises: CostRise[]; risesTotal: number; historyNote: string;
  noCost: { items: NoCostItem[]; total: number; revenue: number; share: number | null; unsold: number; unsoldNames: string[] };
}
/** Food cost: the cost of what was sold ÷ what it sold for, over the items with a cost (1 − the gross margin). */
export const foodCostOf = (m: MenuResult | null) => { const g = grossMarginPct(m); return g === null ? null : r4(1 - g); };
/** The share of the period's item sales with no cost (null without costs or sales). */
export function noCostShare(m: MenuResult | null): { share: number | null; items: number; revenue: number } {
  if (!m || m.costsHidden || m.totals.revenue <= 0) return { share: null, items: 0, revenue: 0 };
  const none = m.items.filter((x) => x.unitCost === null);
  const revenue = r2(none.reduce((s, x) => s + x.revenue, 0));
  return { share: r4(revenue / m.totals.revenue), items: none.length, revenue };
}

/** Costs and margins (seesCosts only): food cost now and before, the thinnest margins, ingredient cost rises, items with no cost. */
export function buildCosts(input: { menu: MenuResult; menuPrev: MenuResult | null; watch: CostWatchRow[]; days: number }): CostsResult {
  const { menu: m, menuPrev: mp, days } = input;
  const w = input.watch ?? [];
  const now = foodCostOf(m), prev = foodCostOf(mp);
  const costed = m.items.filter((x) => x.unitCost !== null);
  const costedRev = costed.reduce((s, x) => s + x.revenue, 0);
  const prevCosted = (mp?.items ?? []).filter((x) => x.unitCost !== null);
  const prevRev = prevCosted.reduce((s, x) => s + x.revenue, 0);
  const key = (x: { productId: string | null; name: string }) => x.productId ?? `name:${x.name}`;
  // a mover: an item whose cost took a bigger share of the costed sales than before (its mix or its selling level moved)
  const prevShare = new Map(prevCosted.map((x) => [key(x), prevRev > 0 ? ((x.unitCost as number) * x.qty) / prevRev : 0]));
  const movers = costed.map((x) => ({ name: x.name, now: costedRev > 0 ? ((x.unitCost as number) * x.qty) / costedRev : 0, prev: prevShare.get(key(x)) ?? 0 }))
    .filter((x) => x.now - x.prev > 0.001).sort((a, b) => (b.now - b.prev) - (a.now - a.prev) || a.name.localeCompare(b.name)).slice(0, 3)
    .map((x) => ({ name: x.name, now: r4(x.now), prev: r4(x.prev) }));
  const topIng = new Map(w.filter((r) => r.kind === 'top_ingredient' && r.item_id).map((r) => [r.item_id as string, r.item_name ?? null]));
  const thinAll = costed.filter((x) => x.qty >= THIN_MIN_QTY && x.avgPrice > 0).map((x): ThinItem => ({
    productId: x.productId, name: x.name, qty: x.qty, avgPrice: x.avgPrice, unitCost: x.unitCost as number, unitMargin: x.unitMargin as number,
    marginPct: r4((x.unitMargin as number) / x.avgPrice), topIngredient: x.productId ? topIng.get(x.productId) ?? null : null,
  })).sort((a, b) => a.marginPct - b.marginPct || b.qty - a.qty || a.name.localeCompare(b.name));
  const qtyOf = new Map(m.items.filter((x) => x.productId).map((x) => [x.productId as string, x.qty]));
  const productRows = w.filter((r) => r.kind === 'product' && r.item_id);
  const risesAll = w.filter((r) => r.kind === 'ingredient' && n0(r.cost_start) > 0 && n0(r.cost_end) > n0(r.cost_start)).map((r): CostRise => {
    const from = n0(r.cost_start), to = n0(r.cost_end);
    return {
      ingredientId: r.item_id, name: r.item_name || 'Unnamed ingredient', unit: r.unit ?? null, from: r4(from), to: r4(to), change: r4((to - from) / from),
      changes: n0(r.changes), usedIn: n0(r.used_in), products: [], extraMonth: 0,
    };
  }).sort((a, b) => b.change - a.change || a.name.localeCompare(b.name));
  // a product row is one product × one moved ingredient: what that ingredient's rise adds to one serving
  for (const rise of risesAll) {
    for (const p of productRows) {
      const delta = n0(p.delta);
      if (delta <= 0 || !(p.names ?? []).includes(rise.ingredientId ?? '')) continue;
      const qty = qtyOf.get(p.item_id as string) ?? 0;
      rise.products.push({ name: p.item_name || 'Unnamed item', delta: r2(delta), qty, extra: r2(delta * qty) });
    }
    rise.products.sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
    rise.extraMonth = Math.round(perMonth(rise.products.reduce((s, x) => s + x.extra, 0), days));
  }
  const none = m.items.filter((x) => x.unitCost === null).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  const unsold = w.find((r) => r.kind === 'unsold_no_cost');
  const nc = noCostShare(m);
  return {
    days,
    foodCost: { now, prev, change: now === null || prev === null ? null : r4(now - prev), costedShare: m.totals.revenue > 0 ? r4(costedRev / m.totals.revenue) : null, movers },
    thin: thinAll.slice(0, TABLE_TOP), thinTotal: thinAll.length,
    rises: risesAll.slice(0, TABLE_TOP), risesTotal: risesAll.length,
    historyNote: inEnglish(aw('costHistory')),
    noCost: {
      items: none.slice(0, TABLE_TOP).map((x) => ({ productId: x.productId, name: x.name, category: x.category, qty: x.qty, revenue: x.revenue })),
      total: none.length, revenue: nc.revenue, share: nc.share,
      unsold: n0(unsold?.changes), unsoldNames: (unsold?.names ?? []).filter(Boolean),
    },
  };
}

/** "Your food cost rose from 31% to 35% — check the biggest movers". Impact = the rise × the costed sales, a month. */
export function recFoodCost(i: RecInput): Recommendation[] {
  const c = i.costWatch; const m = menuReady(i);
  if (!c || !m) return [];
  const f = c.foodCost;
  if (f.now === null || f.prev === null || f.change === null || f.change < FOOD_COST_RISE - 1e-9) return [];
  const costedRev = m.items.filter((x) => x.unitCost !== null).reduce((s, x) => s + x.revenue, 0);
  const names = f.movers.map((x) => x.name);
  const food = analyticsWords(i.businessType).costOfSales === 'Food cost';   // A575: a shop's own words
  return [{
    id: 'food_cost.rise', kind: 'food_cost',
    ...said(rw(food ? 'foodCost.titleFood' : 'foodCost.titleShop', { from: pctText(f.prev), to: pctText(f.now) }),
      names.length ? rw(food ? 'foodCost.whyFood' : 'foodCost.whyShop', { names }) : rw(food ? 'foodCost.whyFoodNone' : 'foodCost.whyShopNone'),
      rw(food ? 'foodCost.assumptionFood' : 'foodCost.assumptionShop', { pct: pctText(f.prev) })),
    impact: Math.round(perMonth(f.change * costedRev, i.days)), impactPer: 'month', impactKind: 'recover', stock: null, warning: false,
    confidence: 'low', evidence: 'costs',
  }];
}

/** "Chips masala earns 12% — check the portion or the oil cost": the best seller (≥ 10 sold) earning under 20%. No KES. */
export function recThinMargin(i: RecInput): Recommendation[] {
  const c = i.costWatch; const m = menuReady(i);
  if (!c || !m) return [];
  const cur = i.currency || 'KES';
  const thin = c.thin.filter((x) => x.marginPct < THIN_MAX && x.qty >= THIN_CARD_MIN_QTY).sort((a, b) => b.qty - a.qty || a.marginPct - b.marginPct);
  if (!thin.length) return [];
  const t = thin[0];
  const others = thin.slice(1, 3).map((x) => rw('namePct', { name: x.name, pct: pctText(Math.max(0, x.marginPct)) }));
  const head = { name: t.name, pct: pctText(Math.max(0, t.marginPct)) };
  const why = { price: moneyText(t.avgPrice, cur), left: moneyText(Math.max(0, t.unitMargin), cur), qty: qtyText(t.qty), days: daysP(i.days) };
  return [{
    id: `thin.${t.productId ?? t.name}`, kind: 'thin_margin',
    ...said(t.topIngredient ? rw('thin.titleIngredient', { ...head, ingredient: t.topIngredient.toLowerCase() }) : rw('thin.title', head),
      others.length ? rw('thin.whyAlso', { ...why, others }) : rw('thin.why', why),
      rw('thin.assumption')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: 'medium', evidence: 'costs',
  }];
}

/** "Compare suppliers for cooking oil: its cost rose 25%": the rise (≥ 5%) that costs the most a month in what you sell. */
export function recCostRise(i: RecInput): Recommendation[] {
  const c = i.costWatch;
  if (!c || !i.costs || i.days < MENU_MIN_DAYS) return [];
  const cur = i.currency || 'KES';
  const r = c.rises.filter((x) => x.change >= COST_RISE_MIN - 1e-9 && x.extraMonth > 0).sort((a, b) => b.extraMonth - a.extraMonth || b.change - a.change)[0];
  if (!r) return [];
  const names = r.products.map((p) => p.name);
  const shown = names.slice(0, 2);
  const one = names.length === 1;
  const why = { name: r.name, from: costText(r.from, cur), to: costText(r.to, cur), names: listP(shown, names.length - shown.length) };
  return [{
    id: `cost_rise.${r.ingredientId ?? r.name}`, kind: 'cost_rise',
    ...said(rw('rise.title', { name: r.name, pct: pctText(r.change) }),
      r.unit ? rw(one ? 'rise.whyUnitOne' : 'rise.whyUnit', { ...why, unit: r.unit }) : rw(one ? 'rise.whyOne' : 'rise.why', why),
      rw('rise.assumption')),
    impact: r.extraMonth, impactPer: 'month', impactKind: 'recover', stock: null, warning: false,
    confidence: 'medium', evidence: 'costs',
  }];
}

// ── A561: the tiles' hooks ────────────────────────────────────────────────────

export type TileKey = 'menu' | 'heatmap' | 'leaks' | 'credit' | 'stock' | 'branches' | 'customers' | 'costs';
export interface TileHook {
  text: string; alert: boolean; hidden: boolean;
  /** Multilingual phase 5: the text as a phrase */
  say: Phrase;
}
const TILE_OF: Partial<Record<RecKind, TileKey>> = {
  promote: 'menu', rework: 'menu', slow: 'menu', staffing: 'heatmap', quiet: 'heatmap', leak: 'leaks', day_close: 'leaks', credit: 'credit',
  stock_low: 'stock', stock_out: 'stock', stock_up: 'stock', wastage: 'stock', lapsed: 'customers',
  cost: 'costs', food_cost: 'costs', thin_margin: 'costs', cost_rise: 'costs', stock_move: 'branches', branch_drop: 'branches',
};
/**
 * One live figure per area for its tile ("4 stars · 2 dogs", "Busiest: Sat 19:00", "1 cashier to check", …) and whether
 * a card or a warning points there (`recommendations`: every card the rules give, allRecommendations — not only the 7
 * "Do this next" keeps). A tile the person may not open is hidden (costs, credit).
 */
export function tileHooks(input: {
  costs: boolean; seesCredit: boolean; currency?: string;
  menu: MenuResult | null; heatmap: HeatmapResult | null; leaks: LeaksResult | null; credit: CreditResult | null;
  stockUse: StockUseResult | null; customers: CustomersResult | null; costWatch: CostsResult | null; recommendations: Recommendation[];
  /** without costs (no menu worked out): how many items sold, from what sells when */
  itemsSold?: number | null;
  /** A575: the business type — a shop's "Cost of sales", a restaurant's "Food cost" */
  businessType?: string | null;
  /** A565: the Branches tile — null (one branch, or a viewer held to one): hidden */
  branches?: { count: number; moves: number; underperforming: { name: string; change: number | null }[] } | null;
}): Record<TileKey, TileHook> {
  const cur = input.currency || 'KES';
  const alert = new Set(input.recommendations.map((r) => TILE_OF[r.kind]).filter(Boolean) as TileKey[]);
  const hook = (k: TileKey, say: Phrase, hidden = false): TileHook => ({ text: inEnglish(say), alert: !hidden && alert.has(k), hidden, say });
  const m = input.menu;
  const sold = m ? m.totals.items : input.itemsSold ?? 0;
  const menuText = !sold ? aw('hookNoItems')
    : m && input.costs && !m.costsHidden && m.avgUnitMargin !== null ? aw('hookStars', { stars: aw('nStars', nOf(m.counts.star)), dogs: aw('nDogs', nOf(m.counts.dog)) })
    : aw('hookItemsSold', nOf(sold));
  const h = input.heatmap;
  const heatText = h?.busiest ? aw('hookBusiest', { day: cw(`dayShort_${h.busiest.dow}` as `dayShort_${0 | 1 | 2 | 3 | 4 | 5 | 6}`), time: hh(h.busiest.startHour) }) : aw('hookNoSales');
  const flagged = input.leaks ? input.leaks.cashiers.filter((c) => c.flags.length).length : 0;
  const leakText = flagged ? aw('hookCashiers', nOf(flagged)) : aw('hookNobodyFlagged');
  const c = input.credit;
  const creditText = !c ? aw('hookWhoOwes') : c.over60.amount > 0 ? aw('hookOver60', { money: moneyText(c.over60.amount, cur) })
    : c.totals.owed > 0 ? aw('hookOwed', { money: moneyText(c.totals.owed, cur) }) : aw('hookNobodyOwes');
  const s = input.stockUse;
  const soon = s ? s.items.filter((x) => x.daysLeft !== null && x.daysLeft < 7 && x.perDay > 0).length : 0;
  const stockText = !s ? aw('hookStock') : !s.onHandKnown ? (s.items.length ? aw('hookItemsUsed', nOf(s.items.length)) : aw('hookNoStock'))
    : soon ? aw('hookRunOut', nOf(soon)) : s.items.length ? aw('hookNothingOut') : aw('hookNoStock');
  const cu = input.customers;
  const custText = !cu ? aw('hookWhoBack') : cu.customersHidden ? aw('hookOrderTypes')
    : cu.lapsed.length ? aw('hookQuiet', nOf(cu.lapsed.length))
    : aw('hookCameBack', nOf(cu.now.returning));
  const cwatch = input.costWatch;
  const costText = !cwatch ? aw('hookEarns') : cwatch.noCost.total ? aw('hookNoCost', nOf(cwatch.noCost.total))
    : cwatch.foodCost.now !== null ? aw(analyticsWords(input.businessType).costOfSales === 'Food cost' ? 'hookFoodCost' : 'hookCostOfSales', { pct: pctText(cwatch.foodCost.now) })
    : aw('hookEarns');
  return {
    menu: hook('menu', menuText), heatmap: hook('heatmap', heatText), leaks: hook('leaks', leakText),
    credit: hook('credit', creditText, !input.seesCredit), stock: hook('stock', stockText),
    branches: hook('branches', branchText(input.branches ?? null), !input.branches),
    customers: hook('customers', custText), costs: hook('costs', costText, !input.costs),
  };
}

// ── A565: between branches ────────────────────────────────────────────────────
//
// The owner (2026-10-22): "also under analytics if there are several branches it can suggest items movement since branch
// A is not performing"; then: "it should be a recommendation so it should not show number something like product x sells
// well in shop b than A, or items in shop c are moving slow unlike in shop d which sells 10 items in a day and their stock
// levels are low you can move some items to the shop". So the maths below DECIDES which moves to suggest and ranks them;
// what is shown is a plain recommendation in words (a daily rate at most) — never a quantity, never a KES estimate.
// Only for a viewer who sees every branch (the owner, an A550 partner of every branch) with two or more active branches.

export const BRANCH_MIN_DAYS = 14;        // no move or branch flag on less than two weeks
export const MAX_BRANCHES = 10;           // the comparison (and the work behind it) covers 10 branches at most
export const MOVE_SHORT_DAYS = 3;         // short: under 3 days of its own sales on hand …
export const MOVE_FAST_DAYS = 7;          // … or under a week while it sells ≥ 2× the other branches' median a day
export const MOVE_FAST_MULTIPLE = 2;
export const MOVE_MIN_USED = 10;          // the short branch used at least 10 in the period
export const MOVE_SURPLUS_DAYS = 30;      // surplus: over 30 days of its own sales on hand …
export const MOVE_SURPLUS_MEDIAN = 3;     // … or over 3× the median cover of the branches that sell it
export const MOVE_SURPLUS_MIN = 10;       // … and at least 10 on hand
export const MOVE_TARGET_DAYS = 7;        // internal: a move would bring the short branch to about a week
export const MOVE_KEEP_DAYS = 14;         // internal: never leave the surplus branch under two weeks of its own sales
export const MOVE_MIN_QTY = 3;            // internal: a move worth suggesting is at least 3 units
export const MOVE_TOP = 3;                // movement cards at most in "Do this next"
export const MOVE_GROUP = 3;              // items named in one card (same two branches, same way)
export const BRANCH_DROP = 0.2;           // underperforming: sales down 20% or more on its own previous period …
export const BRANCH_GAP = 0.1;            // … and at least 10 points worse than the other branches together
export const BRANCH_MIN_PREV_ORDERS = 30; // a previous period with at least 30 bills to compare against
export const BRANCH_DROP_TOP = 2;
// multilingual phase 5: the words in server.screen.analytics (the screen finds them by their words)
export const BRANCH_BASIS = inEnglish(aw('branchBasis'));
export const MOVE_BASIS = inEnglish(aw('moveBasis'));

export interface BranchInfo { id: string; name: string }
/** A stock level at a branch from a plain read — an item a branch did not use in either period is not in its use rows. */
export interface BranchLevel { kind: 'product' | 'ingredient'; itemId: string; branchId: string; onHand: number }
/** Internal: one possible move, with the quantity and the covers that decide and rank it (never sent to the page). */
export interface StockMove {
  kind: 'product' | 'ingredient'; itemId: string; name: string;
  fromId: string; from: string; toId: string; to: string;
  qty: number; score: number;
  source: { perDay: number; cover: number | null };
  target: { perDay: number; cover: number; fast: boolean };
}
/** What the page sees of a move: the items and the two branches — no quantity. */
export interface MoveLine { fromId: string; from: string; toId: string; to: string; items: { kind: 'product' | 'ingredient'; itemId: string; name: string }[] }
/** A grouped suggestion (one card, one row of the Branches area): 1–3 items moving the same way between two branches. */
export interface MoveSuggestion { id: string; move: MoveLine; title: string; why: string; score: number; say: { title: Phrase; why: Phrase } }

interface ItemAtBranch { branchId: string; branch: string; onHand: number | null; used: number }
interface ItemAcross { kind: 'product' | 'ingredient'; itemId: string; name: string; at: Map<string, ItemAtBranch> }

/** A quantity to a sensible step (1 under 20, 5 under 100, else 10) — up for what is needed, down for what can go. */
export function stepRound(x: number, up: boolean): number {
  const v = Math.max(0, x);
  const step = v < 20 ? 1 : v < 100 ? 5 : 10;
  return up ? Math.ceil(v / step - 1e-9) * step : Math.floor(v / step + 1e-9) * step;
}

function itemsAcross(branches: BranchInfo[], stock: Record<string, StockUseResult | null>, levels: BranchLevel[] = []): ItemAcross[] {
  const map = new Map<string, ItemAcross>();
  for (const b of branches) {
    for (const x of stock[b.id]?.items ?? []) {
      if (!x.id) continue;
      const k = `${x.kind}.${x.id}`;
      const it = map.get(k) ?? { kind: x.kind, itemId: x.id, name: x.name, at: new Map() };
      it.at.set(b.id, { branchId: b.id, branch: b.name, onHand: x.onHand, used: x.used });
      map.set(k, it);
    }
  }
  for (const l of levels) {
    const it = map.get(`${l.kind}.${l.itemId}`);
    const b = branches.find((x) => x.id === l.branchId);
    if (!it || !b || !Number.isFinite(l.onHand) || l.onHand < 0) continue;
    const cur = it.at.get(b.id);
    if (cur && cur.onHand !== null) continue;   // the use rows' level wins
    it.at.set(b.id, { branchId: b.id, branch: b.name, onHand: l.onHand, used: cur?.used ?? 0 });
  }
  return [...map.values()];
}

interface Cover { branchId: string; branch: string; onHand: number; perDay: number; cover: number | null; used: number }
function coversOf(it: ItemAcross, days: number): Cover[] {
  return [...it.at.values()].filter((a) => a.onHand !== null && a.onHand >= 0).map((a) => {
    const perDay = a.used / days;
    return { branchId: a.branchId, branch: a.branch, onHand: a.onHand as number, perDay, used: a.used, cover: perDay > 0 ? (a.onHand as number) / perDay : null };
  });
}
function shortsOf(cs: Cover[]): (Cover & { fast: boolean })[] {
  const out: (Cover & { fast: boolean })[] = [];
  for (const c of cs) {
    if (c.perDay <= 0 || c.used < MOVE_MIN_USED || c.cover === null) continue;
    const others = median(cs.filter((o) => o.branchId !== c.branchId && o.perDay > 0).map((o) => o.perDay));
    const fast = others !== null && c.perDay >= MOVE_FAST_MULTIPLE * others - 1e-9;
    if (c.cover < MOVE_SHORT_DAYS || (c.cover < MOVE_FAST_DAYS && fast)) out.push({ ...c, fast });
  }
  return out;
}

/** The items short at some branch (the only ones whose levels elsewhere are worth reading). */
export function moveCandidates(input: { days: number; branches: BranchInfo[]; stock: Record<string, StockUseResult | null> }): { kind: 'product' | 'ingredient'; itemId: string }[] {
  if (input.days < BRANCH_MIN_DAYS || input.branches.length < 2) return [];
  return itemsAcross(input.branches, input.stock).filter((it) => shortsOf(coversOf(it, input.days)).length > 0)
    .map((it) => ({ kind: it.kind, itemId: it.itemId }));
}

/**
 * The moves, worked out per item across the branches. Short branch: under 3 days of cover, or under a week while it sells
 * at least 2× the other branches' median a day (used ≥ 10). Surplus branch: ≥ 10 on hand and over 30 days of cover (or
 * over 3× the median cover of the branches that sell it; a branch that sold none counts as surplus). Internally the
 * quantity = the need to bring the short branch to 7 days (rounded up to a step) or what the surplus branch can spare
 * keeping 14 days of its own sales (rounded down), whichever is less; under 3: no move. Each short branch takes from the
 * branch that can spare most. score = the units that would otherwise run short × the average price (products), else the
 * units — used ONLY to choose and rank.
 */
export function stockMoves(input: {
  days: number; branches: BranchInfo[]; stock: Record<string, StockUseResult | null>; levels?: BranchLevel[]; prices?: Record<string, number>;
}): StockMove[] {
  const { days, branches } = input;
  if (days < BRANCH_MIN_DAYS || branches.length < 2) return [];
  const out: StockMove[] = [];
  for (const it of itemsAcross(branches, input.stock, input.levels)) {
    const cs = coversOf(it, days);
    const shorts = shortsOf(cs).sort((a, b) => (a.cover as number) - (b.cover as number) || b.perDay - a.perDay);
    if (!shorts.length) continue;
    const medCover = median(cs.filter((c) => c.cover !== null).map((c) => c.cover as number));
    const spare = new Map<string, number>();
    for (const c of cs) {
      if (c.onHand < MOVE_SURPLUS_MIN || shorts.some((s) => s.branchId === c.branchId)) continue;
      const plenty = c.cover === null || c.cover > MOVE_SURPLUS_DAYS || (medCover !== null && medCover > 0 && c.cover > MOVE_SURPLUS_MEDIAN * medCover);
      if (!plenty) continue;
      const can = c.onHand - MOVE_KEEP_DAYS * c.perDay;
      if (can > 0) spare.set(c.branchId, can);
    }
    for (const s of shorts) {
      const from = [...spare.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!from) break;
      const need = MOVE_TARGET_DAYS * s.perDay - s.onHand;
      const qty = Math.min(stepRound(need, true), stepRound(from[1], false));
      if (qty < MOVE_MIN_QTY) continue;
      spare.set(from[0], from[1] - qty);
      const src = cs.find((c) => c.branchId === from[0]) as Cover;
      const price = it.kind === 'product' ? input.prices?.[it.itemId] ?? null : null;
      const units = Math.min(qty, Math.max(0, need));
      out.push({
        kind: it.kind, itemId: it.itemId, name: it.name, fromId: src.branchId, from: src.branch, toId: s.branchId, to: s.branch,
        qty, score: r2(price !== null && price > 0 ? units * price : units),
        source: { perDay: r4(src.perDay), cover: src.cover === null ? null : r1(src.cover) },
        target: { perDay: r4(s.perDay), cover: r1(s.cover as number), fast: s.fast },
      });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.target.cover - b.target.cover || a.name.localeCompare(b.name));
}

/** "about 18 a day" — a daily rate only when it is at least one a day (the owner's own example uses one). */
const dayRate = (perDay: number): PhraseValue => (perDay >= 1 ? aw('moveRate', { n: String(Math.round(perDay)) }) : '');

/**
 * The moves grouped into plain suggestions: the same two branches the same way → one suggestion naming up to 3 items (the
 * best scored first; the rest wait for a later period). Words only — no quantity, no stock count, no KES; a daily rate at
 * most. `branchInView`: only suggestions touching that branch (null: every one).
 */
export function moveSuggestions(moves: StockMove[] | null | undefined, branchInView: string | null = null): MoveSuggestion[] {
  const groups = new Map<string, StockMove[]>();
  for (const m of moves ?? []) {
    if (branchInView && m.fromId !== branchInView && m.toId !== branchInView) continue;
    const k = `${m.fromId}>${m.toId}`;
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }
  const out: MoveSuggestion[] = [];
  for (const [k, ms] of groups) {
    const g = [...ms].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, MOVE_GROUP);
    const { from, to, fromId, toId } = g[0];
    const m = g[0];
    const one = g.length === 1;
    const urgent = g.some((x) => x.target.cover < 1);
    const idle = g.every((x) => x.source.perDay <= 0);
    const why = one
      ? aw('moveWhyOne', { name: m.name, to, rate: dayRate(m.target.perDay), state: aw(m.target.cover < 1 ? 'moveSoon' : 'moveLow'),
        source: m.source.perDay > 0 ? aw('moveSlowAt', { from }) : aw('moveIdleAt', { from }) })
      : aw('moveWhy', { names: g.map((x) => x.name), state: aw(idle ? 'moveIdle' : 'moveSlow', { from }), to, urgent: aw(urgent ? 'moveSomeSoon' : 'moveTheyLow') });
    const title = one ? aw('moveTitleOne', { name: m.name, from, to }) : aw('moveTitle', { from, to });
    out.push({
      id: `stock_move.${k}`,
      move: { fromId, from, toId, to, items: g.map((x) => ({ kind: x.kind, itemId: x.itemId, name: x.name })) },
      title: inEnglish(title), why: inEnglish(why), say: { title, why }, score: r2(g.reduce((s, x) => s + x.score, 0)),
    });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** The movement cards: at most 3, ranked with the stock-out risks. No estimate — a suggestion; the owner decides how much. */
export function recStockMoves(i: RecInput): Recommendation[] {
  if (!i.moves?.length || i.days < BRANCH_MIN_DAYS) return [];
  return moveSuggestions(i.moves, i.branchInView ?? null).slice(0, MOVE_TOP).map((s): Recommendation => ({
    id: s.id, kind: 'stock_move', ...said(s.say.title, s.say.why, aw('moveBasis')),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: i.days >= 28 ? 'high' : 'medium', evidence: 'branches', move: s.move, score: s.score,
  }));
}

export interface BranchRow {
  id: string; name: string; sales: number; prevSales: number; change: number | null; orders: number; prevOrders: number;
  tradingDays: number; perDay: number | null; avgBill: number | null; margin: number | null; share: number | null;
  flagged: boolean; reason: string | null;
  /** Multilingual phase 5: the reason as a phrase */
  reasonSay?: Phrase | null;
  /** items whose stock moves slowly here and would sell faster at another branch (a count of items, not of stock) */
  slowOut: number;
}
export interface BranchCompare { days: number; rows: BranchRow[]; total: number; underperforming: BranchRow[]; basis: string; marginHidden: boolean }

/**
 * The branches side by side: sales, the change against each branch's own previous period, sales per trading day, the
 * average bill and (costs only) the gross margin. Underperforming (BRANCH_BASIS): ≥ 2 weeks, ≥ 30 bills before, sales
 * down ≥ 20% AND ≥ 10 points worse than the other branches together. `daily`: each branch's analytics_daily_sales rows
 * (both periods); `margins`: each branch's gross margin (null without costs). At most 10 rows, by sales.
 */
export function compareBranches(input: {
  from: string; to: string; branches: BranchInfo[]; daily: Record<string, DailyRow[] | null>;
  margins: Record<string, number | null> | null; moves?: StockMove[] | null;
}): BranchCompare {
  const { from, to } = input;
  const days = rangeDays(from, to) ?? 1;
  const sums = input.branches.map((b) => {
    let sales = 0, orders = 0, prevSales = 0, prevOrders = 0;
    const traded = new Set<string>();
    for (const r of input.daily[b.id] ?? []) {
      if (r.method !== null && r.method !== undefined) continue;
      const d = String(r.day ?? '').slice(0, 10);
      if (!d) continue;
      if (d >= from && d <= to) { sales += n0(r.revenue); orders += n0(r.orders); if (n0(r.revenue) > 0) traded.add(d); }
      else if (d < from) { prevSales += n0(r.revenue); prevOrders += n0(r.orders); }
    }
    return { b, sales, orders, prevSales, prevOrders, tradingDays: traded.size };
  });
  const total = sums.reduce((s, x) => s + x.sales, 0);
  const rows: BranchRow[] = sums.map((x) => {
    const others = sums.filter((o) => o.b.id !== x.b.id);
    const rest = pctChange(others.reduce((s, o) => s + o.sales, 0), others.reduce((s, o) => s + o.prevSales, 0));
    const change = pctChange(x.sales, x.prevSales);
    const flagged = days >= BRANCH_MIN_DAYS && x.prevOrders >= BRANCH_MIN_PREV_ORDERS && change !== null
      && change <= -BRANCH_DROP + 1e-9 && (rest === null || change <= rest - BRANCH_GAP + 1e-9);
    const why = change === null ? null : { pct: pctText(-change), days: daysP(days) };
    const reasonSay = !flagged || !why ? null : rest === null ? aw('reason', why) : rest >= 0.005 ? aw('reasonMore', { ...why, rest: pctText(rest) })
      : rest <= -0.005 ? aw('reasonLess', { ...why, rest: pctText(-rest) }) : aw('reasonSteady', why);
    return {
      id: x.b.id, name: x.b.name, sales: r2(x.sales), prevSales: r2(x.prevSales), change, orders: x.orders, prevOrders: x.prevOrders,
      tradingDays: x.tradingDays, perDay: x.tradingDays > 0 ? r2(x.sales / x.tradingDays) : null,
      avgBill: x.orders > 0 ? r2(x.sales / x.orders) : null, margin: input.margins ? input.margins[x.b.id] ?? null : null,
      share: total > 0 ? r4(x.sales / total) : null,
      flagged, reason: reasonSay ? inEnglish(reasonSay) : null, reasonSay,
      slowOut: new Set((input.moves ?? []).filter((m) => m.fromId === x.b.id).map((m) => `${m.kind}.${m.itemId}`)).size,
    };
  }).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  return {
    days, rows: rows.slice(0, TABLE_TOP), total: rows.length, basis: BRANCH_BASIS, marginHidden: !input.margins,
    underperforming: rows.filter((r) => r.flagged).sort((a, b) => (a.change ?? 0) - (b.change ?? 0) || a.name.localeCompare(b.name)),
  };
}

/**
 * "Sales at Westlands fell 28% against the previous 30 days": a branch flagged by compareBranches (the branch in view, or
 * every branch). When some of its stock is moving slowly and sells faster elsewhere, the card says so in words. No KES,
 * never a price; the page links it to What sells when there.
 */
export function recBranchDrop(i: RecInput): Recommendation[] {
  const bc = i.branchCompare;
  if (!bc || i.days < BRANCH_MIN_DAYS) return [];
  return bc.underperforming.filter((r) => !i.branchInView || r.id === i.branchInView).slice(0, BRANCH_DROP_TOP).map((r): Recommendation => {
    const toward = [...new Set((i.moves ?? []).filter((m) => m.fromId === r.id).map((m) => m.to))];
    const reason: PhraseValue = r.reasonSay ?? r.reason ?? '';
    return {
      id: `branch_drop.${r.id}`, kind: 'branch_drop', branchId: r.id,
      ...said(aw('dropTitle', { name: r.name, pct: pctText(-(r.change as number)), days: daysP(bc.days) }),
        toward.length ? aw('dropWhyToward', { reason, toward: toward.slice(0, 2), name: r.name }) : aw('dropWhy', { reason, name: r.name }),
        aw('dropAssumption')),
      impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
      confidence: bc.days >= 28 ? 'high' : 'medium', evidence: 'branches',
    };
  });
}

/** The Branches tile's hook: the moves to consider first, else the branch that fell, else how many are compared. */
function branchText(b: { count: number; moves: number; underperforming: { name: string; change: number | null }[] } | null): Phrase {
  if (!b) return aw('hookBranches');
  if (b.moves) return aw('hookMoves', nOf(b.moves));
  const u = b.underperforming[0];
  if (u && u.change !== null) return aw('hookBranchDown', { name: u.name, pct: pctText(-u.change) });
  return aw('hookBranchesCompared', { count: b.count });
}

// ── A575: what sells together ─────────────────────────────────────────────────
//
// The owner's backlog: which products end up in the same order, in plain words, and what to do about it — stock them
// together, put them side by side, offer one with the other, make a combo. Never a price (the owner: "prices should be
// competitive"), never a KES gain: only what was seen.

/** migration 164's analytics_together: one 'total' row, then the pairs found together most */
export interface TogetherRow {
  kind: 'total' | 'pair'; orders: number | string | null; multi_orders: number | string | null;
  a_id: string | null; a_name: string | null; a_fuel: boolean | null; a_orders: number | string | null;
  b_id: string | null; b_name: string | null; b_fuel: boolean | null; b_orders: number | string | null;
  together: number | string | null;
}
export const TOGETHER_LIMIT = 100;        // pairs asked of the SQL (the most found together)
export const TOGETHER_MIN_BASKETS = 30;   // no section on fewer orders holding two or more items
export const TOGETHER_MIN_PAIR = 5;       // a pair listed: together in at least 5 orders…
export const TOGETHER_MIN_LIFT = 1.2;     // …and at least 1.2× as often as chance would put them together
export const TOGETHER_CARD_MIN = 10;      // a card: together in at least 10 orders…
export const TOGETHER_CARD_SHARE = 0.15;  // …in at least 15% of the orders with the first item…
export const TOGETHER_CARD_LIFT = 1.5;    // …and 1.5× as often as chance
export const TOGETHER_CARDS = 2;          // at most 2 cards, no product in both
export interface TogetherPair {
  /** a: what customers come for (the item with fewer orders — the stronger "who buys a adds b"); b: what they add */
  aId: string; aName: string; aFuel: boolean; aOrders: number;
  bId: string; bName: string; bFuel: boolean; bOrders: number;
  /** orders holding both */
  together: number;
  /** together ÷ the orders with a */
  share: number;
  /** how many times as often as chance (together × orders ÷ (a's orders × b's orders)); ranks, never shown as a number */
  lift: number;
  /** "People who buy Chicken Wrap often add Soda 500ml (38 of 120 orders with Chicken Wrap)" */
  sentence: string;
  /** what to do, in the business's own way of selling */
  advice: TogetherAdvice;
  /** Multilingual phase 5: the sentence and the advice as phrases */
  say: { sentence: Phrase } & TogetherAdvicePhrases;
}
export interface TogetherResult {
  orders: number; multiOrders: number;
  /** enough orders with two or more items to say anything */
  enough: boolean;
  /** why nothing is listed (too few orders, or nothing goes together more than by chance) */
  note: string | null;
  /** the top 10 */
  pairs: TogetherPair[];
  /** every pair that passed, before the cap */
  total: number;
  /** the cards' pairs (at most 2, no product in both) */
  strong: TogetherPair[];
}
/** How often b comes with a, in words: half the time or more "usually", a quarter "often", else "sometimes". */
export function togetherWord(share: number): string {
  return share >= 0.5 ? 'usually' : share >= 0.25 ? 'often' : 'sometimes';
}
export function togetherPhrase(p: { aName: string; bName: string; together: number; aOrders: number; share: number }): Phrase {
  const how = p.share >= 0.5 ? 'togUsually' : p.share >= 0.25 ? 'togOften' : 'togSometimes';
  return aw(how, { a: p.aName, b: p.bName, together: qtyText(p.together), orders: qtyText(p.aOrders) });
}
export function togetherSentence(p: { aName: string; bName: string; together: number; aOrders: number; share: number }): string {
  return inEnglish(togetherPhrase(p));
}

/**
 * The pairs of migration 164 in plain words. Each pair is turned so that `a` is the item with fewer orders (who buys a
 * adds b — the stronger direction), listed when found together in at least 5 orders and 1.2× as often as chance, ranked
 * by orders together × how much more often than chance (capped at 5×, so two rare items never outrank a real habit),
 * the top 10. Fewer than 30 orders with two or more items: nothing, and a note.
 */
export function summariseTogether(rows: TogetherRow[], businessType?: string | null): TogetherResult {
  const n = (x: unknown) => (x === null || x === undefined ? 0 : Number(x) || 0);
  const tot = rows.find((r) => r.kind === 'total');
  const orders = n(tot?.orders); const multiOrders = n(tot?.multi_orders);
  if (multiOrders < TOGETHER_MIN_BASKETS) {
    return {
      orders, multiOrders, enough: false, pairs: [], total: 0, strong: [],
      note: inEnglish(aw('togTooFew', { have: qtyText(multiOrders), need: String(TOGETHER_MIN_BASKETS) })),
    };
  }
  const all: (TogetherPair & { score: number })[] = [];
  for (const r of rows) {
    if (r.kind !== 'pair' || !r.a_id || !r.b_id) continue;
    const together = n(r.together); const ao = n(r.a_orders); const bo = n(r.b_orders);
    if (together < TOGETHER_MIN_PAIR || ao <= 0 || bo <= 0 || orders <= 0) continue;
    const lift = (together * orders) / (ao * bo);
    if (lift < TOGETHER_MIN_LIFT) continue;
    const aName = r.a_name || 'Unnamed item'; const bName = r.b_name || 'Unnamed item';
    // the anchor: the item with fewer orders (ties: by name)
    const flip = bo < ao || (bo === ao && bName.localeCompare(aName) < 0);
    const A = flip ? { id: r.b_id, name: bName, fuel: !!r.b_fuel, orders: bo } : { id: r.a_id, name: aName, fuel: !!r.a_fuel, orders: ao };
    const B = flip ? { id: r.a_id, name: aName, fuel: !!r.a_fuel, orders: ao } : { id: r.b_id, name: bName, fuel: !!r.b_fuel, orders: bo };
    const share = together / A.orders;
    const p = { aId: A.id, aName: A.name, aFuel: A.fuel, aOrders: A.orders, bId: B.id, bName: B.name, bFuel: B.fuel, bOrders: B.orders, together, share, lift };
    const sentence = togetherPhrase(p);
    const a = { name: A.name, fuel: A.fuel }, b = { name: B.name, fuel: B.fuel };
    all.push({
      ...p, sentence: inEnglish(sentence), advice: togetherAdvice(businessType, a, b),
      say: { sentence, ...togetherAdvicePhrases(businessType, a, b) },
      score: together * Math.min(lift, 5),
    });
  }
  all.sort((x, y) => y.score - x.score || y.together - x.together || x.aName.localeCompare(y.aName) || x.bName.localeCompare(y.bName));
  const strip = ({ score: _s, ...x }: TogetherPair & { score: number }): TogetherPair => x;
  const strong: TogetherPair[] = [];
  const used = new Set<string>();
  for (const p of all) {
    if (strong.length >= TOGETHER_CARDS) break;
    if (p.together < TOGETHER_CARD_MIN || p.share < TOGETHER_CARD_SHARE || p.lift < TOGETHER_CARD_LIFT) continue;
    if (used.has(p.aId) || used.has(p.bId)) continue;
    used.add(p.aId); used.add(p.bId); strong.push(strip(p));
  }
  return {
    orders, multiOrders, enough: true,
    note: all.length ? null : inEnglish(aw('togNothing')),
    pairs: all.slice(0, TABLE_TOP).map(strip), total: all.length, strong,
  };
}

/** One or two cards from the strongest pairs (no product in two cards). No KES: what customers already do. */
export function recTogether(i: RecInput): Recommendation[] {
  const t = i.together;
  if (!t || !t.enough) return [];
  return t.strong.slice(0, TOGETHER_CARDS).map((p): Recommendation => ({
    id: `together.${p.aId}.${p.bId}`, kind: 'together',
    ...said(p.say.title, rw('together.why', { sentence: p.say.sentence, action: p.say.action }), rw('together.assumption', nOf(p.together))),
    impact: null, impactPer: null, impactKind: null, stock: null, warning: false,
    confidence: p.together >= 30 && i.days >= 14 ? 'high' : 'medium',
    evidence: 'together',
  }));
}
