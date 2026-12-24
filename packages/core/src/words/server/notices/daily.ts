/**
 * server.notices.daily — the daily summary email and its in-app notice (jobs/dailySummary.ts), and the standalone
 * "Voids and exceptions" email (A627 W3). Its other sections are server.notices.alerts.
 */
import { defineWords } from '../../define';

export const NOTICE_DAILY_WORDS = defineWords('server.notices.daily', {
  subject: '📊 Daily summary — {business} · {date}',
  kind: 'Daily Report',
  performed: 'Here\'s how {business} performed today.',
  statOrders: 'Orders',
  voided: '{count} voided',
  statRevenue: 'Revenue',
  statVat: 'VAT Collected',
  statLowStock: 'Low Stock',
  needsAttention: 'needs attention',
  allGood: 'all good',
  topProducts: 'Top Products',
  headProduct: 'PRODUCT',
  headQty: 'QTY',
  headRevenue: 'REVENUE',
  noSalesToday: 'No sales recorded today.',
  staffPerformance: 'Staff Performance',
  headStaff: 'STAFF MEMBER',
  headOrders: 'ORDERS',
  noStaff: 'No staff data available.',
  inventoryAlert: 'Inventory Alert',
  headInStock: 'IN STOCK',
  headThreshold: 'THRESHOLD',
  wellStocked: '✓ All products are well stocked.',
  viewReports: 'View full reports →',
  footer: 'Sent by ZapTill · {business} · Choose what this email includes in Settings › Report Scheduler.',
  /** P0-2: offline sales the cloud priced differently. {count} and {loss} are shown in bold. */
  priceDiffs: 'Offline sales priced differently: {count}, loss {loss}',
  overHalf: '{count} over half the price — check them',
  priceDiffsNote: 'Sold on a POS while offline at the POS\'s price; the menu price had changed when they reached the cloud. Reports › Voids & Exceptions lists them.',

  // ── Voids and exceptions (its own email) ──
  voidsSubject: '⚠️ Voids and exceptions — {business} · {date}',
  voidsKind: 'Voids and exceptions',

  // ── the in-app notice ──
  noticeTitle: 'Daily summary — {date}',
  noticeMessage: '{orders} orders · {currency} {revenue} revenue · {lowStock}',
  lowStockItems: { one: '{count} low stock item', other: '{count} low stock items' },
});
