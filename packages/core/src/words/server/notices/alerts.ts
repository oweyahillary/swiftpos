/**
 * server.notices.alerts — the owner's emails beyond the daily report and the daily report's own sections
 * (jobs/ownerEmails.ts, A476 / A477 / A576): points of sale not closed or confirmed (the branch managers' email too),
 * cash differences, voids and refunds, points of sale not syncing, expenses, the alerts as they happen, the weekly
 * summary and the "Worth a look" block. Column headers are written in capitals in English, as the email shows them.
 */
import { defineWords } from '../../define';

export const NOTICE_ALERT_WORDS = defineWords('server.notices.alerts', {
  // ── points of sale not closed or confirmed ──
  headPos: 'POS',
  headCashier: 'CASHIER',
  headOpened: 'OPENED',
  headStatus: 'STATUS',
  headExpectedCash: 'EXPECTED CASH',
  openSince: 'Open since {at}',
  open: 'Open',
  closedNotConfirmed: 'Closed, not confirmed',
  sectionPos: 'POS',
  allClosed: '✓ All points of sale closed and confirmed.',
  branchNotDone: '{branch} · {count} not done',
  notClosedTitle: 'Points of sale not closed or confirmed ({count})',
  posCount: { one: '{count} POS', other: '{count} points of sale' },
  branchSubjectMorning: 'Still not closed this morning: {pos} — {branch}',
  branchSubjectEvening: '{pos} not closed or confirmed — {branch}',
  stillOpenSection: 'Still open from yesterday or earlier',
  toCloseSection: 'Points of sale to close or confirm',
  kindBranchPos: '{branch} · POS',
  branchBanner: '{branch}: {pos} not closed or confirmed',
  branchSubMorning: 'These were still open or waiting for a manager\'s count at 09:00. Close each drawer and confirm the count so the day can be closed.',
  branchSubEvening: 'Close each open drawer, and confirm every closed shift\'s count, so today\'s takings are final.',
  openManagerView: 'Open the manager view →',

  // ── cash differences ──
  variancesTitle: 'Cash differences at confirm ({currency})',
  headShift: 'SHIFT',
  headExpected: 'EXPECTED',
  headCounted: 'COUNTED',
  headDifference: 'DIFFERENCE',

  // ── voids and refunds ──
  voidOrder: 'Void #{number}',
  refundOrder: 'Refund #{number}',
  voidsCount: { one: '{count} void', other: '{count} voids' },
  refundsCount: { one: '{count} refund', other: '{count} refunds' },
  voidsRefundsTitle: 'Voids and refunds',
  headOrder: 'ORDER',
  headBy: 'BY',
  headReason: 'REASON',
  headAmount: 'AMOUNT',
  headAmountIn: 'AMOUNT ({currency})',

  // ── points of sale not syncing ──
  signedOutRejoin: 'Signed out — needs rejoin',
  notSyncedFor: 'Not synced for {time}',
  notSyncingTitle: 'Points of sale not syncing ({count})',
  headBranch: 'BRANCH',
  headState: 'STATE',
  headLastSync: 'LAST SYNC',

  // ── expenses ──
  moreInExpenses: '… and {count} more in Expenses.',
  expensesTitle: 'Expenses — {count} · {currency} {amount}',
  headExpense: 'EXPENSE',
  headPaidBy: 'PAID BY',

  // ── a POS not syncing (the alert) ──
  refusedSubject: '⚠ POS \'{pos}\' is signed out and cannot sync — {where}',
  staleSubject: '⚠ POS \'{pos}\' has not synced for {time} — {where}',
  refusedBody: 'The cloud refused this POS\'s sign-in and it could not sign itself back in. It keeps selling, but its sales wait on the POS until it is rejoined: issue an enrolment code in Branches & points of sale and use "Rejoin this POS" on the POS.',
  refusedBodyWhy: 'The cloud refused this POS\'s sign-in and it could not sign itself back in ({reason}). It keeps selling, but its sales wait on the POS until it is rejoined: issue an enrolment code in Branches & points of sale and use "Rejoin this POS" on the POS.',
  staleBody: 'Its last sync was {at} ({time} ago) while the branch is trading. Its sales are not reaching the cloud — check the POS\'s internet and that it is switched on.',
  posNotSyncing: 'POS not syncing',
  openFleet: 'Open the points of sale (Fleet) →',

  // ── a POS's sign-in used from another computer (A477) ──
  securitySubject: '⚠ POS \'{pos}\' — its sign-in was used from another computer — {where}',
  securityBody: 'The cloud refused it ({at}); the POS itself keeps working. If nobody copied or moved this POS, someone may hold a copy of its data: retire the old copy in Branches & points of sale, and have a technician rejoin the real POS if it stops syncing.',
  securityBodyWhy: '{reason}. The cloud refused it ({at}); the POS itself keeps working. If nobody copied or moved this POS, someone may hold a copy of its data: retire the old copy in Branches & points of sale, and have a technician rejoin the real POS if it stops syncing.',
  securitySection: 'POS sign-in from another computer',

  // ── a large void or refund ──
  bigVoidSubject: '⚠ Void of {currency} {amount} on order #{number} — {where}',
  bigRefundSubject: '⚠ Refund of {currency} {amount} on order #{number} — {where}',
  bigManySubject: '⚠ {count} large voids / refunds — {business}',
  approvedBy: 'approved by {name}',
  atOrAbove: 'At or above {currency} {amount}',
  openVoidsReport: 'Open the voids & refunds report →',

  // ── a cash difference at confirm ──
  cashShortSubject: '⚠ Cash short {currency} {amount} on {name}\'s shift — {where}',
  cashOverSubject: '⚠ Cash over {currency} {amount} on {name}\'s shift — {where}',
  varianceManySubject: '⚠ {count} shifts confirmed with a cash difference — {business}',
  confirmedBy: 'Confirmed by {names}.',
  varianceSub: 'A manager confirmed a shift with a cash difference of {currency} {amount} or more.',

  // ── the weekly summary ──
  rowSales: 'Sales',
  rowOrders: 'Orders',
  rowAverage: 'Average order',
  rowVoids: 'Voids',
  rowExpenses: 'Expenses',
  rowCashDifferences: 'Cash differences',
  shiftsCount: { one: '{count} shift', other: '{count} shifts' },
  changeNew: 'new',
  headItem: 'ITEM',
  headQty: 'QTY',
  headRevenue: 'REVENUE',
  noSalesLastWeek: 'No sales recorded last week.',
  weekAgainstWeek: 'Last week against the week before',
  headLastWeek: 'LAST WEEK',
  headWeekBefore: 'WEEK BEFORE',
  headChange: 'CHANGE',
  topItemsLastWeek: 'Top items last week',
  weeklySubject: '📈 Weekly summary — {business} · {from} to {to}',
  kindWeekly: 'Weekly summary',
  weekOf: 'Week of {from} to {to}',
  weeklySubChange: 'Sales {currency} {amount} ({pct}% on the week before).',
  weeklySubNone: 'Sales {currency} {amount} (no sales the week before).',

  // ── "Worth a look" (A576) ──
  seeList: 'See the list →',
  worthALook: 'Worth a look',
  forInvestigation: 'FOR INVESTIGATION — NOT A FINDING',
  lossFooter: 'More on the dashboard\'s Watch list. Switch these off or change the amounts in Settings › Business › Loss prevention.',
});
