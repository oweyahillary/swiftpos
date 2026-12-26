// ── branch-wide: every query in this file is the MANAGER'S CONSOLIDATED VIEW.
// On a till it sees only that till's rows because that is all it holds; on a
// node it sees the branch, which is the entire purpose of the node. Scoping
// these to one terminal would defeat the feature. Contrast dailySalesReport,
// which takes an explicit scope because it is PRINTED and handed to an owner.
/**
 * managerReports.ts — local SQLite report queries for the desktop manager screens.
 *
 * ── ON DECISION D9 ──────────────────────────────────────────────────────────
 * The architecture doc says "reporting is tiered, not gated": desktop = today
 * only, summary, view-only; web = any range, full slicing, export. This file has
 * been changed to support arbitrary date ranges and CSV export on the desktop,
 * at the owner's explicit request, because in practice the till is where managers
 * actually stand at closing time.
 *
 * The reason D9 existed is real and has NOT gone away, so it is handled rather
 * than ignored:
 *
 *   A TILL HOLDS ITS OWN SALES FIRST, AND THE BRANCH'S ONLY AS COPIES.
 *
 *   Each terminal has a standalone SQLite database. A till sends its rows to the
 *   branch server (/node/sync) and, since Phase 2a, pulls every other till's rows
 *   back from it (/node/since) — so:
 *     • on a till with no branch server, any report covers THAT TILL alone;
 *     • on a till behind one, it covers this till plus the copies it has pulled,
 *       which lag the other tills by up to a minute and stop while the server is
 *       unreachable;
 *     • on the node, it covers the whole branch.
 *
 *   A manager reading a date-range total off till 2 and treating it as the shop's
 *   takings would be wrong by whatever has not been copied yet — silently, with no
 *   indication anything was missing. That is worse than having no report.
 *
 *   So every range query is paired with getReportScope(), and the UI and the CSV
 *   both state which machine the figures came from and what they cover. The report
 *   is allowed to be partial; it is not allowed to be silently partial.
 *
 * Local history is never pruned, so a range can reach back to the first order this
 * terminal ever recorded — reported as `earliestOrder` so a range starting before
 * that is not mistaken for a quiet month.
 */

import { detailFromLocal, type OrderDetail } from '@zaptill/core/orderDetail';   // A444
import { isNodeRole } from './deviceConfig';
import { getLocalDb } from './localDb';
import { getDeviceConfig, getBusinessDayCutoff } from './deviceConfig';   // 0.6.34 + the day's end
import { refundedSql, vatKeptSql, ctlKeptSql, money2 } from './orderMoney';
import { businessDateLocal, businessDayEndLocal } from '@zaptill/core/businessDay';   // 0.6.34
import { phrasesOf, type Phrase } from '@zaptill/core/words/server/screen/phrase';
import { inEnglish as phraseEnglish } from '@zaptill/core/words/server/screen/say';
import { SCREEN_DESKTOP_WORDS } from '@zaptill/core/words/server/screen/desktop';

const dw = phrasesOf(SCREEN_DESKTOP_WORDS);

export type RangePreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'month' | 'custom';

export interface ReportRange {
  /** Inclusive ISO start. */
  from: string;
  /** Inclusive ISO end. */
  to: string;
  label: string;
}

/**
 * A BUSINESS day for a YYYY-MM-DD date, in the terminal's own time. 0.6.34: from the owner's cut-off to the next day's
 * (shared/businessDay.ts) — at 01:30 with a 04:00 cut-off "Today" is still the night's trading, as on the day gate.
 * With the default (00:00) this is midnight-to-midnight, as before.
 */
function dayBounds(ymd: string): { start: Date; end: Date } {
  const [y, m, d] = ymd.split('-').map(Number);
  const cut = getBusinessDayCutoff();
  const start = new Date(new Date(y, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0).getTime() + cut * 60_000);
  return { start, end: new Date(businessDayEndLocal(ymd, cut).getTime() - 1) };
}

/** The business date of a moment (0.6.34: before the cut-off it is still the previous day). */
const ymd = (d: Date) => businessDateLocal(d, getBusinessDayCutoff());

