/**
 * server.notices.pack — the monthly pack's email (jobs/monthlyPack.ts, A455). The attached Excel workbooks stay English
 * (an accountant's tools read them).
 */
import { defineWords } from '../../define';

export const NOTICE_PACK_WORDS = defineWords('server.notices.pack', {
  subject: '{business} — monthly pack {month}',
  heading: '{business} — monthly pack, {month}',
  intro: 'One Excel file per branch is attached: daily sales by payment method, expenses, the cash and M-Pesa books. Amounts in {currency}.',
  headBranch: 'Branch',
  headSales: 'Sales',
  headCounted: 'Counted',
  headVariance: 'Variance',
  headExpenses: 'Expenses',
  footer: 'Sent by ZapTill on the 1st of the month. Turn it off in Reports › Monthly pack.',
});