/**
 * Turn a preset or an explicit pair of dates into a range.
 *
 * Local time throughout, deliberately — the same reasoning as business_date. A
 * trading day belongs to the shop's clock, and using UTC would cut the day at
 * 03:00 Nairobi and split an evening's takings across two dates.
 */
export function resolveRange(preset: RangePreset = 'today', from?: string, to?: string): ReportRange {
  const now = new Date();
  const today = ymd(now);

  const mk = (a: string, b: string, label: string): ReportRange => ({
    from: dayBounds(a).start.toISOString(),
    to: dayBounds(b).end.toISOString(),
    label,
  });

  switch (preset) {
    case 'yesterday': {
      const y = new Date(now); y.setDate(y.getDate() - 1);
      return mk(ymd(y), ymd(y), `Yesterday (${ymd(y)})`);
    }
    case 'last7': {
      const s = new Date(now); s.setDate(s.getDate() - 6);
      return mk(ymd(s), today, `Last 7 days (${ymd(s)} to ${today})`);
    }
    case 'last30': {
      const s = new Date(now); s.setDate(s.getDate() - 29);
      return mk(ymd(s), today, `Last 30 days (${ymd(s)} to ${today})`);
    }
    case 'month': {
      // 0.6.34: from the 1st of the BUSINESS month (at 01:30 on the 1st with a 04:00 cut-off it is still last month).
      const first = `${today.slice(0, 8)}01`;
      return mk(first, today, `This month (${first} to ${today})`);
    }
    case 'custom': {
      // Swap rather than reject a reversed pair: a manager who picks the dates in
      // the wrong order means the range between them, and an empty report would
      // read as "no sales" rather than "you inverted the dates".
      const a = from || today;
      const b = to || today;
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      return mk(lo, hi, lo === hi ? lo : `${lo} to ${hi}`);
    }
    default:
      return mk(today, today, `Today (${today})`);
  }
}

export interface ReportScope {
  terminalCode: string | null;
  deviceRole: 'till' | 'node';
  /** True when this machine holds every till's orders, not just its own. */
  coversBranch: boolean;
  /** Plain-English scope, printed on the report and the CSV. */
  scopeLabel: string;
  /** The same scope as a phrase (SCREEN_DESKTOP_WORDS), said on screen in the screen's language. */
  scopeSay: Phrase;
  /** ISO timestamp of the oldest order held locally, or null if there are none. */
  earliestOrder: string | null;
}

/**
 * What these figures actually cover. Must accompany every range report.
 *
 * Without this a manager cannot tell a quiet week from a report that only ever
 * had one till's data in it.
 */
export function getReportScope(): ReportScope {
  const db = getLocalDb();
  const cfg = getDeviceConfig();
  // 'office' reports branch-wide like a node — it ingests the same rows.
  const role = isNodeRole(cfg?.device_role) ? 'node' as const : 'till' as const;
  const code = cfg?.terminal_code ?? null;

  const earliest = (db.prepare(
    `SELECT MIN(created_at) AS m FROM orders WHERE status = 'completed'`,
  ).get() as { m: string | null } | undefined)?.m ?? null;

  const tills = (db.prepare(
    `SELECT COUNT(DISTINCT COALESCE(device_id,'')) AS n FROM orders WHERE status='completed'`,
  ).get() as { n: number } | undefined)?.n ?? 0;

  const coversBranch = role === 'node';
  // F8 (2026-10-14): a till behind a branch server holds the other tills' sales too (distribution). It was labelled
  // "This till only" while its totals included them — now it says what it holds, and that copies can lag.
  const others = Math.max(0, tills - 1);
  const scopeSay = coversBranch
    ? dw('scopeAllSeen', { n: tills })
    : others > 0
      ? (code ? dw('scopeWithOthersCode', { code, count: others }) : dw('scopeWithOthers', { count: others }))
      : (code ? dw('scopeOnlyCode', { code }) : dw('scopeOnly'));
  return {
    terminalCode: code,
    deviceRole: role,
    coversBranch,
    scopeLabel: phraseEnglish(scopeSay),
    scopeSay,
    earliestOrder: earliest,
  };
}

/** Kept so callers that want today can stay unchanged. */
function todayRange() {
  const r = resolveRange('today');
  return { from: r.from, to: r.to };
}

// ── Sales KPIs (today, this branch) ──────────────────────────────────────────
export function getSalesSummary(range?: ReportRange) {
  const db = getLocalDb();
  const { from, to } = range ?? todayRange();

  // A349: refund-true, with the levy. Revenue is what was KEPT (gross − refunds) — the same figure the Daily Sales
  // Report and the dashboard call gross sales; VAT and CTL are the stored amounts reduced by the refunded share
  // (orderMoney.ts, the cloud's orderTax rule). Before: refunds ignored, no CTL at all.
  const row = db.prepare(`
    SELECT
      COUNT(*)                                   AS order_count,
      COALESCE(SUM(total), 0)                    AS gross_before_refunds,
      COALESCE(SUM(${refundedSql()}), 0)         AS total_refunded,
      COALESCE(SUM(${vatKeptSql()}), 0)          AS total_vat,
      COALESCE(SUM(${ctlKeptSql()}), 0)          AS total_ctl,
      COALESCE(SUM(discount_amount),0)           AS total_discount,
      COALESCE(SUM(COALESCE(tip_amount, 0)), 0)  AS total_tips
    FROM orders
    WHERE status = 'completed'
      AND created_at >= ? AND created_at <= ?
  `).get(from, to) as any;
  const netRevenue = Number(row.gross_before_refunds) - Number(row.total_refunded);

  // Payment method split — isolated: a schema-drift throw here (e.g. an old local
  // payments table on a migrated db) must NOT take the revenue row down with it.
  // A293: same fail-soft pattern as getTableOccupancy (A290), one level deeper.
  let methods: { method: string; amount: number }[] = [];
  try {
    methods = db.prepare(`
    SELECT p.method, COALESCE(SUM(p.amount), 0) AS amount
    FROM payments p
    JOIN orders o ON o.id = p.order_id
    WHERE o.status = 'completed'
      AND o.created_at >= ? AND o.created_at <= ?
    GROUP BY p.method
  `).all(from, to) as { method: string; amount: number }[];
  } catch (err) {
    console.warn('[managerReports] getSalesSummary payment split failed (schema?):', (err as Error).message);
  }

  // Hourly (last 12 hours) — isolated for the same reason.
  let hourly: { hour: string; order_count: number; revenue: number }[] = [];
  try {
    hourly = db.prepare(`
    SELECT
      strftime('%H', created_at, 'localtime') AS hour,
      COUNT(*)                   AS order_count,
      COALESCE(SUM(total - ${refundedSql()}), 0) AS revenue
    FROM orders
    WHERE status = 'completed'
      AND created_at >= ? AND created_at <= ?
    GROUP BY strftime('%H', created_at, 'localtime')
    ORDER BY hour
  `).all(from, to) as { hour: string; order_count: number; revenue: number }[];
  } catch (err) {
    console.warn('[managerReports] getSalesSummary hourly failed:', (err as Error).message);
  }

  return {
    summary: {
      // A349: net of refunds (was the gross before refunds).
      totalRevenue:   money2(netRevenue),
      totalOrders:    Number(row.order_count),
      avgOrderValue:  Number(row.order_count) > 0 ? money2(netRevenue / Number(row.order_count)) : 0,
      totalVat:       money2(Number(row.total_vat)),
      // A349: the catering levy, and whether this business levies it (so the screen shows the line only then).
      totalCtl:       money2(Number(row.total_ctl)),
      ctlLevied:      Number(getDeviceConfig()?.ctl_rate ?? 0) > 0 || Number(row.total_ctl) > 0,
      totalRefunded:  money2(Number(row.total_refunded)),
      grossBeforeRefunds: money2(Number(row.gross_before_refunds)),
      totalDiscount:  money2(Number(row.total_discount)),
      // Tips ride in the payment legs but are not revenue — shown so the payment total reconciles.
      totalTips:      money2(Number(row.total_tips)),
    },
    paymentMethods: Object.fromEntries(methods.map(m => [m.method, Number(m.amount)])),
    hourly: hourly.map(h => ({ hour: parseInt(h.hour), revenue: Number(h.revenue), orders: Number(h.order_count) })),
  };
}

// ── Top products today ────────────────────────────────────────────────────────
export function getTopProducts(limit = 8, range?: ReportRange) {
  const db = getLocalDb();
  const { from, to } = range ?? todayRange();

  // A293: fail-soft — a schema-drift throw here must not blank the sellers card
  // (and, under the old shared-catch, used to blank the whole Overview).
  try {
    return db.prepare(`
    SELECT
      oi.product_name AS name,
      SUM(oi.quantity) AS qty,
      SUM(oi.subtotal) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'completed'
      AND o.created_at >= ? AND o.created_at <= ?
    GROUP BY oi.product_name
    ORDER BY revenue DESC
    LIMIT ?
  `).all(from, to, limit) as { name: string; qty: number; revenue: number }[];
  } catch (err) {
    console.warn('[managerReports] getTopProducts failed (schema?):', (err as Error).message);
    return [] as { name: string; qty: number; revenue: number }[];
  }
}

// ── Order history (last N orders) ────────────────────────────────────────────
export function getRecentOrders(limit = 30, range?: ReportRange, cashierId?: string | null) {
  const db = getLocalDb();

  // The N+1 below is deliberate and bounded for the on-screen list, but an export
  // can span a month. Payments are therefore fetched in ONE pass and grouped in
  // memory: at ~2,000 orders the per-order query was the difference between an
  // instant CSV and a visibly frozen window.
  // 0.6.27: `cashierId` narrows to one cashier's sales (History for a cashier when 'cashier_own_history' is on).
  const conds: string[] = [];
  const params: (string | number)[] = [];
  if (range) { conds.push('created_at >= ? AND created_at <= ?'); params.push(range.from, range.to); }
  if (cashierId) { conds.push('cashier_id = ?'); params.push(cashierId); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const orders = db.prepare(`
    SELECT id, order_number, order_type, status, total, vat_amount, ctl_amount,
           discount_amount, tip_amount, refunded_amount, created_at, cashier_id, shift_id, device_id,
           delivery_person, delivery_fee, delivery_free,   -- 0.6.27 (0.6.33 free): History's type reads "Delivery — Eugene"
           origin   -- 'web' = rung on the web POS on this till's drawer (cross-sync stage 1)
    FROM orders
    ${where}
    ORDER BY created_at DESC
    ${limit > 0 ? 'LIMIT ?' : ''}
  `).all(...(limit > 0 ? [...params, limit] : params)) as any[];

  if (!orders.length) return [];

  const ids = orders.map(o => o.id);
  const placeholders = ids.map(() => '?').join(',');
  const allPayments = db.prepare(`
    SELECT order_id, method, amount FROM payments WHERE order_id IN (${placeholders})
  `).all(...ids) as { order_id: string; method: string; amount: number }[];

  const byOrder = new Map<string, { method: string; amount: number }[]>();
  for (const p of allPayments) {
    const list = byOrder.get(p.order_id) ?? [];
    list.push({ method: p.method, amount: Number(p.amount) });
    byOrder.set(p.order_id, list);
  }

  // Cashier names resolved once. `users`, not `staff` — there is no local staff
  // table, only staff_session for whoever is signed in.
  const names = new Map<string, string>();
  for (const u of db.prepare(`SELECT id, name FROM users`).all() as { id: string; name: string }[]) {
    names.set(u.id, u.name);
  }

  return orders.map(o => ({
    ...o,
    cashier_name: o.cashier_id ? (names.get(o.cashier_id) ?? null) : null,
    payments: byOrder.get(o.id) ?? [],
  }));
}

// ── One order's detail (A444) ────────────────────────────────────────────────
/** An order this till holds, with its items, their sizes and extras, and payments; null when it is not on this till. */
export function localOrderDetail(orderId: string): OrderDetail | null {
  const db = getLocalDb();
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as any;
  if (!order) return null;
  const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid`).all(orderId) as any[];
  const ids = items.map((i) => i.id);
  const inIds = ids.map(() => '?').join(',');
  const variants = ids.length ? db.prepare(`SELECT * FROM order_item_variants WHERE order_item_id IN (${inIds})`).all(...ids) as any[] : [];
  const modifiers = ids.length ? db.prepare(`SELECT * FROM order_item_modifiers WHERE order_item_id IN (${inIds})`).all(...ids) as any[] : [];
  const payments = db.prepare(`SELECT method, amount, reference, status FROM payments WHERE order_id = ? ORDER BY created_at`).all(orderId) as any[];
  const name = (id: string | null) => id
    ? ((db.prepare(`SELECT name FROM users WHERE id = ?`).get(id) as { name?: string } | undefined)?.name ?? null) : null;
  return detailFromLocal({ ...order, cashier_name: name(order.cashier_id), voided_by_name: name(order.voided_by) },
    items, variants, modifiers, payments);
}

// ── Stock levels ──────────────────────────────────────────────────────────────
export function getStockLevels() {
  const db = getLocalDb();

  return db.prepare(`
    SELECT sl.product_id, sl.quantity, sl.low_stock_threshold,
           p.name AS product_name, p.category_id,
           c.name AS category_name
    FROM stock_levels sl
    JOIN products p ON p.id = sl.product_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'active'
    ORDER BY sl.quantity ASC
  `).all() as {
    product_id: string; quantity: number; low_stock_threshold: number;
    product_name: string; category_name: string | null;
  }[];
}

// ── Fuel sales today (petrol) — from local order_items ────────────────────────
export function getFuelSalesToday(range?: ReportRange) {
  const db = getLocalDb();
  const { from, to } = range ?? todayRange();

  // Grade breakdown
  const grades = db.prepare(`
    SELECT
      oi.product_name AS grade,
      SUM(oi.quantity) AS litres,
      SUM(oi.subtotal) AS revenue,
      COUNT(DISTINCT oi.order_id) AS transactions
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'completed'
      AND o.order_type = 'fuel_sale'
      AND o.created_at >= ? AND o.created_at <= ?
    GROUP BY oi.product_name
    ORDER BY revenue DESC
  `).all(from, to) as { grade: string; litres: number; revenue: number; transactions: number }[];

  // Summary
  const summary = db.prepare(`
    SELECT
      COUNT(*) AS transactions,
      COALESCE(SUM(o.total), 0) AS revenue
    FROM orders o
    WHERE o.status = 'completed'
      AND o.order_type = 'fuel_sale'
      AND o.created_at >= ? AND o.created_at <= ?
  `).get(from, to) as { transactions: number; revenue: number };

  const totalLitres = grades.reduce((s, g) => s + Number(g.litres), 0);

  return {
    summary: {
      totalRevenue: Number(summary.revenue),
      totalLitres,
      totalTransactions: Number(summary.transactions),
    },
    grades: grades.map(g => ({ ...g, litres: Number(g.litres), revenue: Number(g.revenue) })),
  };
}

// ── Pump status (petrol) — from local pumps table ────────────────────────────
export function getPumpStatus() {
  const db = getLocalDb();
  const { from, to } = todayRange();

  const pumps = db.prepare(`
    SELECT p.id, p.name, p.status, p.fuel_product_id,
           pr.name AS product_name, COALESCE(pr.branch_price, pr.base_price) AS price_per_litre
    FROM pumps p
    LEFT JOIN products pr ON pr.id = p.fuel_product_id
    ORDER BY p.sort_order
  `).all() as any[];

  // Sold today per fuel product
  const soldByProduct = db.prepare(`
    SELECT oi.product_id,
           SUM(oi.quantity) AS litres,
           SUM(oi.subtotal) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'completed'
      AND o.order_type = 'fuel_sale'
      AND o.created_at >= ? AND o.created_at <= ?
    GROUP BY oi.product_id
  `).all(from, to) as { product_id: string; litres: number; revenue: number }[];

  const soldMap = Object.fromEntries(soldByProduct.map(s => [s.product_id, s]));

  return pumps.map(pump => ({
    pump_id:       pump.id,
    pump_name:     pump.name,
    pump_status:   pump.status,
    product_name:  pump.product_name ?? null,
    price_per_litre: pump.price_per_litre ? Number(pump.price_per_litre) : null,
    sold_litres:   Number(soldMap[pump.fuel_product_id]?.litres ?? 0),
    revenue_today: Number(soldMap[pump.fuel_product_id]?.revenue ?? 0),
  }));
}

// ── Table occupancy (restaurant) — from held orders ─────────────────────────
export function getTableOccupancy() {
  const db = getLocalDb();

  // A290: an older/migrated local db may predate some of these columns
  // (CREATE TABLE IF NOT EXISTS never adds them). A throw here used to bubble up
  // and — via the Overview's shared catch — blank revenue + payments + sellers
  // too. Fail soft: no tables is a valid state, and the KPIs must still render.
  try {
    return db.prepare(`
      SELECT id, name, capacity, slot_type, pos_x, pos_y, zone, shape, sort_order
      FROM tables
      WHERE slot_type = 'dining'
      ORDER BY sort_order, name
    `).all() as any[];
  } catch (err) {
    console.warn('[managerReports] getTableOccupancy failed (schema?):', (err as Error).message);
    return [];
  }
}

// ── Branch price management (manager = branch authority) ─────────────────────
// Read/write the branch's own prices, LOCALLY. The manager owns these offline;
// they take effect on this device immediately and are queued (local_price_edits,
// synced=0) for the cloud up-sync (step 6). Effective price = branch_price ??
// base_price. See BRANCH_AUTHORITY_AND_SYNC_DESIGN.md §6.

export interface PriceRow {
  product_id:     string;
  product_name:   string;
  category_name:  string | null;
  base_price:     number;
  branch_price:   number | null;   // null → using base_price
  effective_price: number;
  pending:        boolean;          // edited locally, not yet synced up
}

export function getPriceList(): PriceRow[] {
  const db = getLocalDb();
  return db.prepare(`
    SELECT p.id            AS product_id,
           p.name          AS product_name,
           c.name          AS category_name,
           p.base_price    AS base_price,
           p.branch_price  AS branch_price,
           COALESCE(p.branch_price, p.base_price) AS effective_price,
           CASE WHEN lpe.product_id IS NOT NULL THEN 1 ELSE 0 END AS pending
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN local_price_edits lpe ON lpe.product_id = p.id AND lpe.synced = 0
    WHERE p.status = 'active' AND COALESCE(p.is_fuel, 0) = 0
    ORDER BY c.name, p.name
  `).all().map((r: any) => ({
    product_id:      r.product_id,
    product_name:    r.product_name,
    category_name:   r.category_name ?? null,
    base_price:      Number(r.base_price),
    branch_price:    r.branch_price === null || r.branch_price === undefined ? null : Number(r.branch_price),
    effective_price: Number(r.effective_price),
    pending:         !!r.pending,
  }));
}

// Set this branch's price for a product. Writes the live value AND records an
// unsynced local edit so it survives catalogue pulls and is ready to sync up.
export function setBranchPrice(productId: string, price: number): { ok: true } {
  if (!Number.isFinite(price) || price < 0) throw new Error('Price must be a number ≥ 0');
  const db  = getLocalDb();
  const now = new Date().toISOString();
  const exists = db.prepare(`SELECT 1 FROM products WHERE id = ?`).get(productId);
  if (!exists) throw new Error('Unknown product');

  const tx = db.transaction(() => {
    db.prepare(`UPDATE products SET branch_price = ? WHERE id = ?`).run(price, productId);
    db.prepare(`
      INSERT INTO local_price_edits (product_id, price, updated_at, updated_by, synced)
      VALUES (@product_id, @price, @updated_at, 'pc', 0)
      ON CONFLICT(product_id) DO UPDATE SET
        price = excluded.price, updated_at = excluded.updated_at, updated_by = 'pc', synced = 0
    `).run({ product_id: productId, price, updated_at: now });
  });
  tx();
  return { ok: true };
}

// Clear the override → revert to base_price. Recorded as a pending edit (price
// NULL) so the cloud override is also removed on up-sync.
export function clearBranchPrice(productId: string): { ok: true } {
  const db  = getLocalDb();
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(`UPDATE products SET branch_price = NULL WHERE id = ?`).run(productId);
    db.prepare(`
      INSERT INTO local_price_edits (product_id, price, updated_at, updated_by, synced)
      VALUES (@product_id, NULL, @updated_at, 'pc', 0)
      ON CONFLICT(product_id) DO UPDATE SET
        price = NULL, updated_at = excluded.updated_at, updated_by = 'pc', synced = 0
    `).run({ product_id: productId, updated_at: now });
  });
  tx();
  return { ok: true };
}
