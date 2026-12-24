/**
 * ReportsPage.tsx  — Full Posist-style reporting suite for SwiftPOS.
 *
 * Tabs: Master/DSR · Hourly Sales · Item Mix · Voids & Exceptions · Tax · Staff
 */

import { useState, useEffect, useCallback, Fragment, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';   // A576: the watch list's links open a filtered tab
import { DESK, useRowMore, ViewMore, MoreRow } from '../components/RowMore';   // A464
import { ReportsSkeleton } from './pos/cashier/POSSkeletons';
import { api, downloadFile } from '../lib/api';
import { useBusiness } from '../context/BusinessContext';
import { useBranch } from '../context/BranchContext';
import { localDateStr } from '../lib/localDate';
import { methodColour } from '@zaptill/core/paymentColours';   // A439
import MonthlyPackTab from './reports/MonthlyPackTab';   // A455
import MpesaUnmatchedTab from './reports/MpesaUnmatchedTab';   // A621
import { isNativeApp } from '../lib/config';   // Android owner phone → the native Reports list → detail
import ReportsPhone from './reports/ReportsPhone';
// 2026-11-05: on demand — it brings SheetJS and pdf.js to read the statement.
const MpesaStatementTab = lazy(() => import('./reports/MpesaStatementTab'));
import DownloadExcelButton from '../components/DownloadExcelButton';   // A467
import { localStamp, type ReportColumn, type ReportSheet } from '../lib/reportDownload';   // A467
import { reportPresets, activePreset } from '../lib/reportPeriods';   // A467; activePreset: one preset lit
import * as fmt from '../lib/format';   // A471: one money/number/date format ('money' here is the Excel column shorthand)
import Pager, { usePageSize } from '../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { analyticsWords } from '@zaptill/core/analyticsTerms';   // A575: the matrix report's name per type
import { businessTerms, isFoodService } from '@zaptill/core/businessTerms';   // A573: "Catalogue price" at a shop; Food Cost is food-only
import { usePermissions } from '../context/PermissionsContext';   // A620: who may set the report e-mails
import ReportSchedulerTab from './settings/ReportSchedulerTab';   // A620: moved here from Settings › Integrations
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4: the page in the owner's language
import { useMethodWords } from '@zaptill/ui/methodWords';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { REPORTS_PAGE_WORDS } from '@zaptill/core/words/office/reports/page';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { useAnalyticsWords } from './analytics/analyticsSaid';

/** A key of the page's word list. */
type PW = keyof typeof REPORTS_PAGE_WORDS.en;

// ── Types ─────────────────────────────────────────────────────────────────────

interface DateRange { from: string; to: string }
/** A467: what the About sheet of a tab's Excel names. */
interface ReportMeta { businessName: string; branchName: string }
interface TabProps { range: DateRange; branchId: string; currency: string; meta: ReportMeta; /** A576: one staff member (the watch list's link). */ staffId?: string; /** A573: the business type — a tab's words (the matrix name, "Catalogue price"). */ type?: string | null }

interface MasterReport {
  period: { from: string; to: string };
  branchName: string;
  summary: {
    totalSale: number; totalVat: number; totalCtl: number; totalDiscount: number;
    netSales: number; totalRevenue: number; totalOrders: number;
    voidedCount: number; voidedValue: number; avgOrderValue: number;
    totalExpenses: number; netProfit: number;
    /** A451: sales + delivery fees + tips — what the payment methods add up to. Absent from an older cloud. */
    totalDeliveryFees?: number; totalTips?: number; totalCollected?: number;
  };
  channels: { channel: string; amount: number; pct: number }[];
  /** A619: `uplift` — of a delivery platform's sales, what its prices added (platform − normal prices). */
  payments: { method: string; amount: number; uplift?: number }[];
  categoryBreakdown: { category: string; superCategory: string; qty: number; netSales: number }[];
  expenses: { total: number; breakdown: { category: string; amount: number }[] };
}

interface HourlyReport {
  period: { from: string; to: string };
  hourly: { hour: number; label: string; revenue: number; orders: number; avgOrderValue: number }[];
  dayOfWeek: { day: string; dayIndex: number; revenue: number; orders: number }[];
  dailySeries: { date: string; revenue: number; orders: number }[];
  peakHour: number | null;
  peakRevenue: number;
}

interface ProductV2Report {
  products: {
    product_id: string; name: string; category: string; qty: number; revenue: number;
    contribution_pct: number; cost_price: number | null; total_cost: number | null;
    gross_margin_pct: number | null;
  }[];
  totalRevenue: number;
}

interface VoidsReport {
  period: { from: string; to: string };
  voids: {
    id: string; order_number: string; order_type: string; total: number;
    void_reason: string | null; cashier_id: string; cashier_name: string;
    authorized_by_name: string | null;
    branch_name: string; created_at: string;
  }[];
  summary: {
    totalVoids: number; totalValue: number;
    byStaff: { cashier_id: string; name: string; count: number; value: number }[];
  };
  /** Migration 133: offline till sales the cloud priced differently — kept at the till's price, the difference a loss.
   *  Absent from an older cloud. */
  price_differences?: {
    id: string; order_id: string; order_number: string | null; catalogue_total: number | string; till_total: number | string;
    difference: number | string; reason: string; suspicious: boolean; sold_at: string | null; created_at: string;
  }[];
  price_difference_summary?: { count: number; loss: number; suspicious: number };
}

interface RefundsReport {
  period: { from: string; to: string };
  refunds: {
    id: string; order_number: string; order_type: string; total: number;
    refunded_amount: number; refunded_at: string;
    refund_reason: string | null; cashier_id: string; cashier_name: string;
    refunded_by_name: string | null; authorized_by_name: string | null;
    branch_name: string; created_at: string;
  }[];
  summary: {
    totalRefunds: number; totalValue: number;
    byStaff: { cashier_id: string; name: string; count: number; value: number }[];
  };
}

interface InventoryReport {
  summary: {
    product_id: string; name: string; sold: number; revenue: number;
    restocked: number; written_off: number;
  }[];
  adjustments: { id: string; reason: string | null; created_at: string }[];
}

interface TaxReport {
  period: { from: string; to: string };
  rates: { vatRate: number; ctlRate: number };
  summary: { grossSales: number; vatTotal: number; ctlTotal: number; netSales: number; totalOrders: number };
  byCategory: { category: string; grossSales: number; vatAmount: number; ctlAmount: number; netSales: number }[];
  byBranch: { branchName: string; grossSales: number; vatAmount: number; ctlAmount: number; netSales: number }[];
}

interface StaffReport {
  // A259d: the server emits staff_id / staff_name / avg_order_value (not cashier_id /
  // name / branch). The owner table read the old field names, so the Cashier column
  // rendered blank. Match the real contract.
  staff: { staff_id: string; staff_name: string; orders: number; revenue: number; avg_order_value: number;
    /** A439: the cashier's money by payment method (adds up to revenue). Absent from an older server. */
    by_method?: { method: string; amount: number }[] }[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function today() { return localDateStr(); }

// ── A467: Download Excel — each tab's own data, one sheet per table ──────────
// Column shorthands: text, money (2 dp, #,##0.00), a number to `dp` places.
/** The Excel's own English (column and sheet names): accountants' tools read it, so it is never translated. */
const xl = (s: TemplateStringsArray) => s[0];
const col   = (key: string, label: string): ReportColumn => ({ key, label });
const money = (key: string, label: string): ReportColumn => ({ key, label, money: true });
const num   = (key: string, label: string, dp = 2): ReportColumn => ({ key, label, dp });
/** A KPI section as a two-column sheet (the tab's cards: label → figure). */
const kpiSheet = (name: string, rows: [string, unknown][]): ReportSheet => ({
  name, columns: [col('metric', xl`Metric`), num('value', xl`Value`)],
  rows: rows.map(([metric, value]) => ({ metric, value })),
});
/** % of a whole, unrounded — the sheet rounds it. */
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

function ExcelButton({ report, range, meta, sheets }: { report: string; range: DateRange; meta: ReportMeta; sheets: ReportSheet[] }) {
  return <DownloadExcelButton input={{ report, from: range.from, to: range.to, businessName: meta.businessName, branchName: meta.branchName, sheets }} />;
}

/** The Excel's channel names (English); the screen shows CHANNEL_WORD's. */
const CHANNEL_LABELS: Record<string, string> = {
  counter: 'Counter', takeaway: 'Takeaway',
  delivery: 'Delivery', aggregator: 'Aggregator', other: 'Other',
};
const CHANNEL_WORD: Record<string, PW> = {
  counter: 'ch_counter', takeaway: 'ch_takeaway', delivery: 'ch_delivery', aggregator: 'ch_aggregator', other: 'ch_other',
};
const CHANNEL_BAR_COLORS: Record<string, string> = {
  counter: 'bg-blue-500', takeaway: 'bg-purple-500',
  delivery: 'bg-teal-500', aggregator: 'bg-amber-500', other: 'bg-gray-400',
};
/** The tabs; `label` is a word key (the matrix tab's name comes from the business type's words). */
const TAB_LIST: { id: string; label: PW }[] = [
  { id: 'master',     label: 'tab_master' },
  { id: 'monthly',    label: 'tab_monthly' },   // A455
  { id: 'hourly',     label: 'tab_hourly' },
  { id: 'items',      label: 'tab_items' },
  { id: 'matrix',     label: 'tab_matrix' },   // shown as the type's matrix name (said.matrix)
  { id: 'food_cost',  label: 'tab_food_cost' },
  { id: 'voids',      label: 'tab_voids' },
  { id: 'refunds',    label: 'tab_refunds' },
  { id: 'mpesa_unmatched', label: 'tab_mpesa_unmatched' },   // A621: payments to the Till number / Paybill no sale used
  { id: 'mpesa_statement', label: 'tab_mpesa_statement' },   // 2026-11-05: the statement against the POS's M-Pesa sales
  { id: 'inventory',  label: 'tab_inventory' },
  { id: 'exports',    label: 'tab_exports' },
  { id: 'tax',        label: 'tab_tax' },
  { id: 'staff',      label: 'tab_staff' },
  { id: 'splh',       label: 'tab_splh' },
  // Petrol station tabs — shown only when business.type === 'petrol_station'
  { id: 'fuel_sales', label: 'tab_fuel_sales' },
  { id: 'wet_stock',  label: 'tab_wet_stock' },
];

// ── Sub-components ────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, accent = false }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl p-4 border ${accent
      ? 'bg-swift-strong border-swift-strong'
      : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'}`}>
      <p className={`text-xs font-medium uppercase tracking-wide mb-1 ${accent ? 'text-teal-100' : 'text-gray-500 dark:text-gray-400'}`}>{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${accent ? 'text-white' : 'text-gray-900 dark:text-white'}`}><span dir="ltr">{value}</span></p>
      {sub && <p className={`text-xs mt-0.5 ${accent ? 'text-teal-100' : 'text-gray-400'}`}>{sub}</p>}
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3">{title}</h3>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

function Th({ children, right = false, className = '' }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return <th className={`text-xs text-gray-400 pb-2 font-medium ${right ? 'text-end' : 'text-start'}${className ? ` ${className}` : ''}`}>{children}</th>;
}

function Spinner() {
  return <ReportsSkeleton />;
}

function ErrMsg({ msg }: { msg: string }) {
  return <div className="text-red-500 py-6 text-sm">{msg}</div>;
}

// ── Date range bar ────────────────────────────────────────────────────────────

function DateRangeBar({ range, onChange, branches, branchId, onBranchChange, allLabel, showAll = true }: {
  range: DateRange; onChange: (r: DateRange) => void;
  branches: { id: string; name: string }[]; branchId: string; onBranchChange: (id: string) => void;
  /** A582: "All my branches (3)" for a partner of some branches; shown only where every branch in view is theirs to combine. */
  allLabel?: string; showAll?: boolean;
}) {
  // A467: Today · Yesterday · This week · Last week · This month · Last month — local (EAT) days, Monday-first weeks.
  const presets = reportPresets();
  const c = useWords(OFFICE_COMMON_WORDS);
  // The preset's label is its English name (compared and remembered); the button shows it in the page's language.
  const PRESET_WORD = { Today: 'today', Yesterday: 'yesterday', 'This week': 'thisWeek', 'Last week': 'lastWeek', 'This month': 'thisMonth', 'Last month': 'lastMonth' } as const;
  const presetSaid = (label: string) => (label in PRESET_WORD ? c(PRESET_WORD[label as keyof typeof PRESET_WORD]) : label);
  const [picked, setPicked] = useState<string | null>(null);   // the preset clicked: only that one lights up
  const lit = activePreset(presets, range, picked);
  const inputCls = 'text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200';
  return (
    <div className="flex flex-wrap items-center gap-2 mb-5">
      {/* A467: six presets — on a phone the row scrolls sideways inside its box instead of widening the page. */}
      <div data-testid="report-presets" className="flex items-center gap-1 max-w-full overflow-x-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1">
        {presets.map(p => (
          <button key={p.label} onClick={() => { setPicked(p.label); onChange({ from: p.from, to: p.to }); }}
            className={`flex-shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-md transition-colors ${lit === p.label ? 'bg-swift-strong text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
            {presetSaid(p.label)}
          </button>
        ))}
      </div>
      <input type="date" value={range.from} max={range.to} onChange={e => onChange({ ...range, from: e.target.value })} className={inputCls} />
      <span className="text-gray-400 text-sm">→</span>
      <input type="date" value={range.to} min={range.from} onChange={e => onChange({ ...range, to: e.target.value })} className={inputCls} />
      {branches.length > 1 && (
        <select value={branchId} onChange={e => onBranchChange(e.target.value)} className={inputCls}>
          {showAll && <option value="">{allLabel ?? c('allBranches')}</option>}
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
    </div>
  );
}

// ── Tab: Master / DSR ─────────────────────────────────────────────────────────

function MasterTab({ range, branchId, currency, meta, staffId }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const mw = useMethodWords();
  const { allLabel } = useBranch();   // A582: "All my branches (3)" for a partner of some branches
  const [data, setData]     = useState<MasterReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');
  const more = useRowMore();   // A464: Category Breakdown on a phone: Category, Net Sales, Share

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      if (staffId) p.set('cashier_id', staffId);   // A576
      setData(await api.get<MasterReport>(`/api/reports/master?${p}`));
    } catch (e: any) { setError(e.message ?? w('failedToLoad')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, staffId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const chSaid = (ch: string) => (CHANNEL_WORD[ch] ? w(CHANNEL_WORD[ch]) : ch);
  const { summary, channels, payments, categoryBreakdown, expenses } = data;
  const maxCh = Math.max(...channels.map(c => c.amount), 1);
  const paidTotal = payments.reduce((s, p) => s + Number(p.amount || 0), 0);   // A451: what the payment methods add up to

  // A467: the tab's sections, from its data.
  const sheets: ReportSheet[] = [
    kpiSheet(xl`Sale Summary`, [
      ['Total Collected (incl. VAT)', summary.totalCollected ?? summary.totalSale],
      ['Delivery fees', summary.totalDeliveryFees ?? 0],
      ['Tips', summary.totalTips ?? 0],
      ['Gross Sales (incl. VAT)', summary.totalSale],
      ['VAT 16%', summary.totalVat],
      ['CTL 2%', summary.totalCtl],
      ['Net Sales', summary.netSales],
      ['Total Orders', summary.totalOrders],
      ['Avg Order', summary.avgOrderValue],
      ['Discounts', summary.totalDiscount],
      ['Voided Bills', summary.voidedCount],
      ['Voided Value', summary.voidedValue],
      ['Expenses', summary.totalExpenses],
      ['Net Profit', summary.netProfit],
    ]),
    { name: 'Order Channels', columns: [col('channel', xl`Channel`), money('amount', xl`Amount`), num('pct', xl`Share %`, 1)],
      rows: channels.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount)
        .map(c => ({ channel: CHANNEL_LABELS[c.channel] ?? c.channel, amount: c.amount, pct: c.pct })) },
    { name: 'Payment Methods', columns: [col('method', xl`Method`), money('amount', xl`Amount`), num('pct', xl`Share %`, 1), money('uplift', xl`Of which uplift`)],
      rows: [...[...payments].sort((a, b) => b.amount - a.amount)
        .map(p => ({ method: p.method.replace(/_/g, ' '), amount: p.amount, pct: share(p.amount, paidTotal), uplift: p.uplift ?? null })),   // A619
        ...(payments.length > 0 ? [{ method: 'Total paid', amount: paidTotal, pct: null }] : [])] },
    { name: 'Category Breakdown',
      columns: [col('category', xl`Category`), col('superCategory', xl`Super Category`), num('qty', xl`Qty`, 3), money('netSales', xl`Net Sales`), num('pct', xl`Share %`, 1)],
      rows: categoryBreakdown.map(r => ({ ...r, pct: share(r.netSales, summary.totalRevenue) })) },
    ...(expenses.total > 0 ? [{ name: 'Expenses', columns: [col('category', xl`Category`), money('amount', xl`Amount`)], rows: expenses.breakdown }] : []),
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">{data.branchName || allLabel}</h2>
          <p className="text-xs text-gray-400 mt-0.5" dir="ltr">{range.from} — {range.to}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <ExcelButton report="Master DSR" range={range} meta={meta} sheets={sheets} />
        <button
          onClick={() => {
            const p = new URLSearchParams({ from: range.from, to: range.to, format: 'xlsx' });
            if (branchId) p.set('branch_id', branchId);
            void downloadFile(`/api/reports/export/sales?${p}`, `zaptill-sales-${range.from}_${range.to}.xlsx`)
              .catch((e: any) => alert(e?.message ?? w('downloadFailed')));
          }}
          title={w('ordersExportTitle')}
          className="text-xs px-3 py-1.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
        >{w('ordersExport')}</button>
        </div>
      </div>

      {/* KPI rows */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">{w('saleSummary')}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-3">
          {/* A451: what was paid, VAT included — the sales plus delivery fees and tips; the payment methods add up to it. */}
          <KpiCard label={w('totalCollected')} value={fmt.money(summary.totalCollected ?? summary.totalSale, currency, { blank: '—' })}
            sub={[w('salesAmt', { amount: fmt.money(summary.totalSale, currency, { blank: '—' }) }),
              ...((summary.totalDeliveryFees ?? 0) > 0 ? [w('deliveryAmt', { amount: fmt.money(summary.totalDeliveryFees!, currency, { blank: '—' }) })] : []),
              ...((summary.totalTips ?? 0) > 0 ? [w('tipsAmt', { amount: fmt.money(summary.totalTips!, currency, { blank: '—' }) })] : [])].join(' + ')} />
          <KpiCard label={w('grossSales')}  value={fmt.money(summary.totalSale, currency, { blank: '—' })} />
          <KpiCard label={w('vatN', { rate: 16 })}      value={fmt.money(summary.totalVat, currency, { blank: '—' })} />
          <KpiCard label={w('ctlN', { rate: 2 })}       value={fmt.money(summary.totalCtl, currency, { blank: '—' })} />
          <KpiCard label={w('netSales')}    value={fmt.money(summary.netSales, currency, { blank: '—' })} accent />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard label={w('totalOrders')}  value={summary.totalOrders.toString()} sub={w('avgAmt', { amount: fmt.money(summary.avgOrderValue, currency, { blank: '—' }) })} />
          <KpiCard label={w('discounts')}     value={fmt.money(summary.totalDiscount, currency, { blank: '—' })} />
          <KpiCard label={w('voidedBills')}  value={summary.voidedCount.toString()} sub={fmt.money(summary.voidedValue, currency, { blank: '—' })} />
          <KpiCard label={w('netProfit')}    value={fmt.money(summary.netProfit, currency, { blank: '—' })} sub={w('afterExpenses', { amount: fmt.money(summary.totalExpenses, currency, { blank: '—' }) })} />
        </div>
      </div>

      {/* Channel + payments */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SectionCard title={w('orderChannels')}>
          <div className="space-y-2.5">
            {channels.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount).map(ch => (
              <div key={ch.channel}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-700 dark:text-gray-200">{chSaid(ch.channel)}</span>
                  <span className="font-medium tabular-nums text-gray-900 dark:text-white">
                    {fmt.money(ch.amount, currency, { blank: '—' })} <span className="text-gray-400 font-normal">{fmt.pct(ch.pct)}</span>
                  </span>
                </div>
                <div className="h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${CHANNEL_BAR_COLORS[ch.channel] ?? 'bg-gray-400'}`}
                    style={{ width: `${(ch.amount / maxCh) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title={w('paymentMethods')}>
          <table className="w-full text-sm">
            {payments.length > 0 && (
              <tfoot>
                <tr className="border-t border-gray-200 dark:border-gray-600">
                  <td className="pt-2 font-semibold text-gray-900 dark:text-white">{w('totalPaid')}</td>
                  <td className="pt-2 text-end font-semibold tabular-nums text-gray-900 dark:text-white">{fmt.money(paidTotal, currency, { blank: '—' })}</td>
                  <td />
                </tr>
              </tfoot>
            )}
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {payments.sort((a, b) => b.amount - a.amount).map(p => (
                <tr key={p.method}>
                  <td className="py-2 text-gray-700 dark:text-gray-300 capitalize">{mw.name(p.method, p.method.replace(/_/g, ' '))}
                    {/* A619: a delivery platform's sales at its own prices — what those prices added */}
                    {p.uplift ? <span className="block text-xs normal-case text-gray-400" data-testid="platform-uplift">{w('ofWhichUplift', { amount: fmt.money(p.uplift, currency) })}</span> : null}
                  </td>
                  <td className="py-2 text-end font-medium tabular-nums text-gray-900 dark:text-white">{fmt.money(p.amount, currency, { blank: '—' })}</td>
                  {/* A451: a share of what was PAID (it includes delivery fees and tips) — the shares add up to 100%. */}
                  <td className="py-2 text-end text-gray-400 w-14">{fmt.pct(paidTotal > 0 ? (p.amount / paidTotal) * 100 : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      </div>

      {/* Category breakdown */}
      <SectionCard title={w('categoryBreakdown')}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-700">
              <Th>{c('category')}</Th>
              <Th className={DESK}>{w('superCategory')}</Th>
              <Th right className={DESK}>{c('qty')}</Th>
              <Th right>{w('netSales')}</Th>
              <Th right>{w('share')}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
            {categoryBreakdown.map(row => (
              <Fragment key={row.category}>
              <tr>
                <td className="py-2 text-gray-800 dark:text-gray-200">{row.category}
                  <ViewMore open={more.isOpen(String(row.category))} onClick={() => more.toggle(String(row.category))} />
                </td>
                <td className={`py-2 text-gray-400 dark:text-gray-500 text-xs ${DESK}`}>{row.superCategory}</td>
                <td className={`py-2 text-end tabular-nums text-gray-700 dark:text-gray-300 ${DESK}`}>{fmt.qty(row.qty)}</td>
                <td className="py-2 text-end tabular-nums font-medium text-gray-900 dark:text-white">{fmt.money(row.netSales, currency, { blank: '—' })}</td>
                <td className="py-2 text-end text-gray-400 text-xs">{fmt.pct(summary.totalRevenue > 0 ? (row.netSales / summary.totalRevenue) * 100 : 0)}</td>
              </tr>
              <MoreRow open={more.isOpen(String(row.category))} colSpan={3} items={[
                [w('superCategory'), row.superCategory],
                [c('qty'), fmt.qty(row.qty)],
              ]} />
              </Fragment>
            ))}
          </tbody>
        </table>
      </SectionCard>

      {/* Expenses */}
      {expenses.total > 0 && (
        <SectionCard title={w('expensesTotal', { amount: fmt.money(expenses.total, currency, { blank: '—' }) })}>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {expenses.breakdown.map(e => (
                <tr key={e.category}>
                  <td className="py-2 text-gray-700 dark:text-gray-300">{e.category}</td>
                  <td className="py-2 text-end font-medium tabular-nums text-gray-900 dark:text-white">{fmt.money(e.amount, currency, { blank: '—' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}
    </div>
  );
}

// ── Tab: Hourly Sales ─────────────────────────────────────────────────────────

function HourlyTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData]       = useState<HourlyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: Hourly Detail on a phone: Hour, Orders, Revenue

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<HourlyReport>(`/api/reports/hourly?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const maxH   = Math.max(...data.hourly.map(h => h.revenue), 1);
  const maxDow = Math.max(...data.dayOfWeek.map(d => d.revenue), 1);
  const activeHours = data.hourly.filter(h => h.orders > 0);
  const hasSales = data.hourly.some(h => h.orders > 0 || h.revenue > 0);
  /** The server's day name (English, Sunday-first) in the page's language. */
  const daySaid = (d: { day: string; dayIndex: number }) => (d.dayIndex >= 0 && d.dayIndex <= 6 ? w(`d${d.dayIndex}` as PW) : d.day);

  // A467: the tab's sections, from its data.
  const sheets: ReportSheet[] = hasSales ? [
    kpiSheet(xl`Summary`, [
      ['Peak Hour', data.peakHour != null ? data.peakHour : null],
      ['Peak Hour Revenue', data.peakRevenue],
      ['Active Hours', activeHours.length],
      ['Avg / Active Hour', activeHours.reduce((s, h) => s + h.revenue, 0) / Math.max(activeHours.length, 1)],
    ]),
    { name: 'Revenue by Hour', columns: [col('label', xl`Hour`), num('orders', xl`Orders`, 0), money('revenue', xl`Revenue`)], rows: data.hourly },
    { name: 'Revenue by Day of Week', columns: [col('day', xl`Day`), num('orders', xl`Orders`, 0), money('revenue', xl`Revenue`)], rows: data.dayOfWeek },
    { name: 'Hourly Detail',
      columns: [col('label', xl`Hour`), num('orders', xl`Orders`, 0), money('revenue', xl`Revenue`), money('avgOrderValue', xl`Avg Order`), col('peak', xl`Peak`)],
      rows: activeHours.map(h => ({ ...h, peak: h.hour === data.peakHour ? 'peak' : '' })) },
  ] : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ExcelButton report="Hourly Sales" range={range} meta={meta} sheets={sheets} />
        <button
          onClick={() => {
            const p = new URLSearchParams({ from: range.from, to: range.to, format: 'xlsx' });
            if (branchId) p.set('branch_id', branchId);
            void downloadFile(`/api/reports/export/hourly?${p}`, `zaptill-hourly-${range.from}_${range.to}.xlsx`)
              .catch((e: any) => alert(e?.message ?? w('downloadFailed')));
          }}
          title={w('byChannelTitle')}
          className="text-xs px-3 py-1.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
        >{w('byChannelExport')}</button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KpiCard label={w('peakHour')} value={data.peakHour != null ? `${String(data.peakHour).padStart(2,'0')}:00` : '—'} sub={fmt.money(data.peakRevenue, currency, { blank: '—' })} accent />
        <KpiCard label={w('activeHours')} value={activeHours.length.toString()} sub={w('hoursWithSales')} />
        <KpiCard label={w('avgActiveHour')} value={fmt.money(activeHours.reduce((s,h)=>s+h.revenue,0) / Math.max(activeHours.length,1), currency, { blank: '—' })} />
      </div>

      <SectionCard title={w('revenueByHour')}>
        <div className="overflow-x-auto">
          <div className="flex items-end gap-0.5 h-36 min-w-[600px]">
            {data.hourly.map(h => {
              const barH = h.revenue > 0 ? Math.max(3, (h.revenue / maxH) * 100) : 0;
              const isPeak = h.hour === data.peakHour;
              return (
                <div key={h.hour} title={w('barTip', { label: h.label, amount: fmt.money(h.revenue, currency, { blank: '—' }), orders: c('ordersN', { count: h.orders }) })}
                  className="flex flex-col items-center flex-1 cursor-default">
                  <div className={`w-full rounded-t transition-all ${isPeak ? 'bg-blue-600' : 'bg-blue-200 dark:bg-blue-900 hover:bg-blue-400'}`}
                    style={{ height: `${barH}%` }} />
                  <span className="text-[10px] text-gray-400 mt-1">{h.hour}</span>
                </div>
              );
            })}
          </div>
        </div>
      </SectionCard>

      <SectionCard title={w('revenueByDow')}>
        <div className="flex items-end gap-2 h-24">
          {data.dayOfWeek.map(d => {
            const barH = d.revenue > 0 ? Math.max(3, (d.revenue / maxDow) * 100) : 0;
            return (
              <div key={d.day} title={`${daySaid(d)}: ${fmt.money(d.revenue, currency, { blank: '—' })}`}
                className="flex flex-col items-center flex-1 cursor-default">
                <div className="w-full rounded-t bg-purple-200 dark:bg-purple-900 hover:bg-purple-500 transition-all"
                  style={{ height: `${barH}%` }} />
                <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">{daySaid(d)}</span>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title={w('hourlyDetail')}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-700">
              <Th>{w('hour')}</Th><Th right>{c('orders')}</Th><Th right>{c('revenue')}</Th><Th right className={DESK}>{w('avgOrder')}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
            {activeHours.map(h => (
              <Fragment key={h.hour}>
              <tr className={h.hour === data.peakHour ? 'bg-blue-50 dark:bg-blue-900/20' : ''}>
                <td className="py-1.5 text-gray-700 dark:text-gray-300">
                  {h.label}
                  {h.hour === data.peakHour && <span className="ms-2 text-[10px] bg-blue-100 dark:bg-blue-800 text-blue-700 dark:text-blue-200 px-1.5 py-0.5 rounded">{w('peak')}</span>}
                  <ViewMore open={more.isOpen(String(h.hour))} onClick={() => more.toggle(String(h.hour))} />
                </td>
                <td className="py-1.5 text-end tabular-nums text-gray-600 dark:text-gray-400">{h.orders}</td>
                <td className="py-1.5 text-end tabular-nums font-medium text-gray-900 dark:text-white">{fmt.money(h.revenue, currency, { blank: '—' })}</td>
                <td className={`py-1.5 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(h.avgOrderValue, currency, { blank: '—' })}</td>
              </tr>
              <MoreRow open={more.isOpen(String(h.hour))} colSpan={3} items={[
                [w('avgOrder'), fmt.money(h.avgOrderValue, currency, { blank: '—' })],
              ]} />
              </Fragment>
            ))}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}

// ── Tab: Item Mix ─────────────────────────────────────────────────────────────

function ItemMixTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const SORT_SAID = { revenue: c('revenue'), qty: c('qty'), margin: w('margin') };
  const [data, setData]       = useState<ProductV2Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: a phone shows Item, Qty, Revenue
  const [search, setSearch]   = useState('');
  const [sortBy, setSortBy]   = useState<'revenue'|'qty'|'margin'>('revenue');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<ProductV2Report>(`/api/reports/products-v2?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  const filtered = (data?.products ?? [])
    .filter(p => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sortBy === 'qty' ? b.qty - a.qty : sortBy === 'margin' ? (b.gross_margin_pct ?? -99) - (a.gross_margin_pct ?? -99) : b.revenue - a.revenue);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [itemPage, setItemPage] = useState(1);
  const [itemPageSize, setItemPageSize] = usePageSize('swiftpos.pageSize.reports.itemMix');
  useEffect(() => { setItemPage(1); }, [range.from, range.to, branchId, search, sortBy]);
  const itemPaged = paginate(filtered, itemPage, itemPageSize);
  useEffect(() => { if (itemPaged.page !== itemPage) setItemPage(itemPaged.page); }, [itemPaged.page, itemPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  // A467: the item table as shown — the search and the sort applied.
  const sheets: ReportSheet[] = [{
    name: 'Item Mix',
    columns: [num('n', '#', 0), col('name', xl`Item`), col('category', xl`Category`), num('qty', xl`Qty`, 3), money('revenue', xl`Revenue`),
      num('contribution_pct', xl`Share %`, 1), money('total_cost', xl`Cost`), num('gross_margin_pct', xl`Margin %`, 1)],
    rows: filtered.map((p, i) => ({ ...p, n: i + 1 })),
  }];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" placeholder={w('searchItems')} value={search} onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200" />
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg">
          {(['revenue','qty','margin'] as const).map(s => (
            <button key={s} onClick={() => setSortBy(s)}
              className={`text-xs px-3 py-1 rounded-md transition-colors capitalize ${sortBy === s ? 'bg-white dark:bg-gray-600 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
              {SORT_SAID[s]}
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            const p = new URLSearchParams({ from: range.from, to: range.to, format: 'xlsx' });
            if (branchId) p.set('branch_id', branchId);
            void downloadFile(`/api/reports/export/products?${p}`, `zaptill-products-${range.from}_${range.to}.xlsx`)
              .catch((e: any) => alert(e?.message ?? w('downloadFailed')));
          }}
          title={w('productsExportTitle')}
          className="text-xs px-3 py-1.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
        >{w('productsExport')}</button>
        <ExcelButton report="Item Mix" range={range} meta={meta} sheets={sheets} />
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-700/50">
              <tr>
                <th className={`text-start text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>#</th>
                <th className="text-start text-xs text-gray-400 px-2 py-2.5 font-medium ps-4 sm:ps-2">{w('item')}</th>
                <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('category')}</th>
                <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{c('qty')}</th>
                <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium pe-4 sm:pe-2">{c('revenue')}</th>
                <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('share')}</th>
                <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('cost')}</th>
                <th className={`text-end text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>{w('margin')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {itemPaged.items.map((p, j) => {
                const i = itemPaged.from - 1 + j;   // A475: the rank over the whole list, not the page
                const cost = p.total_cost != null ? fmt.money(p.total_cost, currency, { blank: '—' }) : <span className="text-gray-300 dark:text-gray-600">—</span>;
                const margin = p.gross_margin_pct != null
                      ? <span className={`text-xs font-medium tabular-nums ${p.gross_margin_pct >= 60 ? 'text-green-600' : p.gross_margin_pct >= 30 ? 'text-amber-600' : 'text-red-500'}`}>{fmt.pct(p.gross_margin_pct)}</span>
                      : <span className="text-gray-300 dark:text-gray-600 text-xs">—</span>;
                return (
                <Fragment key={p.product_id}>
                <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                  <td className={`px-4 py-2 text-gray-300 dark:text-gray-600 text-xs tabular-nums ${DESK}`}>{i + 1}</td>
                  <td className="px-2 py-2 text-gray-800 dark:text-gray-200 ps-4 sm:ps-2">{p.name}
                    <ViewMore open={more.isOpen(String(p.product_id))} onClick={() => more.toggle(String(p.product_id))} />
                  </td>
                  <td className={`px-2 py-2 text-gray-500 dark:text-gray-400 text-xs ${DESK}`}>{p.category || '—'}</td>
                  <td className="px-2 py-2 text-end tabular-nums text-gray-700 dark:text-gray-300">{fmt.qty(p.qty)}</td>
                  <td className="px-2 py-2 text-end tabular-nums font-medium text-gray-900 dark:text-white pe-4 sm:pe-2">{fmt.money(p.revenue, currency, { blank: '—' })}</td>
                  <td className={`px-2 py-2 text-end ${DESK}`}>
                    <div className="flex items-center justify-end gap-1.5">
                      <div className="w-14 bg-gray-100 dark:bg-gray-700 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-blue-500 h-full rounded-full" style={{ width: `${p.contribution_pct}%` }} />
                      </div>
                      <span className="text-xs text-gray-400 tabular-nums w-9 text-end">{fmt.pct(p.contribution_pct)}</span>
                    </div>
                  </td>
                  <td className={`px-2 py-2 text-end tabular-nums text-gray-500 text-xs ${DESK}`}>
                    {cost}
                  </td>
                  <td className={`px-4 py-2 text-end ${DESK}`}>
                    {margin}
                  </td>
                </tr>
                <MoreRow open={more.isOpen(String(p.product_id))} colSpan={3} items={[
                  ['#', i + 1],
                  [c('category'), p.category || '—'],
                  [w('share'), fmt.pct(p.contribution_pct)],
                  [c('cost'), cost],
                  [w('margin'), margin],
                ]} />
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pager paged={itemPaged} noun={w('nounItems')} onPage={setItemPage} onSize={n => { setItemPageSize(n); setItemPage(1); }} />
      </div>
    </div>
  );
}

// ── Tab: Voids & Exceptions ───────────────────────────────────────────────────

function VoidsTab({ range, branchId, currency, meta, staffId, type }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const terms = businessTerms(type, useWords(TERMS_WORDS));   // A573: "Catalogue price" at a shop, "Menu price" at a restaurant (shown only)
  const [data, setData]       = useState<VoidsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: the log on a phone shows Order, Cashier, Amount

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      if (staffId) p.set('cashier_id', staffId);   // A576
      setData(await api.get<VoidsReport>(`/api/reports/voids?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, staffId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [voidPage, setVoidPage] = useState(1);
  const [voidPageSize, setVoidPageSize] = usePageSize('swiftpos.pageSize.reports.voids');
  useEffect(() => { setVoidPage(1); }, [range.from, range.to, branchId]);
  const voidPaged = paginate(data?.voids ?? [], voidPage, voidPageSize);
  useEffect(() => { if (voidPaged.page !== voidPage) setVoidPage(voidPaged.page); }, [voidPaged.page, voidPage]);
  // Migration 133: the offline sales priced differently, in pages like the void log.
  const [diffPage, setDiffPage] = useState(1);
  const [diffPageSize, setDiffPageSize] = usePageSize('swiftpos.pageSize.reports.priceDiffs');
  useEffect(() => { setDiffPage(1); }, [range.from, range.to, branchId]);
  const diffPaged = paginate(data?.price_differences ?? [], diffPage, diffPageSize);
  useEffect(() => { if (diffPaged.page !== diffPage) setDiffPage(diffPaged.page); }, [diffPaged.page, diffPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  // A467: the tab's sections, from its data.
  const diffs = data.price_differences ?? [];
  const diffSummary = data.price_difference_summary ?? { count: diffs.length, loss: 0, suspicious: 0 };
  const sheets: ReportSheet[] = [
    ...(data.voids.length === 0 && data.summary.byStaff.length === 0 ? [] : [
      kpiSheet(xl`Summary`, [['Total Voids', data.summary.totalVoids], ['Voided Value', data.summary.totalValue], ['Staff Involved', data.summary.byStaff.length]]),
      { name: 'Voids by Cashier', columns: [col('name', xl`Cashier`), num('count', xl`Count`, 0), money('value', xl`Value`)], rows: data.summary.byStaff },
      { name: 'Void Log',
        columns: [col('order_number', xl`Order`), col('cashier_name', xl`Cashier`), col('authorized_by_name', xl`Authorized by`), col('void_reason', xl`Reason`), money('total', xl`Amount`), col('time', xl`Time`)],
        rows: data.voids.map(v => ({ ...v, time: localStamp(v.created_at) })) },
    ] as ReportSheet[]),
    ...(diffs.length === 0 ? [] : [
      { name: 'Offline Price Differences',
        columns: [col('order_number', xl`Order`), money('catalogue_total', xl`Catalogue price`), money('till_total', xl`POS charged`), money('difference', xl`Loss`), col('reason', xl`Why`), col('flag', xl`Flag`), col('time', xl`Sold`)],
        rows: diffs.map(d => ({ ...d, catalogue_total: Number(d.catalogue_total), till_total: Number(d.till_total), difference: Number(d.difference),
          flag: d.suspicious ? xl`Over half the price` : '', time: localStamp(d.sold_at ?? d.created_at) })) },
    ] as ReportSheet[]),
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Voids & Exceptions" range={range} meta={meta} sheets={sheets} /></div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KpiCard label={w('totalVoids')}   value={data.summary.totalVoids.toString()} accent={data.summary.totalVoids > 0} />
        <KpiCard label={w('voidedValue')}  value={fmt.money(data.summary.totalValue, currency, { blank: '—' })} />
        <KpiCard label={w('staffInvolved')} value={data.summary.byStaff.length.toString()} />
      </div>

      {data.summary.byStaff.length > 0 && (
        <SectionCard title={w('voidsByCashier')}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700">
                <Th>{c('cashier')}</Th><Th right>{w('count')}</Th><Th right>{w('value')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {data.summary.byStaff.map(s => (
                <tr key={s.cashier_id}>
                  <td className="py-2 text-gray-800 dark:text-gray-200">{s.name}</td>
                  <td className="py-2 text-end tabular-nums text-gray-600 dark:text-gray-400">{s.count}</td>
                  <td className="py-2 text-end tabular-nums font-medium text-red-600 dark:text-red-400">{fmt.money(s.value, currency, { blank: '—' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{w('voidLog')}</h3>
        </div>
        {data.voids.length === 0
          ? <p className="text-center text-gray-400 py-10 text-sm">{w('noVoids')}</p>
          : (<>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50">
                  <tr>
                    <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('order')}</th>
                    <th className="text-start text-xs text-gray-400 px-2 py-2.5 font-medium">{c('cashier')}</th>
                    <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('authorizedBy')}</th>
                    <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('reason')}</th>
                    <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium pe-4 sm:pe-2">{c('amount')}</th>
                    <th className={`text-end text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>{c('time')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                  {voidPaged.items.map(v => (
                    <Fragment key={v.id}>
                    <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                      <td className="px-4 py-2 font-mono text-xs text-gray-500 dark:text-gray-400">{v.order_number}
                        <ViewMore open={more.isOpen(String(v.id))} onClick={() => more.toggle(String(v.id))} />
                      </td>
                      <td className="px-2 py-2 text-gray-700 dark:text-gray-300">{v.cashier_name}</td>
                      <td className={`px-2 py-2 text-xs text-gray-600 dark:text-gray-400 ${DESK}`}>{v.authorized_by_name ?? '—'}</td>
                      <td className={`px-2 py-2 text-gray-500 dark:text-gray-400 text-xs ${DESK}`}>{v.void_reason || '—'}</td>
                      <td className="px-2 py-2 text-end tabular-nums text-red-600 dark:text-red-400 font-medium pe-4 sm:pe-2">{fmt.money(v.total, currency, { blank: '—' })}</td>
                      <td className={`px-4 py-2 text-end text-xs text-gray-400 ${DESK}`}>
                        {fmt.dateTime(v.created_at)}
                      </td>
                    </tr>
                    <MoreRow open={more.isOpen(String(v.id))} colSpan={3} items={[
                      [w('authorizedBy'), v.authorized_by_name ?? '—'],
                      [w('reason'), v.void_reason || '—'],
                      [c('time'), fmt.dateTime(v.created_at)],
                    ]} />
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager paged={voidPaged} noun={w('nounVoids')} onPage={setVoidPage} onSize={n => { setVoidPageSize(n); setVoidPage(1); }} />
          </>)}
      </div>

      {/* Migration 133 (owner, 2026-10-14: "let the sale go through but count it as a loss"): a till's offline sale the
          cloud prices differently is kept at what the till charged; the difference is shown here. */}
      {diffs.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{w('priceDiffsTitle')}</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {w('diffSales', { count: diffSummary.count })} · {w('lossAmt', { amount: fmt.money(diffSummary.loss, currency, { blank: '—' }) })}
              {diffSummary.suspicious > 0 && <span className="ms-2 font-semibold text-red-600 dark:text-red-400">{w('overHalfN', { count: diffSummary.suspicious })}</span>}
            </p>
          </div>
          <p className="px-4 pt-3 text-xs text-gray-500 dark:text-gray-400">
            {w('offlineNote', { group: terms.catalogueGroup.toLowerCase() })}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-700/50">
                <tr>
                  <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('order')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('groupPrice', { group: terms.catalogueGroup })}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('posCharged')}</th>
                  <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{w('loss')}</th>
                  <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('why')}</th>
                  <th className={`text-end text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>{w('sold')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {diffPaged.items.map(d => (
                  <Fragment key={d.id}>
                  <tr className={d.suspicious ? 'bg-red-50 dark:bg-red-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'}>
                    <td className="px-4 py-2 font-mono text-xs text-gray-500 dark:text-gray-400">{d.order_number ?? '—'}
                      {d.suspicious && <span className="ms-2 rounded bg-red-100 dark:bg-red-900/40 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">{w('check')}</span>}
                      <ViewMore open={more.isOpen(`pd-${d.id}`)} onClick={() => more.toggle(`pd-${d.id}`)} />
                    </td>
                    <td className={`px-2 py-2 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmt.money(Number(d.catalogue_total), currency, { blank: '—' })}</td>
                    <td className={`px-2 py-2 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmt.money(Number(d.till_total), currency, { blank: '—' })}</td>
                    <td className={`px-2 py-2 text-end tabular-nums font-medium ${Number(d.difference) > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>{fmt.money(Number(d.difference), currency, { blank: '—' })}</td>
                    <td className={`px-2 py-2 text-xs text-gray-500 dark:text-gray-400 ${DESK}`}>{d.reason}</td>
                    <td className={`px-4 py-2 text-end text-xs text-gray-400 ${DESK}`}>{fmt.dateTime(d.sold_at ?? d.created_at)}</td>
                  </tr>
                  <MoreRow open={more.isOpen(`pd-${d.id}`)} colSpan={2} items={[
                    [w('groupPrice', { group: terms.catalogueGroup }), fmt.money(Number(d.catalogue_total), currency, { blank: '—' })],
                    [w('posCharged'), fmt.money(Number(d.till_total), currency, { blank: '—' })],
                    [w('why'), d.reason],
                    [w('sold'), fmt.dateTime(d.sold_at ?? d.created_at)],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <Pager paged={diffPaged} noun={w('nounSales')} onPage={setDiffPage} onSize={n => { setDiffPageSize(n); setDiffPage(1); }} />
        </div>
      )}
    </div>
  );
}

// ── Tab: Tax Report ───────────────────────────────────────────────────────────

// ── Tab: Refunds ──────────────────────────────────────────────────────────────
// A193: standalone refund log — sibling of Voids & Exceptions. A refund keeps the
// sale 'completed', so it never shows in the Void Log; this is its audit surface.
function RefundsTab({ range, branchId, currency, meta, staffId }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData]       = useState<RefundsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: the log on a phone shows Order, Cashier, Refunded

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      if (staffId) p.set('cashier_id', staffId);   // A576
      setData(await api.get<RefundsReport>(`/api/reports/refunds?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, staffId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [refundPage, setRefundPage] = useState(1);
  const [refundPageSize, setRefundPageSize] = usePageSize('swiftpos.pageSize.reports.refunds');
  useEffect(() => { setRefundPage(1); }, [range.from, range.to, branchId]);
  const refundPaged = paginate(data?.refunds ?? [], refundPage, refundPageSize);
  useEffect(() => { if (refundPaged.page !== refundPage) setRefundPage(refundPaged.page); }, [refundPaged.page, refundPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  // A467: the tab's sections, from its data.
  const sheets: ReportSheet[] = data.refunds.length === 0 && data.summary.byStaff.length === 0 ? [] : [
    kpiSheet(xl`Summary`, [['Total Refunds', data.summary.totalRefunds], ['Refunded Value', data.summary.totalValue], ['Staff Involved', data.summary.byStaff.length]]),
    { name: 'Refunds by Cashier', columns: [col('name', xl`Cashier`), num('count', xl`Count`, 0), money('value', xl`Value`)], rows: data.summary.byStaff },
    { name: 'Refund Log',
      columns: [col('order_number', xl`Order`), col('cashier_name', xl`Cashier`), col('authorized', xl`Authorized by`), col('refund_reason', xl`Reason`), money('refunded_amount', xl`Refunded`), col('time', xl`Time`)],
      rows: data.refunds.map(r => ({ ...r, authorized: r.authorized_by_name ?? r.refunded_by_name ?? '', time: localStamp(r.refunded_at) })) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Refunds" range={range} meta={meta} sheets={sheets} /></div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KpiCard label={w('totalRefunds')}  value={data.summary.totalRefunds.toString()} accent={data.summary.totalRefunds > 0} />
        <KpiCard label={w('refundedValue')} value={fmt.money(data.summary.totalValue, currency, { blank: '—' })} />
        <KpiCard label={w('staffInvolved')} value={data.summary.byStaff.length.toString()} />
      </div>

      {data.summary.byStaff.length > 0 && (
        <SectionCard title={w('refundsByCashier')}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700">
                <Th>{c('cashier')}</Th><Th right>{w('count')}</Th><Th right>{w('value')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {data.summary.byStaff.map(s => (
                <tr key={s.cashier_id}>
                  <td className="py-2 text-gray-800 dark:text-gray-200">{s.name}</td>
                  <td className="py-2 text-end tabular-nums text-gray-600 dark:text-gray-400">{s.count}</td>
                  <td className="py-2 text-end tabular-nums font-medium text-amber-600 dark:text-amber-400">{fmt.money(s.value, currency, { blank: '—' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{w('refundLog')}</h3>
        </div>
        {data.refunds.length === 0
          ? <p className="text-center text-gray-400 py-10 text-sm">{w('noRefunds')}</p>
          : (<>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50">
                  <tr>
                    <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('order')}</th>
                    <th className="text-start text-xs text-gray-400 px-2 py-2.5 font-medium">{c('cashier')}</th>
                    <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('authorizedBy')}</th>
                    <th className={`text-start text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('reason')}</th>
                    <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium pe-4 sm:pe-2">{w('refunded')}</th>
                    <th className={`text-end text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>{c('time')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                  {refundPaged.items.map(r => (
                    <Fragment key={r.id}>
                    <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                      <td className="px-4 py-2 font-mono text-xs text-gray-500 dark:text-gray-400">{r.order_number}
                        <ViewMore open={more.isOpen(String(r.id))} onClick={() => more.toggle(String(r.id))} />
                      </td>
                      <td className="px-2 py-2 text-gray-700 dark:text-gray-300">{r.cashier_name}</td>
                      <td className={`px-2 py-2 text-xs text-gray-600 dark:text-gray-400 ${DESK}`}>{r.authorized_by_name ?? r.refunded_by_name ?? '—'}</td>
                      <td className={`px-2 py-2 text-gray-500 dark:text-gray-400 text-xs ${DESK}`}>{r.refund_reason || '—'}</td>
                      <td className="px-2 py-2 text-end tabular-nums text-amber-600 dark:text-amber-400 font-medium pe-4 sm:pe-2">{fmt.money(r.refunded_amount, currency, { blank: '—' })}</td>
                      <td className={`px-4 py-2 text-end text-xs text-gray-400 ${DESK}`}>
                        {fmt.dateTime(r.refunded_at)}
                      </td>
                    </tr>
                    <MoreRow open={more.isOpen(String(r.id))} colSpan={3} items={[
                      [w('authorizedBy'), r.authorized_by_name ?? r.refunded_by_name ?? '—'],
                      [w('reason'), r.refund_reason || '—'],
                      [c('time'), fmt.dateTime(r.refunded_at)],
                    ]} />
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager paged={refundPaged} noun={w('nounRefunds')} onPage={setRefundPage} onSize={n => { setRefundPageSize(n); setRefundPage(1); }} />
          </>)}
      </div>
    </div>
  );
}

// ── Tab: Inventory ────────────────────────────────────────────────────────────
// A143: renders the existing GET /api/reports/inventory (sold / restocked /
// written-off per product) — the endpoint was live with no UI caller.
function InventoryTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData]       = useState<InventoryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: a phone shows Product, Sold, Written Off

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<InventoryReport>(`/api/reports/inventory?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [stockPage, setStockPage] = useState(1);
  const [stockPageSize, setStockPageSize] = usePageSize('swiftpos.pageSize.reports.inventory');
  useEffect(() => { setStockPage(1); }, [range.from, range.to, branchId]);
  const stockPaged = paginate(data?.summary ?? [], stockPage, stockPageSize);
  useEffect(() => { if (stockPaged.page !== stockPage) setStockPage(stockPaged.page); }, [stockPaged.page, stockPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const rows = data.summary;
  // A467: the tab's sections, from its data.
  const sheets: ReportSheet[] = rows.length === 0 ? [] : [
    kpiSheet(xl`Summary`, [['Products Moved', rows.length], ['Units Sold', rows.reduce((s, r) => s + r.sold, 0)], ['Units Written Off', rows.reduce((s, r) => s + r.written_off, 0)]]),
    { name: 'Stock Movement',
      columns: [col('name', xl`Product`), num('sold', xl`Sold`, 3), money('revenue', xl`Revenue`), num('restocked', xl`Restocked`, 3), num('written_off', xl`Written Off`, 3)],
      rows },
  ];
  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Inventory" range={range} meta={meta} sheets={sheets} /></div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KpiCard label={w('productsMoved')} value={rows.length.toString()} />
        <KpiCard label={w('unitsSold')}     value={fmt.qty(rows.reduce((s, r) => s + r.sold, 0))} />
        <KpiCard label={w('unitsWrittenOff')} value={fmt.qty(rows.reduce((s, r) => s + r.written_off, 0))} accent={rows.some(r => r.written_off > 0)} />
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{w('stockMovement')}</h3>
        </div>
        {rows.length === 0
          ? <p className="text-center text-gray-400 py-10 text-sm">{w('noStockMovement')}</p>
          : (<>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50">
                  <tr>
                    <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('product')}</th>
                    <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{w('sold')}</th>
                    <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('revenue')}</th>
                    <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('restocked')}</th>
                    <th className="text-end text-xs text-gray-400 px-4 py-2.5 font-medium">{w('writtenOff')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                  {stockPaged.items.map(r => (
                    <Fragment key={r.product_id}>
                    <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                      <td className="px-4 py-2 text-gray-700 dark:text-gray-300">{r.name}
                        <ViewMore open={more.isOpen(String(r.product_id))} onClick={() => more.toggle(String(r.product_id))} />
                      </td>
                      <td className="px-2 py-2 text-end tabular-nums text-gray-600 dark:text-gray-400">{fmt.qty(r.sold)}</td>
                      <td className={`px-2 py-2 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmt.money(r.revenue, currency, { blank: '—' })}</td>
                      <td className={`px-2 py-2 text-end tabular-nums text-green-600 dark:text-green-400 ${DESK}`}>{fmt.qty(r.restocked)}</td>
                      <td className="px-4 py-2 text-end tabular-nums text-red-600 dark:text-red-400">{fmt.qty(r.written_off)}</td>
                    </tr>
                    <MoreRow open={more.isOpen(String(r.product_id))} colSpan={3} items={[
                      [c('revenue'), fmt.money(r.revenue, currency, { blank: '—' })],
                      [w('restocked'), <span className="text-green-600 dark:text-green-400">{fmt.qty(r.restocked)}</span>],
                    ]} />
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager paged={stockPaged} noun={w('nounProducts')} onPage={setStockPage} onSize={n => { setStockPageSize(n); setStockPage(1); }} />
          </>)}
      </div>
    </div>
  );
}

// ── Tab: Exports ──────────────────────────────────────────────────────────────
// A143: one download hub for every server-side export format (they were live
// endpoints with no UI caller). Each opens /api/reports/export/<key> as xlsx for
// the current date range + branch.
/** Each format's name and line are words `exp_<key>` / `exp_<key>Desc`. */
const EXPORT_FORMATS: { key: string; label: PW; desc: PW }[] = [
  { key: 'sales',    label: 'exp_sales',    desc: 'exp_salesDesc' },
  { key: 'daily',    label: 'exp_daily',    desc: 'exp_dailyDesc' },
  { key: 'hourly',   label: 'exp_hourly',   desc: 'exp_hourlyDesc' },
  { key: 'products', label: 'exp_products', desc: 'exp_productsDesc' },
  { key: 'shifts',   label: 'exp_shifts',   desc: 'exp_shiftsDesc' },
  { key: 'pnl',      label: 'exp_pnl',      desc: 'exp_pnlDesc' },
  { key: 'expenses', label: 'exp_expenses', desc: 'exp_expensesDesc' },
  { key: 'audit',    label: 'exp_audit',    desc: 'exp_auditDesc' },
];

function ExportsTab({ range, branchId }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const { allLabel } = useBranch();   // A582
  const [busyKey, setBusyKey] = useState('');
  const [dlError, setDlError] = useState('');
  const download = async (key: string) => {
    setBusyKey(key); setDlError('');
    const p = new URLSearchParams({ from: range.from, to: range.to, format: 'xlsx' });
    if (branchId) p.set('branch_id', branchId);
    try {
      // A143: authed fetch + blob save. window.open() sent no token → 401.
      await downloadFile(`/api/reports/export/${key}?${p}`, `zaptill-${key}-${range.from}_${range.to}.xlsx`);
    } catch (e: any) {
      setDlError(e?.message ?? w('downloadFailed'));
    } finally {
      setBusyKey('');
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {branchId
          ? w('exportsIntroBranch', { period: range.from === range.to ? range.from : `${range.from} — ${range.to}` })
          : w('exportsIntroAll', { period: range.from === range.to ? range.from : `${range.from} — ${range.to}`, branches: allLabel.toLowerCase() })}
      </p>
      {dlError && <p className="text-sm text-red-500">{dlError}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {EXPORT_FORMATS.map(f => (
          <div key={f.key} className="flex items-center justify-between gap-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white">{w(f.label)}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{w(f.desc)}</p>
            </div>
            <button
              onClick={() => void download(f.key)}
              disabled={busyKey === f.key}
              className="flex-shrink-0 text-xs px-3 py-1.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors disabled:opacity-50"
            >{busyKey === f.key ? '…' : w('excelBtn')}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function TaxTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData]       = useState<TaxReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const moreB = useRowMore();   // A464: By Branch on a phone: Branch, Gross Sales, Net Sales
  const moreC = useRowMore();   // A464: By Category on a phone: Category, Gross Sales, Net Sales

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<TaxReport>(`/api/reports/tax?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  // A467: the tab's sections, from its data (By Branch only when the tab shows it).
  const taxCols = (first: ReportColumn): ReportColumn[] =>
    [first, money('grossSales', xl`Gross Sales`), money('vatAmount', xl`VAT`), money('ctlAmount', xl`CTL`), money('netSales', xl`Net Sales`)];
  const sheets: ReportSheet[] = data.summary.totalOrders === 0 && data.byCategory.length === 0 ? [] : [
    kpiSheet(xl`Summary`, [['Gross Sales', data.summary.grossSales], [`VAT ${data.rates.vatRate}%`, data.summary.vatTotal],
      [`CTL ${data.rates.ctlRate}%`, data.summary.ctlTotal], ['Net Sales', data.summary.netSales]]),
    ...(data.byBranch.length > 1 ? [{ name: 'By Branch', columns: taxCols(col('branchName', xl`Branch`)), rows: data.byBranch }] : []),
    { name: 'By Category', columns: taxCols(col('category', xl`Category`)), rows: data.byCategory },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Tax Report" range={range} meta={meta} sheets={sheets} /></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard label={w('grossSalesPlain')}               value={fmt.money(data.summary.grossSales, currency, { blank: '—' })} />
        <KpiCard label={w('vatN', { rate: data.rates.vatRate })} value={fmt.money(data.summary.vatTotal, currency, { blank: '—' })} />
        <KpiCard label={w('ctlN', { rate: data.rates.ctlRate })} value={fmt.money(data.summary.ctlTotal, currency, { blank: '—' })} />
        <KpiCard label={w('netSales')}                 value={fmt.money(data.summary.netSales, currency, { blank: '—' })} accent />
      </div>

      {data.byBranch.length > 1 && (
        <SectionCard title={w('byBranch')}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700">
                <Th>{c('branch')}</Th><Th right>{w('grossSalesPlain')}</Th><Th right className={DESK}>{w('vat')}</Th><Th right className={DESK}>{w('ctl')}</Th><Th right>{w('netSales')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {data.byBranch.map(b => (
                <Fragment key={b.branchName}>
                <tr>
                  <td className="py-2 text-gray-800 dark:text-gray-200">{b.branchName}
                    <ViewMore open={moreB.isOpen(String(b.branchName))} onClick={() => moreB.toggle(String(b.branchName))} />
                  </td>
                  <td className="py-2 text-end tabular-nums text-gray-700 dark:text-gray-300">{fmt.money(b.grossSales, currency, { blank: '—' })}</td>
                  <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(b.vatAmount, currency, { blank: '—' })}</td>
                  <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(b.ctlAmount, currency, { blank: '—' })}</td>
                  <td className="py-2 text-end tabular-nums font-medium text-gray-900 dark:text-white">{fmt.money(b.netSales, currency, { blank: '—' })}</td>
                </tr>
                <MoreRow open={moreB.isOpen(String(b.branchName))} colSpan={3} items={[
                  [w('vat'), fmt.money(b.vatAmount, currency, { blank: '—' })],
                  [w('ctl'), fmt.money(b.ctlAmount, currency, { blank: '—' })],
                ]} />
                </Fragment>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}

      <SectionCard title={w('byCategory')}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-700">
              <Th>{c('category')}</Th><Th right>{w('grossSalesPlain')}</Th><Th right className={DESK}>{w('vat')}</Th><Th right className={DESK}>{w('ctl')}</Th><Th right>{w('netSales')}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
            {data.byCategory.map(cat => (
              <Fragment key={cat.category}>
              <tr>
                <td className="py-2 text-gray-800 dark:text-gray-200">{cat.category}
                  <ViewMore open={moreC.isOpen(String(cat.category))} onClick={() => moreC.toggle(String(cat.category))} />
                </td>
                <td className="py-2 text-end tabular-nums text-gray-700 dark:text-gray-300">{fmt.money(cat.grossSales, currency, { blank: '—' })}</td>
                <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(cat.vatAmount, currency, { blank: '—' })}</td>
                <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(cat.ctlAmount, currency, { blank: '—' })}</td>
                <td className="py-2 text-end tabular-nums font-medium text-gray-900 dark:text-white">{fmt.money(cat.netSales, currency, { blank: '—' })}</td>
              </tr>
              <MoreRow open={moreC.isOpen(String(cat.category))} colSpan={3} items={[
                [w('vat'), fmt.money(cat.vatAmount, currency, { blank: '—' })],
                [w('ctl'), fmt.money(cat.ctlAmount, currency, { blank: '—' })],
              ]} />
              </Fragment>
            ))}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}

// ── Tab: Staff Performance ─────────────────────────────────────────────────────

function StaffTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const mw = useMethodWords();
  const [data, setData]       = useState<StaffReport | null>(null);
  const [showAll, setShowAll] = useState(false);            // A439
  const [openRows, setOpenRows] = useState<string[]>([]);   // A439
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const more = useRowMore();   // A464: a phone shows Cashier, Revenue and Payment methods

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<StaffReport>(`/api/reports/staff?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const total = data.staff.reduce((s, c) => s + c.revenue, 0);
  const hasMethods = data.staff.some((s) => (s.by_method ?? []).length > 0);
  const shown = (id: string) => showAll || openRows.includes(id);
  const toggleRow = (id: string) => setOpenRows((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));
  const METHOD_NAMES: Record<string, string> = { cash: 'Cash', mpesa: 'M-Pesa', card: 'Card', glovo: 'Glovo', credit: 'On account', unpaid: 'Not paid' };
  const methodName = (m: string) => METHOD_NAMES[m] ?? m.replace(/_/g, ' ').replace(/^./, (ch) => ch.toUpperCase());
  /** The method's name on screen (the Excel keeps methodName's English). */
  const methodSaid = (m: string) => (m === 'unpaid' ? w('notPaid') : mw.name(m, methodName(m)));

  // A467: the staff table, and each cashier's payment methods (shown per row or for everyone).
  const sheets: ReportSheet[] = data.staff.length === 0 ? [] : [
    { name: 'Staff Performance',
      columns: [num('n', '#', 0), col('staff_name', xl`Cashier`), num('orders', xl`Orders`, 0), money('revenue', xl`Revenue`), money('avg_order_value', xl`Avg Order`), num('pct', xl`Share %`, 1)],
      rows: data.staff.map((s, i) => ({ ...s, n: i + 1, pct: share(s.revenue, total) })) },
    ...(hasMethods ? [{ name: 'Payment Methods',
      columns: [col('cashier', xl`Cashier`), col('method', xl`Method`), money('amount', xl`Amount`), num('pct', xl`Share %`, 1)],
      rows: data.staff.flatMap(s => (s.by_method ?? []).map(m => ({ cashier: s.staff_name, method: methodName(m.method), amount: m.amount, pct: share(m.amount, s.revenue) }))) }] : []),
  ];

  return (
    <div className="space-y-4">
      {/* A439: each cashier's money by payment method — one row at a time, or everyone's. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {hasMethods && (
          <button type="button" onClick={() => { setShowAll((v) => !v); setOpenRows([]); }} data-testid="staff-methods-all"
            className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/40">
            {showAll ? w('hideMethodsAll') : w('showMethodsAll')}
          </button>
        )}
        <ExcelButton report="Staff Performance" range={range} meta={meta} sheets={sheets} />
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-700/50">
              <tr>
                <th className={`text-start text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>#</th>
                <th className="text-start text-xs text-gray-400 px-2 py-2.5 font-medium ps-4 sm:ps-2">{c('cashier')}</th>
                <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('orders')}</th>
                <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium pe-4 sm:pe-2">{c('revenue')}</th>
                <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('avgOrder')}</th>
                <th className={`text-end text-xs text-gray-400 px-4 py-2.5 font-medium ${DESK}`}>{w('share')}</th>
                {hasMethods && <th className="px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
              {data.staff.map((s, i) => (
                <Fragment key={s.staff_id}>
                <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                  <td className={`px-4 py-2.5 text-gray-300 dark:text-gray-600 text-xs tabular-nums ${DESK}`}>{i + 1}</td>
                  <td className="px-2 py-2.5 text-gray-800 dark:text-gray-200 font-medium ps-4 sm:ps-2">{s.staff_name}
                    <ViewMore open={more.isOpen(String(s.staff_id))} onClick={() => more.toggle(String(s.staff_id))} />
                  </td>
                  <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{s.orders}</td>
                  <td className="px-2 py-2.5 text-end tabular-nums font-medium text-gray-900 dark:text-white pe-4 sm:pe-2">{fmt.money(s.revenue, currency, { blank: '—' })}</td>
                  <td className={`px-2 py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.money(s.avg_order_value, currency, { blank: '—' })}</td>
                  <td className={`px-4 py-2.5 text-end ${DESK}`}>
                    <div className="flex items-center justify-end gap-1.5">
                      <div className="w-14 bg-gray-100 dark:bg-gray-700 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-teal-500 h-full rounded-full" style={{ width: `${total > 0 ? (s.revenue / total) * 100 : 0}%` }} />
                      </div>
                      <span className="text-xs text-gray-400 tabular-nums w-9 text-end">{fmt.pct(total > 0 ? (s.revenue / total) * 100 : 0)}</span>
                    </div>
                  </td>
                  {hasMethods && (
                    <td className="px-4 py-2.5 text-end">
                      {(s.by_method ?? []).length > 0 && (
                        <button type="button" onClick={() => toggleRow(s.staff_id)} disabled={showAll} data-testid="staff-methods-toggle"
                          className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline disabled:opacity-40 whitespace-nowrap">
                          {shown(s.staff_id) ? w('hideMethods') : w('paymentMethodsBtn')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
                <MoreRow open={more.isOpen(String(s.staff_id))} colSpan={hasMethods ? 3 : 2} items={[
                  ['#', i + 1],
                  [c('orders'), s.orders],
                  [w('avgOrder'), fmt.money(s.avg_order_value, currency, { blank: '—' })],
                  [w('share'), fmt.pct(total > 0 ? (s.revenue / total) * 100 : 0)],
                ]} />
                {shown(s.staff_id) && (s.by_method ?? []).length > 0 && (
                  <tr className="bg-gray-50/60 dark:bg-gray-900/30" data-testid="staff-methods-row">
                    <td className={DESK} />
                    <td colSpan={hasMethods ? 6 : 5} className="px-2 pb-3 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {(s.by_method ?? []).map((m) => (
                          <div key={m.method} className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-1.5 text-xs">
                            <span className="inline-block w-2 h-2 rounded-full" style={{ background: methodColour(m.method).dot }} />
                            <span className="text-gray-600 dark:text-gray-300">{methodSaid(m.method)}</span>
                            <span className="font-semibold tabular-nums text-gray-900 dark:text-white">{fmt.money(m.amount, currency, { blank: '—' })}</span>
                            <span className="text-gray-400 tabular-nums">{fmt.pct(s.revenue > 0 ? (m.amount / s.revenue) * 100 : 0)}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────


// ── Tab: Food Cost — Ideal vs Actual ─────────────────────────────────────────

interface FoodCostReport {
  period: { from: string; to: string };
  summary: {
    totalRevenue: number; totalIdealCost: number;
    totalActualCost: number | null; foodCostPct: number; variance: number | null;
  };
  products: {
    product_id: string; name: string; qtySold: number;
    revenue: number; idealCost: number; grossMargin: number; costPct: number;
  }[];
  ingredients: {
    ingredient_id: string; name: string; unit: string; unit_cost: number | null;
    idealQty: number; actualQty: number; variance: number; variancePct: number;
    idealCost: number; actualCost: number | null;
  }[];
}

function FoodCostTab({ range, branchId, currency, meta }: TabProps) {
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData]         = useState<FoodCostReport | null>(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const moreI = useRowMore();   // A464: Ingredient variance on a phone: Ingredient, Variance, Actual cost
  const moreP = useRowMore();   // A464: Cost per dish on a phone: Dish, Cost %, Gross margin
  const [view, setView]         = useState<'ingredients' | 'products'>('ingredients');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<FoodCostReport>(`/api/reports/food-cost?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [ingredientPage, setIngredientPage] = useState(1);
  const [ingredientPageSize, setIngredientPageSize] = usePageSize('swiftpos.pageSize.reports.foodCost.ingredients');
  useEffect(() => { setIngredientPage(1); }, [range.from, range.to, branchId]);
  const ingredientPaged = paginate(data?.ingredients ?? [], ingredientPage, ingredientPageSize);
  useEffect(() => { if (ingredientPaged.page !== ingredientPage) setIngredientPage(ingredientPaged.page); }, [ingredientPaged.page, ingredientPage]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [dishPage, setDishPage] = useState(1);
  const [dishPageSize, setDishPageSize] = usePageSize('swiftpos.pageSize.reports.foodCost.dishes');
  useEffect(() => { setDishPage(1); }, [range.from, range.to, branchId]);
  const dishPaged = paginate(data?.products ?? [], dishPage, dishPageSize);
  useEffect(() => { if (dishPaged.page !== dishPage) setDishPage(dishPaged.page); }, [dishPaged.page, dishPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const { summary, products, ingredients } = data;
  const hasActual = summary.totalActualCost !== null;

  if (products.length === 0 && ingredients.length === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-3xl mb-3">🍳</p>
        <p className="text-gray-400 text-sm mb-1">{w('noFoodCost')}</p>
        <p className="text-gray-500 text-xs">{w('noFoodCostHint')}</p>
      </div>
    );
  }

  // A467: both views (ingredient variance and cost per dish) — the tab shows each behind its toggle.
  const sheets: ReportSheet[] = [
    kpiSheet(xl`Summary`, [['Revenue', summary.totalRevenue], ['Ideal food cost', summary.totalIdealCost],
      ['Actual food cost', summary.totalActualCost], ['Variance vs ideal', summary.variance], ['Food cost %', summary.foodCostPct]]),
    { name: 'Ingredient variance',
      columns: [col('name', xl`Ingredient`), col('unit', xl`Unit`), money('unit_cost', xl`Unit cost`), num('idealQty', xl`Ideal qty`, 3), num('actualQty', xl`Actual qty`, 3),
        num('variance', xl`Variance`, 3), num('variancePct', xl`Variance %`, 1), money('idealCost', xl`Ideal cost`), money('actualCost', xl`Actual cost`)],
      // No stock movement yet: the tab shows a dash for actual qty / variance — so does the sheet.
      rows: ingredients.map(i => i.actualCost === null ? { ...i, actualQty: null, variance: null, variancePct: null } : i) },
    { name: 'Cost per dish',
      columns: [col('name', xl`Dish`), num('qtySold', xl`Qty sold`, 3), money('revenue', xl`Revenue`), money('idealCost', xl`Ideal cost`), num('costPct', xl`Cost %`, 1), num('grossMargin', xl`Gross margin %`, 1)],
      rows: products },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Food Cost" range={range} meta={meta} sheets={sheets} /></div>
      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard label={c('revenue')}         value={fmt.money(summary.totalRevenue, currency, { blank: '—' })} />
        <KpiCard label={w('idealFoodCost')} value={fmt.money(summary.totalIdealCost, currency, { blank: '—' })}
          sub={w('pctOfRevenue', { pct: fmt.pct(summary.foodCostPct) })} />
        {hasActual ? (
          <KpiCard label={w('actualFoodCost')} value={fmt.money(summary.totalActualCost!, currency, { blank: '—' })}
            sub={summary.variance! > 0 ? w('overIdeal', { amount: fmt.money(summary.variance!, currency, { blank: '—' }) }) : w('vsIdeal', { amount: fmt.money(summary.variance!, currency, { blank: '—' }) })}
            accent={summary.variance! > 0} />
        ) : (
          <KpiCard label={w('actualFoodCost')} value="—"
            sub={w('noMovementsYet')} />
        )}
        <KpiCard label={w('foodCostPct')}     value={fmt.pct(summary.foodCostPct)}
          sub={summary.foodCostPct > 35 ? w('aboveTarget') : w('withinTarget')} />
      </div>

      {/* Food cost % visual gauge */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{w('gauge')}</h3>
          <span className={`text-sm font-bold ${summary.foodCostPct > 35 ? 'text-red-500' : summary.foodCostPct > 28 ? 'text-amber-500' : 'text-green-600'}`}>
            {fmt.pct(summary.foodCostPct)}
          </span>
        </div>
        <div className="relative h-4 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
          {/* Zones */}
          <div className="absolute inset-0 flex">
            <div className="h-full bg-green-100 dark:bg-green-900/30" style={{ width: '28%' }} />
            <div className="h-full bg-amber-100 dark:bg-amber-900/30" style={{ width: '7%' }} />
            <div className="h-full bg-red-100 dark:bg-red-900/20 flex-1" />
          </div>
          {/* Bar */}
          <div className="absolute inset-0 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${summary.foodCostPct > 35 ? 'bg-red-500' : summary.foodCostPct > 28 ? 'bg-amber-500' : 'bg-green-500'}`}
              style={{ width: `${Math.min(100, summary.foodCostPct)}%` }}
            />
          </div>
          {/* 28% marker */}
          <div className="absolute top-0 bottom-0" style={{ left: '28%', borderLeft: '2px dashed rgba(0,0,0,0.2)' }} />
          {/* 35% marker */}
          <div className="absolute top-0 bottom-0" style={{ left: '35%', borderLeft: '2px dashed rgba(0,0,0,0.2)' }} />
        </div>
        <div className="flex justify-between text-[10px] text-gray-400 mt-1">
          <span>0%</span>
          <span className="text-green-600">{w('gaugeGood')}</span>
          <span className="text-amber-500">{w('gaugeTarget')}</span>
          <span className="text-red-500 ms-auto">{w('gaugeHigh')}</span>
        </div>
      </div>

      {/* View toggle */}
      <div className="flex gap-1 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg w-fit">
        {(['ingredients', 'products'] as const).map(v => (
          <button key={v} onClick={() => setView(v)}
            className={`text-xs px-4 py-1.5 rounded-md transition-colors capitalize ${view === v ? 'bg-white dark:bg-gray-600 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
            {v === 'ingredients' ? w('ingredientVariance') : w('costPerDish')}
          </button>
        ))}
      </div>

      {/* Ingredient variance table */}
      {view === 'ingredients' && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-700/50">
                <tr>
                  <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('ingredient')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('idealQty')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('actualQty')}</th>
                  <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{w('variance')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('idealCost')}</th>
                  <th className="text-end text-xs text-gray-400 px-4 py-2.5 font-medium">{w('actualCost')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {ingredientPaged.items.map(ing => {
                  const over    = ing.variance > 0;
                  const noData  = ing.actualCost === null;
                  return (
                    <Fragment key={ing.ingredient_id}>
                    <tr className={over && !noData ? 'bg-red-50/40 dark:bg-red-900/10' : ''}>
                      <td className="px-4 py-2.5">
                        <p className="text-gray-800 dark:text-gray-200 font-medium">{ing.name}</p>
                        <p className="text-gray-400 text-xs">{ing.unit}{ing.unit_cost ? ` · ${fmt.money(ing.unit_cost, currency, { blank: '—' })}/${ing.unit}` : ''}</p>
                        <ViewMore open={moreI.isOpen(String(ing.ingredient_id))} onClick={() => moreI.toggle(String(ing.ingredient_id))} />
                      </td>
                      <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>
                        {fmt.qty(ing.idealQty)} {ing.unit}
                      </td>
                      <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>
                        {noData ? <span className="text-gray-300 dark:text-gray-600">—</span> : `${fmt.qty(ing.actualQty)} ${ing.unit}`}
                      </td>
                      <td className="px-2 py-2.5 text-end tabular-nums font-medium">
                        {noData ? <span className="text-gray-300 dark:text-gray-600">—</span> : (
                          <span className={over ? 'text-red-500' : ing.variance < 0 ? 'text-green-600' : 'text-gray-500'}>
                            {over ? '+' : ''}{fmt.qty(ing.variance)} {ing.unit}
                            <span className="text-xs font-normal ms-1">({over ? '+' : ''}{ing.variancePct}%)</span>
                          </span>
                        )}
                      </td>
                      <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>
                        {fmt.money(ing.idealCost, currency, { blank: '—' })}
                      </td>
                      <td className="px-4 py-2.5 text-end tabular-nums font-medium">
                        {noData ? <span className="text-gray-300 dark:text-gray-600">—</span> : (
                          <span className={over ? 'text-red-500' : 'text-gray-700 dark:text-gray-300'}>
                            {fmt.money(ing.actualCost!, currency, { blank: '—' })}
                          </span>
                        )}
                      </td>
                    </tr>
                    <MoreRow open={moreI.isOpen(String(ing.ingredient_id))} colSpan={3} items={[
                      [w('idealQty'), `${fmt.qty(ing.idealQty)} ${ing.unit}`],
                      [w('actualQty'), noData ? '—' : `${fmt.qty(ing.actualQty)} ${ing.unit}`],
                      [w('idealCost'), fmt.money(ing.idealCost, currency, { blank: '—' })],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager paged={ingredientPaged} noun={w('nounIngredients')} onPage={setIngredientPage} onSize={n => { setIngredientPageSize(n); setIngredientPage(1); }} />
          {!hasActual && (
            <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-700 bg-amber-50/50 dark:bg-amber-900/10">
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {w('actualLater')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Cost per dish table */}
      {view === 'products' && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-700/50">
                <tr>
                  <th className="text-start text-xs text-gray-400 px-4 py-2.5 font-medium">{w('dish')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('qtySold')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('revenue')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('idealCost')}</th>
                  <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{w('costPct')}</th>
                  <th className="text-end text-xs text-gray-400 px-4 py-2.5 font-medium">{w('grossMargin')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {dishPaged.items.map(p => (
                  <Fragment key={p.product_id}>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-gray-200">{p.name}
                      <ViewMore open={moreP.isOpen(String(p.product_id))} onClick={() => moreP.toggle(String(p.product_id))} />
                    </td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmt.qty(p.qtySold)}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-700 dark:text-gray-300 ${DESK}`}>{fmt.money(p.revenue, currency, { blank: '—' })}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmt.money(p.idealCost, currency, { blank: '—' })}</td>
                    <td className="px-2 py-2.5 text-end tabular-nums">
                      <span className={`font-medium ${p.costPct > 35 ? 'text-red-500' : p.costPct > 28 ? 'text-amber-500' : 'text-green-600'}`}>
                        {fmt.pct(p.costPct)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-end tabular-nums font-medium">
                      <span className={p.grossMargin >= 60 ? 'text-green-600' : p.grossMargin >= 40 ? 'text-amber-500' : 'text-red-500'}>
                        {fmt.pct(p.grossMargin)}
                      </span>
                    </td>
                  </tr>
                  <MoreRow open={moreP.isOpen(String(p.product_id))} colSpan={3} items={[
                    [w('qtySold'), fmt.qty(p.qtySold)],
                    [c('revenue'), fmt.money(p.revenue, currency, { blank: '—' })],
                    [w('idealCost'), fmt.money(p.idealCost, currency, { blank: '—' })],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <Pager paged={dishPaged} noun={w('nounDishes')} onPage={setDishPage} onSize={n => { setDishPageSize(n); setDishPage(1); }} />
        </div>
      )}
    </div>
  );
}


// ── Tab: SPLH & Labour Cost ───────────────────────────────────────────────────

interface SplhReport {
  period: { from: string; to: string };
  summary: {
    totalRevenue: number; totalHours: number; splh: number;
    totalLabour: number | null; labourCostPct: number | null;
  };
  shifts: {
    shift_id: string; cashier_name: string; branch_name: string;
    opened_at: string; closed_at: string; hours: number; revenue: number;
    splh: number; hourly_rate: number | null; labour_cost: number | null; labour_pct: number | null;
  }[];
  staff: {
    cashier_id: string; name: string; shifts: number;
    totalHours: number; totalRevenue: number; splh: number;
    totalLabour: number | null; labour_pct: number | null;
  }[];
}

function SplhTab({ range, branchId, currency, meta }: TabProps) {
  const [data, setData]       = useState<SplhReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const moreS = useRowMore();   // A464: By staff member on a phone: Staff, SPLH, Labour %
  const moreL = useRowMore();   // A464: Shift log on a phone: Cashier, SPLH, Labour %
  const [view, setView]       = useState<'staff' | 'shifts'>('staff');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<SplhReport>(`/api/reports/splh?${p}`));
    } catch (e: any) { setError(e.message ?? w('failed')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [shiftPage, setShiftPage] = useState(1);
  const [shiftPageSize, setShiftPageSize] = usePageSize('swiftpos.pageSize.reports.splh.shifts');
  useEffect(() => { setShiftPage(1); }, [range.from, range.to, branchId]);
  const shiftPaged = paginate(data?.shifts ?? [], shiftPage, shiftPageSize);
  useEffect(() => { if (shiftPaged.page !== shiftPage) setShiftPage(shiftPaged.page); }, [shiftPaged.page, shiftPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const { summary, staff, shifts } = data;

  const splhColor = (v: number) =>
    v >= 2000 ? 'text-green-600' : v >= 1000 ? 'text-amber-500' : 'text-red-500';

  const labourColor = (v: number | null) =>
    v === null ? 'text-gray-400' : v <= 25 ? 'text-green-600' : v <= 35 ? 'text-amber-500' : 'text-red-500';

  function fmtHours(h: number) {
    const hrs  = Math.floor(h);
    const mins = Math.round((h - hrs) * 60);
    return mins > 0 ? w('hm', { h: hrs, m: mins }) : w('h', { h: hrs });
  }

  function fmtShiftTime(iso: string) {
    return new Date(iso).toLocaleString('en-KE', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  if (summary.totalHours === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-3xl mb-3">⏱️</p>
        <p className="text-gray-400 text-sm mb-1">{w('noShifts')}</p>
        <p className="text-gray-500 text-xs">{w('noShiftsHint')}</p>
      </div>
    );
  }

  // A467: both views (by staff member and the shift log); hours as a number of hours, not "3h 20m".
  const sheets: ReportSheet[] = [
    kpiSheet(xl`Summary`, [['Revenue', summary.totalRevenue], ['Hours worked', summary.totalHours], ['SPLH', summary.splh],
      ['Labour cost', summary.totalLabour], ['Labour cost %', summary.labourCostPct]]),
    { name: 'By staff member',
      columns: [col('name', xl`Staff`), num('shifts', xl`Shifts`, 0), num('totalHours', xl`Hours`), money('totalRevenue', xl`Revenue`), money('splh', xl`SPLH`),
        money('totalLabour', xl`Labour cost`), num('labour_pct', xl`Labour %`, 1)],
      rows: staff },
    { name: 'Shift log',
      columns: [col('cashier_name', xl`Cashier`), col('branch_name', xl`Branch`), col('opened', xl`Opened`), num('hours', xl`Hours`), money('revenue', xl`Revenue`),
        money('splh', xl`SPLH`), num('labour_pct', xl`Labour %`, 1)],
      rows: shifts.map(s => ({ ...s, opened: localStamp(s.opened_at) })) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="SPLH & Labour" range={range} meta={meta} sheets={sheets} /></div>
      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <KpiCard label={c('revenue')}       value={fmt.money(summary.totalRevenue, currency, { blank: '—' })} />
        <KpiCard label={w('hoursWorked')}  value={fmtHours(summary.totalHours)} />
        <KpiCard label={w('splh')}          value={fmt.money(summary.splh, currency, { blank: '—' })}
          sub={w('splhSub')} accent />
        <KpiCard label={w('labourCost')}
          value={summary.totalLabour !== null ? fmt.money(summary.totalLabour, currency, { blank: '—' }) : '—'}
          sub={summary.labourCostPct !== null ? w('pctOfRevenue', { pct: fmt.pct(summary.labourCostPct) }) : w('setRates')} />
        <KpiCard label={w('labourCostPct')}
          value={summary.labourCostPct !== null ? fmt.pct(summary.labourCostPct) : '—'}
          sub={summary.labourCostPct !== null
            ? (summary.labourCostPct <= 25 ? w('withinTarget') : w('above25'))
            : w('needsRates')} />
      </div>

      {/* SPLH gauge */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{w('splhGauge')}</h3>
          <span className={`text-sm font-bold tabular-nums ${splhColor(summary.splh)}`}>
            <span dir="ltr">{w('perHour', { amount: fmt.money(summary.splh, currency, { blank: '—' }) })}</span>
          </span>
        </div>
        <div className="relative h-3 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
          <div className="absolute inset-0 flex">
            <div className="h-full bg-red-100   dark:bg-red-900/20"   style={{ width: '33%' }} />
            <div className="h-full bg-amber-100 dark:bg-amber-900/20" style={{ width: '22%' }} />
            <div className="h-full bg-green-100 dark:bg-green-900/20 flex-1" />
          </div>
          <div className="absolute inset-0 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all ${splhColor(summary.splh).replace('text-', 'bg-')}`}
              style={{ width: `${Math.min(100, (summary.splh / 3000) * 100)}%` }} />
          </div>
          <div className="absolute top-0 bottom-0" style={{ left: '33%', borderLeft: '2px dashed rgba(0,0,0,0.15)' }} />
          <div className="absolute top-0 bottom-0" style={{ left: '55%', borderLeft: '2px dashed rgba(0,0,0,0.15)' }} />
        </div>
        <div className="flex flex-wrap text-[10px] text-gray-400 mt-1 gap-4">
          <span className="text-red-500">{w('low')}</span>
          <span className="text-amber-500 ms-auto">{w('perHourAvg', { amount: fmt.money(1000, currency) })}</span>
          <span className="text-green-600">{w('perHourGood', { amount: fmt.money(2000, currency) })}</span>
        </div>
      </div>

      {/* View toggle */}
      <div className="flex gap-1 bg-gray-100 dark:bg-gray-700 p-1 rounded-lg w-fit">
        {(['staff', 'shifts'] as const).map(v => (
          <button key={v} onClick={() => setView(v)}
            className={`text-xs px-4 py-1.5 rounded-md transition-colors capitalize ${view === v ? 'bg-white dark:bg-gray-600 shadow-sm text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
            {v === 'staff' ? w('byStaffMember') : w('shiftLog')}
          </button>
        ))}
      </div>

      {/* Staff rollup table */}
      {view === 'staff' && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-700/50">
                <tr>
                  <th className="text-start   text-xs text-gray-400 px-4 py-2.5 font-medium">{c('staff')}</th>
                  <th className={`text-end  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('shifts')}</th>
                  <th className={`text-end  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('hours')}</th>
                  <th className={`text-end  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('revenue')}</th>
                  <th className="text-end  text-xs text-gray-400 px-2 py-2.5 font-medium">{w('splh')}</th>
                  <th className={`text-end  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('labourCost')}</th>
                  <th className="text-end  text-xs text-gray-400 px-4 py-2.5 font-medium">{w('labourPct')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {staff.map(s => (
                  <Fragment key={s.cashier_id}>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-gray-200">{s.name}
                      <ViewMore open={moreS.isOpen(String(s.cashier_id))} onClick={() => moreS.toggle(String(s.cashier_id))} />
                    </td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>{s.shifts}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmtHours(s.totalHours)}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-700 dark:text-gray-300 ${DESK}`}>{fmt.money(s.totalRevenue, currency, { blank: '—' })}</td>
                    <td className="px-2 py-2.5 text-end tabular-nums font-bold">
                      <span className={splhColor(s.splh)}>{fmt.money(s.splh, currency, { blank: '—' })}</span>
                    </td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>
                      {s.totalLabour !== null ? fmt.money(s.totalLabour, currency, { blank: '—' }) : <span className="text-gray-300 dark:text-gray-600">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-end tabular-nums font-semibold">
                      {s.labour_pct !== null
                        ? <span className={labourColor(s.labour_pct)}>{fmt.pct(s.labour_pct)}</span>
                        : <span className="text-gray-300 dark:text-gray-600 text-xs font-normal">{w('noRate')}</span>}
                    </td>
                  </tr>
                  <MoreRow open={moreS.isOpen(String(s.cashier_id))} colSpan={3} items={[
                    [w('shifts'), s.shifts],
                    [w('hours'), fmtHours(s.totalHours)],
                    [c('revenue'), fmt.money(s.totalRevenue, currency, { blank: '—' })],
                    [w('labourCost'), s.totalLabour !== null ? fmt.money(s.totalLabour, currency, { blank: '—' }) : '—'],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {staff.some(s => s.labour_pct === null) && (
            <div className="px-4 py-2.5 border-t border-gray-100 dark:border-gray-700 bg-amber-50/50 dark:bg-amber-900/10">
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {w('ratesHint')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Shift log */}
      {view === 'shifts' && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-700/50">
                <tr>
                  <th className="text-start  text-xs text-gray-400 px-4 py-2.5 font-medium">{c('cashier')}</th>
                  <th className={`text-start  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('branch')}</th>
                  <th className={`text-start  text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('opened')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{w('hours')}</th>
                  <th className={`text-end text-xs text-gray-400 px-2 py-2.5 font-medium ${DESK}`}>{c('revenue')}</th>
                  <th className="text-end text-xs text-gray-400 px-2 py-2.5 font-medium">{w('splh')}</th>
                  <th className="text-end text-xs text-gray-400 px-4 py-2.5 font-medium">{w('labourPct')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {shiftPaged.items.map(s => (
                  <Fragment key={s.shift_id}>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-gray-200">{s.cashier_name}
                      <ViewMore open={moreL.isOpen(String(s.shift_id))} onClick={() => moreL.toggle(String(s.shift_id))} />
                    </td>
                    <td className={`px-2 py-2.5 text-gray-500 dark:text-gray-400 text-xs ${DESK}`}>{s.branch_name}</td>
                    <td className={`px-2 py-2.5 text-gray-500 dark:text-gray-400 text-xs ${DESK}`}>{fmtShiftTime(s.opened_at)}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-400 ${DESK}`}>{fmtHours(s.hours)}</td>
                    <td className={`px-2 py-2.5 text-end tabular-nums text-gray-700 dark:text-gray-300 ${DESK}`}>{fmt.money(s.revenue, currency, { blank: '—' })}</td>
                    <td className="px-2 py-2.5 text-end tabular-nums font-bold">
                      <span className={splhColor(s.splh)}>{fmt.money(s.splh, currency, { blank: '—' })}</span>
                    </td>
                    <td className="px-4 py-2.5 text-end tabular-nums">
                      {s.labour_pct !== null
                        ? <span className={`font-semibold ${labourColor(s.labour_pct)}`}>{fmt.pct(s.labour_pct)}</span>
                        : <span className="text-gray-300 dark:text-gray-600 text-xs">—</span>}
                    </td>
                  </tr>
                  <MoreRow open={moreL.isOpen(String(s.shift_id))} colSpan={3} items={[
                    [c('branch'), s.branch_name],
                    [w('opened'), fmtShiftTime(s.opened_at)],
                    [w('hours'), fmtHours(s.hours)],
                    [c('revenue'), fmt.money(s.revenue, currency, { blank: '—' })],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <Pager paged={shiftPaged} noun={w('nounShifts')} onPage={setShiftPage} onSize={n => { setShiftPageSize(n); setShiftPage(1); }} />
        </div>
      )}
    </div>
  );
}

// ── Placeholder tabs ──────────────────────────────────────────────────────────
// These tabs are listed in TAB_LIST and referenced in the switch below, but were
// never implemented in this file. They render a notice instead of crashing.
// Replace the body with a real report (see MasterTab/FoodCostTab for the pattern).
function ComingSoonTab({ title }: { title: string }) {
  const w = useWords(REPORTS_PAGE_WORDS);
  return (
    <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center">
      <p className="text-base font-medium text-gray-700 dark:text-gray-200">{title}</p>
      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{w('notAvailable')}</p>
    </div>
  );
}
// ── Tab: Menu Matrix (menu engineering) ───────────────────────────────────────
// Kasavana-Smith classification. Two axes:
//   Popularity   = units sold. "High" when an item's share of units ≥ 70% of an
//                  even split (the standard 70% rule): qty ≥ 0.70 × totalQty / N.
//   Profitability = unit contribution margin in money = (revenue − cost) / qty.
//                  "High" when ≥ the average unit CM across classifiable items.
// Items with no cost price can't have a margin, so they're set aside (not fed
// into the average, which they'd distort) with a prompt to set cost. (A78.)
type MatrixItem = ProductV2Report['products'][number] & { unitCM: number };

function MatrixQuad({ title, tag, items, tone, action, currency, resetKey }: {
  title: string; tag: string; items: MatrixItem[]; action: string;
  tone: 'green' | 'amber' | 'blue' | 'red';
  currency: string;
  /** The period and branch: a new one → page 1. */
  resetKey: string;
}) {
  // A475: a big menu puts hundreds of items in one quadrant — each quadrant in pages (25 / 50 / 100, remembered in this
  // browser). The count beside the title and the Excel sheet are every item.
  const w = useWords(REPORTS_PAGE_WORDS);
  const [quadPage, setQuadPage] = useState(1);
  const [quadPageSize, setQuadPageSize] = usePageSize('swiftpos.pageSize.reports.matrix');
  useEffect(() => { setQuadPage(1); }, [resetKey]);
  const quadPaged = paginate(items, quadPage, quadPageSize);
  useEffect(() => { if (quadPaged.page !== quadPage) setQuadPage(quadPaged.page); }, [quadPaged.page, quadPage]);
  const ring = {
    green: 'border-green-500/40 bg-green-500/5',
    amber: 'border-amber-500/40 bg-amber-500/5',
    blue:  'border-blue-500/40 bg-blue-500/5',
    red:   'border-red-500/40 bg-red-500/5',
  }[tone];
  const dot = { green: 'bg-green-500', amber: 'bg-amber-500', blue: 'bg-blue-500', red: 'bg-red-500' }[tone];
  return (
    <div className={`rounded-xl border p-4 ${ring}`}>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{title}</h3>
        </div>
        <span className="text-xs text-gray-400 tabular-nums">{items.length}</span>
      </div>
      <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3">{tag} · {action}</p>
      {items.length === 0
        ? <p className="text-xs text-gray-400 dark:text-gray-600">{w('noItems')}</p>
        : (
          <ul className="space-y-1.5">
            {quadPaged.items.map(p => (
              <li key={p.product_id} className="flex items-center justify-between text-sm">
                <span className="text-gray-700 dark:text-gray-200 truncate pe-2">{p.name}</span>
                <span className="text-xs text-gray-400 tabular-nums whitespace-nowrap">
                  {w('soldEach', { qty: fmt.qty(p.qty), amount: fmt.money(p.unitCM, currency, { blank: '—' }) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      {items.length > 0 && (
        <Pager paged={quadPaged} noun={w('nounItems')} onPage={setQuadPage} onSize={n => { setQuadPageSize(n); setQuadPage(1); }} />
      )}
    </div>
  );
}

function MatrixTab({ range, branchId, currency, meta, type }: TabProps) {
  const aw = analyticsWords(type);   // A575: "Menu engineering matrix" (food) / "Product performance matrix" (shop) — the Excel's English
  const said = useAnalyticsWords(type);   // the same words in the page's language, for the screen
  const w = useWords(REPORTS_PAGE_WORDS);
  const [data, setData]       = useState<ProductV2Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<ProductV2Report>(`/api/reports/products-v2?${p}`));
    } catch (e: any) { setError(e.message ?? w('failedToLoad')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  type Item = MatrixItem;
  const needsCost = data.products.filter(p => p.total_cost == null || p.cost_price == null);
  const classifiable: Item[] = data.products
    .filter(p => p.total_cost != null && p.qty > 0 && p.revenue > 0)
    .map(p => ({ ...p, unitCM: (p.revenue - (p.total_cost as number)) / p.qty }));

  const N = classifiable.length;
  const totalQty = classifiable.reduce((s, p) => s + p.qty, 0);
  const popThreshold = N > 0 ? 0.70 * (totalQty / N) : 0;
  const avgUnitCM = N > 0 ? classifiable.reduce((s, p) => s + p.unitCM, 0) / N : 0;

  const stars:      Item[] = [];
  const plowhorses: Item[] = [];
  const puzzles:    Item[] = [];
  const dogs:       Item[] = [];
  for (const p of classifiable) {
    const highPop    = p.qty >= popThreshold;
    const highProfit = p.unitCM >= avgUnitCM;
    (highPop ? (highProfit ? stars : plowhorses) : (highProfit ? puzzles : dogs)).push(p);
  }
  const byQty = (a: Item, b: Item) => b.qty - a.qty;
  [stars, plowhorses, puzzles, dogs].forEach(g => g.sort(byQty));

  // A467: the four quadrants as one table (Class column), the thresholds, and the items with no cost price.
  const quadRows = ([['Star', stars], ['Puzzle', puzzles], ['Plowhorse', plowhorses], ['Dog', dogs]] as [string, Item[]][])
    .flatMap(([cls, items]) => items.map(p => ({ cls, name: p.name, qty: p.qty, unitCM: p.unitCM })));
  const sheets: ReportSheet[] = data.products.length === 0 ? [] : [
    kpiSheet(xl`Thresholds`, [['Popular at or above (units)', popThreshold], ['Profitable at or above (margin per unit)', avgUnitCM], ['Items classified', N], ['Not classified (no cost price)', needsCost.length]]),
    { name: aw.matrix, columns: [col('cls', xl`Class`), col('name', xl`Item`), num('qty', xl`Units sold`, 3), money('unitCM', xl`Margin per unit`)], rows: quadRows },
    { name: 'Not classified', columns: [col('name', xl`Item`)], rows: needsCost.map(p => ({ name: p.name })) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">{said.matrix}</h2>
          <p className="text-xs text-gray-400 mt-0.5" dir="ltr">{range.from} — {range.to}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[11px] text-gray-400">
            {w('thresholds', { units: popThreshold.toFixed(1), amount: fmt.money(avgUnitCM, currency, { blank: '—' }) })}
          </p>
          <ExcelButton report={aw.matrix} range={range} meta={meta} sheets={sheets} />
        </div>
      </div>

      {N === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-8 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-300">{w('noneClassified')}</p>
          <p className="text-xs text-gray-400 mt-1">{w('setCostHint')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <MatrixQuad currency={currency} resetKey={`${range.from}|${range.to}|${branchId ?? ''}`} title={w('stars')}      tag={w('tagStars')} tone="green" action={w('actStars')} items={stars} />
          <MatrixQuad currency={currency} resetKey={`${range.from}|${range.to}|${branchId ?? ''}`} title={w('puzzles')}    tag={w('tagPuzzles')} tone="blue" action={w('actPuzzles')} items={puzzles} />
          <MatrixQuad currency={currency} resetKey={`${range.from}|${range.to}|${branchId ?? ''}`} title={w('plowhorses')} tag={w('tagPlowhorses')} tone="amber" action={w('actPlowhorses')} items={plowhorses} />
          <MatrixQuad currency={currency} resetKey={`${range.from}|${range.to}|${branchId ?? ''}`} title={w('dogs')}       tag={w('tagDogs')} tone="red" action={w('actDogs')} items={dogs} />
        </div>
      )}

      {needsCost.length > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
            {w('notClassified', { count: needsCost.length })}
          </p>
          <p className="text-[11px] text-gray-400 mb-3">{w('addCostHint')}</p>
          <div className="flex flex-wrap gap-1.5">
            {needsCost.slice(0, 40).map(p => (
              <span key={p.product_id} className="text-xs px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                {p.name}
              </span>
            ))}
            {needsCost.length > 40 && <span className="text-xs text-gray-400 self-center">{w('nMore', { count: needsCost.length - 40 })}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
function FuelSalesTab({ range, branchId, currency, meta }: TabProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const moreP = useRowMore();   // A464: Pump Monitor on a phone: Pump, Sold (L), Revenue
  const moreG = useRowMore();   // A464: By Fuel Grade on a phone: Grade, Litres Sold, Revenue
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<any>(`/api/reports/fuel-sales?${p}`));
    } catch (e: any) { setError(e.message ?? w('failedToLoad')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const { summary, grades, pumps, hourlySeries } = data;
  const peakHour = (hourlySeries as any[]).reduce((best: any, h: any) => (!best || h.litres > best.litres) ? h : best, null);

  // A467: the tab's sections, from its data — litres to 2 dp, the pump table's Total row included.
  const pumpRows = (pumps as any[]).map((p: any) => ({
    pump: p.pump_name, grade: p.product_name ?? '', price: p.price_per_litre || null, capacity: p.capacity_litres,
    opening: p.current_level != null ? Number(p.current_level) + Number(p.litres) : null, litres: p.litres, remaining: p.current_level,
    level: p.capacity_litres && p.current_level != null ? Math.min(100, Math.round((p.current_level / p.capacity_litres) * 100)) : null,
    revenue: p.revenue, transactions: p.transactions, avg: p.transactions > 0 ? p.litres / p.transactions : null,
  }));
  const sheets: ReportSheet[] = (pumps as any[]).length === 0 && (grades as any[]).length === 0 ? [] : [
    kpiSheet(xl`Summary`, [['Revenue', summary.totalRevenue], ['Total Litres Sold', summary.totalLitres], ['Transactions', summary.totalTransactions]]),
    { name: 'Pump Monitor',
      columns: [col('pump', xl`Pump`), col('grade', xl`Grade`), money('price', xl`Price/L`), num('capacity', xl`Capacity (L)`, 0), num('opening', xl`Opening Stock (L)`),
        num('litres', xl`Sold (L)`), num('remaining', xl`Remaining (L)`), num('level', xl`Level %`, 0), money('revenue', xl`Revenue`), num('transactions', xl`Transactions`, 0), num('avg', xl`Avg L/Tx`)],
      rows: pumpRows.length ? [...pumpRows, { pump: 'Total', litres: summary.totalLitres, revenue: summary.totalRevenue, transactions: summary.totalTransactions }] : [] },
    { name: 'By Fuel Grade',
      columns: [col('name', xl`Grade`), num('litres', xl`Litres Sold`), money('revenue', xl`Revenue`), num('transactions', xl`Transactions`, 0), money('perLitre', xl`Revenue/L`)],
      rows: (grades as any[]).map((g: any) => ({ ...g, perLitre: g.litres > 0 ? g.revenue / g.litres : null })) },
    { name: 'Hourly Sales Pattern', columns: [num('hour', xl`Hour`, 0), num('litres', xl`Litres`), money('revenue', xl`Revenue`)], rows: hourlySeries as any[] },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Fuel Sales" range={range} meta={meta} sheets={sheets} /></div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label={c('revenue')} value={fmt.money(summary.totalRevenue, currency)} accent />
        <KpiCard label={w('totalLitres')} value={fmt.litres(summary.totalLitres, 2, '—')} />
        <KpiCard label={w('transactions')} value={String(summary.totalTransactions)}
          sub={summary.totalTransactions > 0 ? w('avgPerTx', { litres: fmt.litres(summary.totalLitres / summary.totalTransactions, 2, '—') }) : undefined} />
      </div>

      <SectionCard title={w('pumpMonitor')}>
        {pumps.length === 0
          ? <p className="text-sm text-gray-500">{w('noPumps')}</p>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    <Th>{w('pump')}</Th><Th className={DESK}>{w('grade')}</Th><Th right className={DESK}>{w('pricePerL')}</Th><Th right className={DESK}>{w('capacity')}</Th>
                    <Th right className={DESK}>{w('openingStock')}</Th><Th right>{w('soldL')}</Th><Th right className={DESK}>{w('remaining')}</Th>
                    <Th right>{c('revenue')}</Th><Th right className={DESK}>{w('transactions')}</Th><Th right className={DESK}>{w('avgLTx')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {(pumps as any[]).map((p: any) => {
                    const opening = p.current_level != null ? p.current_level + p.litres : null;
                    const pct = p.capacity_litres && p.current_level != null
                      ? Math.min(100, Math.round((p.current_level / p.capacity_litres) * 100)) : null;
                    return (
                      <Fragment key={p.pump_id}>
                      <tr>
                        <td className="py-2.5 font-semibold text-gray-900 dark:text-white whitespace-nowrap">{p.pump_name}
                          <ViewMore open={moreP.isOpen(String(p.pump_id))} onClick={() => moreP.toggle(String(p.pump_id))} />
                        </td>
                        <td className={`py-2.5 text-gray-500 ${DESK}`}>{p.product_name ?? '—'}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>
                          {p.price_per_litre ? fmt.money(p.price_per_litre, currency) : '—'}
                        </td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.litres(p.capacity_litres, 0, '—')}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-300 ${DESK}`}>{fmt.litres(opening, 2, '—')}</td>
                        <td className="py-2.5 text-end tabular-nums font-semibold text-amber-600 dark:text-amber-400">{fmt.litres(p.litres, 2, '—')}</td>
                        <td className={`py-2.5 text-end tabular-nums ${DESK}`}>
                          <span className={`font-semibold ${p.current_level != null && p.current_level < 1000 ? 'text-red-500' : 'text-green-600 dark:text-green-400'}`}>
                            {fmt.litres(p.current_level, 2, '—')}{pct != null ? ` (${pct}%)` : ''}
                          </span>
                        </td>
                        <td className="py-2.5 text-end tabular-nums font-medium text-gray-900 dark:text-white">{fmt.money(p.revenue, currency)}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>{p.transactions}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>
                          {p.transactions > 0 ? fmt.litres(p.litres / p.transactions, 2, '—') : '—'}
                        </td>
                      </tr>
                      <MoreRow open={moreP.isOpen(String(p.pump_id))} colSpan={3} items={[
                        [w('grade'), p.product_name ?? '—'],
                        [w('pricePerL'), p.price_per_litre ? fmt.money(p.price_per_litre, currency) : '—'],
                        [w('capacity'), fmt.litres(p.capacity_litres, 0, '—')],
                        [w('openingStock'), fmt.litres(opening, 2, '—')],
                        [w('remaining'), <span className={`font-semibold ${p.current_level != null && p.current_level < 1000 ? 'text-red-500' : 'text-green-600 dark:text-green-400'}`}>
                            {fmt.litres(p.current_level, 2, '—')}{pct != null ? ` (${pct}%)` : ''}
                          </span>],
                        [w('transactions'), p.transactions],
                        [w('avgLTx'), p.transactions > 0 ? fmt.litres(p.litres / p.transactions, 2, '—') : '—'],
                      ]} />
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 dark:border-gray-700 font-semibold">
                    <td colSpan={5} className={`py-2 text-xs text-gray-600 dark:text-gray-400 ${DESK}`}>{w('totalRow')}</td>
                    <td className="sm:hidden py-2 text-xs text-gray-600 dark:text-gray-400">{w('totalRow')}</td>
                    <td className="py-2 text-end tabular-nums text-xs text-amber-600 dark:text-amber-400">{fmt.litres(summary.totalLitres, 2, '—')}</td>
                    <td className={DESK} />
                    <td className="py-2 text-end tabular-nums text-xs">{fmt.money(summary.totalRevenue, currency)}</td>
                    <td className={`py-2 text-end tabular-nums text-xs text-gray-500 ${DESK}`}>{summary.totalTransactions}</td>
                    <td className={DESK} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
      </SectionCard>

      <SectionCard title={w('byFuelGrade')}>
        {grades.length === 0
          ? <p className="text-sm text-gray-500">{w('noFuelSales')}</p>
          : (
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 dark:border-gray-700">
                <Th>{w('grade')}</Th><Th right>{w('litresSold')}</Th><Th right>{c('revenue')}</Th>
                <Th right className={DESK}>{w('transactions')}</Th><Th right className={DESK}>{w('revenuePerL')}</Th>
              </tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {(grades as any[]).map((g: any) => (
                  <Fragment key={g.product_id}>
                  <tr>
                    <td className="py-2 font-medium text-gray-800 dark:text-gray-200">{g.name}
                      <ViewMore open={moreG.isOpen(String(g.product_id))} onClick={() => moreG.toggle(String(g.product_id))} />
                    </td>
                    <td className="py-2 text-end tabular-nums">{fmt.litres(g.litres, 2, '—')}</td>
                    <td className="py-2 text-end tabular-nums">{fmt.money(g.revenue, currency)}</td>
                    <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{g.transactions}</td>
                    <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>
                      {g.litres > 0 ? fmt.money(g.revenue / g.litres, currency) : '—'}
                    </td>
                  </tr>
                  <MoreRow open={moreG.isOpen(String(g.product_id))} colSpan={3} items={[
                    [w('transactions'), g.transactions],
                    [w('revenuePerL'), g.litres > 0 ? fmt.money(g.revenue / g.litres, currency) : '—'],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
      </SectionCard>

      <SectionCard title={peakHour?.litres > 0 ? w('hourlyPatternPeak', { from: peakHour.hour, to: peakHour.hour + 1 }) : w('hourlyPattern')}>
        {(() => {
          const max = Math.max(...(hourlySeries as any[]).map((h: any) => h.litres), 1);
          const hasData = (hourlySeries as any[]).some((h: any) => h.litres > 0);
          if (!hasData) return <p className="text-sm text-gray-500">{w('noSales')}</p>;
          return (
            <>
              <div className="flex items-end gap-0.5 h-20 mb-1">
                {(hourlySeries as any[]).map((h: any) => {
                  const isPeak = h.hour === peakHour?.hour;
                  return (
                    <div key={h.hour} className="flex-1 flex flex-col justify-end h-full"
                      title={`${h.hour}:00  ${fmt.litres(h.litres, 2, '—')}  ${fmt.money(h.revenue, currency)}`}>
                      <div style={{ height: `${Math.max(4, Math.round((h.litres / max) * 100))}%` }}
                        className={`rounded-sm ${isPeak ? 'bg-amber-500' : 'bg-amber-400/60'}`} />
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between">
                {[0, 4, 8, 12, 16, 20, 23].map(h => <span key={h} className="text-[9px] text-gray-400">{h}:00</span>)}
              </div>
            </>
          );
        })()}
      </SectionCard>
    </div>
  );
}


function WetStockTab({ range, branchId, currency, meta }: TabProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const moreT = useRowMore();   // A464: Tank Reconciliation on a phone: Tank, Current, Level %
  const moreD = useRowMore();   // A464: Delivery Log on a phone: Date, Grade, Litres Added
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      if (branchId) p.set('branch_id', branchId);
      setData(await api.get<any>(`/api/reports/wet-stock?${p}`));
    } catch (e: any) { setError(e.message ?? w('failedToLoad')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, w]);
  useEffect(() => { load(); }, [load]);
  // A475: the list in pages (25 / 50 / 100, remembered in this browser); a new search / filter / period → page 1, an edit keeps the page (clamped).
  const [deliveryPage, setDeliveryPage] = useState(1);
  const [deliveryPageSize, setDeliveryPageSize] = usePageSize('swiftpos.pageSize.reports.wetStock.deliveries');
  useEffect(() => { setDeliveryPage(1); }, [range.from, range.to, branchId]);
  const deliveryPaged = paginate(((data?.deliveryLog ?? []) as any[]), deliveryPage, deliveryPageSize);
  useEffect(() => { if (deliveryPaged.page !== deliveryPage) setDeliveryPage(deliveryPaged.page); }, [deliveryPaged.page, deliveryPage]);

  if (loading) return <Spinner />;
  if (error)   return <ErrMsg msg={error} />;
  if (!data)   return null;

  const { tanks, deliveryLog } = data;

  // A467: the tank reconciliation (with its Totals row) and the delivery log, from the data the tab loaded.
  const tankRows = (tanks as any[]).map((t: any) => ({
    tank: t.name, low: t.is_low ? 'LOW' : '', grade: t.product_name ?? '', price: t.price_per_litre || null, capacity: t.capacity_litres,
    opening: Number(t.current_level ?? 0) + Number(t.consumed_litres ?? 0) - Number(t.delivered_litres ?? 0),
    delivered: Number(t.delivered_litres ?? 0), sold: Number(t.consumed_litres ?? 0), current: t.current_level,
    level: t.capacity_litres > 0 ? Math.min(100, Math.round((t.current_level / t.capacity_litres) * 100)) : 0,
    value: Number(t.current_level ?? 0) * Number(t.price_per_litre ?? 0),
  }));
  const tankTotal = (k: 'opening' | 'delivered' | 'sold' | 'current' | 'value') => tankRows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const tankCap = tankRows.reduce((s, r) => s + Number(r.capacity ?? 0), 0);
  const sheets: ReportSheet[] = tankRows.length === 0 && !deliveryLog?.length ? [] : [
    ...(tankRows.length ? [kpiSheet(xl`Summary`, [['Current Stock (L)', tankTotal('current')], ['Current Stock % of capacity', tankCap > 0 ? Math.round((tankTotal('current') / tankCap) * 100) : 0],
      ['Sold in period (L)', tankTotal('sold')], ['Delivered in period (L)', tankTotal('delivered')], ['Revenue Value (stock)', tankTotal('value')]])] : []),
    { name: 'Tank Reconciliation',
      columns: [col('tank', xl`Tank`), col('low', xl`Low`), col('grade', xl`Grade`), money('price', xl`Price/L`), num('capacity', xl`Capacity (L)`, 0), num('opening', xl`Opening (L)`),
        num('delivered', xl`Delivered (L)`), num('sold', xl`Sold (L)`), num('current', xl`Current (L)`), num('level', xl`Level %`, 0), money('value', xl`Stock Value`)],
      rows: tankRows.length ? [...tankRows, { tank: 'Totals', opening: tankTotal('opening'), delivered: tankTotal('delivered'), sold: tankTotal('sold'), current: tankTotal('current'), value: tankTotal('value') }] : [] },
    { name: 'Delivery Log',
      columns: [col('date', xl`Date`), col('product_name', xl`Grade`), num('litres', xl`Litres Added`), num('level_after', xl`Level After (L)`), col('notes', xl`Notes`)],
      rows: ((deliveryLog ?? []) as any[]).map((d: any) => ({ ...d, date: localStamp(d.recorded_at) })) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><ExcelButton report="Wet Stock" range={range} meta={meta} sheets={sheets} /></div>

      {/* KPI cards */}
      {tanks.length > 0 && (() => {
        const totalCap  = tanks.reduce((s: number, t: any) => s + Number(t.capacity_litres ?? 0), 0);
        const totalCurr = tanks.reduce((s: number, t: any) => s + Number(t.current_level ?? 0), 0);
        const totalSold = tanks.reduce((s: number, t: any) => s + Number(t.consumed_litres ?? 0), 0);
        const totalDel  = tanks.reduce((s: number, t: any) => s + Number(t.delivered_litres ?? 0), 0);
        const pctFull   = totalCap > 0 ? Math.round((totalCurr / totalCap) * 100) : 0;
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KpiCard label={w('currentStock')}       value={fmt.litres(totalCurr, 0, '—')} sub={w('pctOfCapacity', { pct: pctFull })} accent />
            <KpiCard label={w('soldPeriod')}        value={fmt.litres(totalSold, 2, '—')} />
            <KpiCard label={w('deliveredPeriod')}   value={fmt.litres(totalDel, 0, '—')} />
            <KpiCard label={w('stockRevenueValue')} value={fmt.money(tanks.reduce((s: number, t: any) => s + Number(t.current_level ?? 0) * Number(t.price_per_litre ?? 0), 0), currency)} />
          </div>
        );
      })()}

      {/* Per-tank reconciliation table */}
      <SectionCard title={w('tankRecon')}>
        {tanks.length === 0
          ? <p className="text-sm text-gray-500">{w('noTanks')}</p>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    <Th>{w('tank')}</Th><Th className={DESK}>{w('grade')}</Th><Th right className={DESK}>{w('pricePerL')}</Th><Th right className={DESK}>{w('capacity')}</Th>
                    <Th right className={DESK}>{w('openingStar')}</Th><Th right className={DESK}>{w('delivered')}</Th><Th right className={DESK}>{w('sold')}</Th>
                    <Th right>{w('current')}</Th><Th right>{w('levelPct')}</Th><Th right className={DESK}>{w('stockValue')}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {(tanks as any[]).map((t: any) => {
                    const pct = t.capacity_litres > 0
                      ? Math.min(100, Math.round((t.current_level / t.capacity_litres) * 100)) : 0;
                    const barColour = t.is_low ? 'bg-red-500' : pct < 50 ? 'bg-amber-400' : 'bg-green-500';
                    const textColour = t.is_low ? 'text-red-500' : pct < 50 ? 'text-amber-500' : 'text-green-600 dark:text-green-400';
                    // Opening = current + sold - delivered (reverse the period's net movement)
                    const opening = Number(t.current_level ?? 0) + Number(t.consumed_litres ?? 0) - Number(t.delivered_litres ?? 0);
                    const stockValue = Number(t.current_level ?? 0) * Number(t.price_per_litre ?? 0);
                    return (
                      <Fragment key={t.id}>
                      <tr>
                        <td className="py-2.5 font-semibold text-gray-900 dark:text-white whitespace-nowrap">
                          {t.name}
                          {t.is_low && <span className="ms-1.5 text-[10px] bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400 px-1.5 py-0.5 rounded-full font-semibold">{w('lowTag')}</span>}
                          <ViewMore open={moreT.isOpen(String(t.id))} onClick={() => moreT.toggle(String(t.id))} />
                        </td>
                        <td className={`py-2.5 text-gray-500 ${DESK}`}>{t.product_name}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>
                          {t.price_per_litre ? fmt.money(t.price_per_litre, currency) : '—'}
                        </td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.litres(t.capacity_litres, 0, '—')}</td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-600 dark:text-gray-300 ${DESK}`}>{fmt.litres(opening, 0, '—')}</td>
                        <td className={`py-2.5 text-end tabular-nums text-green-600 dark:text-green-400 font-medium ${DESK}`}>
                          {Number(t.delivered_litres ?? 0) > 0 ? `+${fmt.litres(t.delivered_litres, 0, '—')}` : '—'}
                        </td>
                        <td className={`py-2.5 text-end tabular-nums text-amber-600 dark:text-amber-400 font-medium ${DESK}`}>
                          {Number(t.consumed_litres ?? 0) > 0 ? `-${fmt.litres(t.consumed_litres, 2, '—')}` : '—'}
                        </td>
                        <td className={`py-2.5 text-end tabular-nums font-semibold ${textColour}`}>{fmt.litres(t.current_level, 0, '—')}</td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2 justify-end">
                            <div className="w-14 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                              <div className={`h-full ${barColour} rounded-full`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className={`text-xs tabular-nums ${textColour}`}>{pct}%</span>
                          </div>
                        </td>
                        <td className={`py-2.5 text-end tabular-nums text-gray-700 dark:text-gray-300 ${DESK}`}>
                          {stockValue > 0 ? fmt.money(stockValue, currency) : '—'}
                        </td>
                      </tr>
                      <MoreRow open={moreT.isOpen(String(t.id))} colSpan={3} items={[
                        [w('grade'), t.product_name],
                        [w('pricePerL'), t.price_per_litre ? fmt.money(t.price_per_litre, currency) : '—'],
                        [w('capacity'), fmt.litres(t.capacity_litres, 0, '—')],
                        [w('openingStar'), fmt.litres(opening, 0, '—')],
                        [w('delivered'), <span className="text-green-600 dark:text-green-400 font-medium">{Number(t.delivered_litres ?? 0) > 0 ? `+${fmt.litres(t.delivered_litres, 0, '—')}` : '—'}</span>],
                        [w('sold'), <span className="text-amber-600 dark:text-amber-400 font-medium">{Number(t.consumed_litres ?? 0) > 0 ? `-${fmt.litres(t.consumed_litres, 2, '—')}` : '—'}</span>],
                        [w('stockValue'), stockValue > 0 ? fmt.money(stockValue, currency) : '—'],
                      ]} />
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 dark:border-gray-700 text-xs font-semibold">
                    <td colSpan={4} className={`py-2 text-gray-600 dark:text-gray-400 ${DESK}`}>{w('totals')}</td>
                    <td className="sm:hidden py-2 text-gray-600 dark:text-gray-400">{w('totals')}</td>
                    <td className={`py-2 text-end tabular-nums text-gray-600 dark:text-gray-300 ${DESK}`}>
                      {fmt.litres(tanks.reduce((s: number, t: any) => s + Number(t.current_level ?? 0) + Number(t.consumed_litres ?? 0) - Number(t.delivered_litres ?? 0), 0), 0, '—')}
                    </td>
                    <td className={`py-2 text-end tabular-nums text-green-600 dark:text-green-400 ${DESK}`}>
                      {tanks.some((t: any) => t.delivered_litres > 0) ? fmt.litres(tanks.reduce((s: number, t: any) => s + Number(t.delivered_litres ?? 0), 0), 0, '—') : '—'}
                    </td>
                    <td className={`py-2 text-end tabular-nums text-amber-600 dark:text-amber-400 ${DESK}`}>
                      {fmt.litres(tanks.reduce((s: number, t: any) => s + Number(t.consumed_litres ?? 0), 0), 2, '—')}
                    </td>
                    <td className="py-2 text-end tabular-nums">{fmt.litres(tanks.reduce((s: number, t: any) => s + Number(t.current_level ?? 0), 0), 0, '—')}</td>
                    <td />
                    <td className={`py-2 text-end tabular-nums ${DESK}`}>
                      {fmt.money(tanks.reduce((s: number, t: any) => s + Number(t.current_level ?? 0) * Number(t.price_per_litre ?? 0), 0), currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
              <p className="text-[10px] text-gray-400 mt-2">{w('openingNote')}</p>
            </div>
          )}
      </SectionCard>

      {/* Delivery log */}
      <SectionCard title={w('deliveryLog')}>
        {!deliveryLog?.length
          ? <p className="text-sm text-gray-500">{w('noDeliveries')}</p>
          : (
            <>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 dark:border-gray-700">
                <Th>{c('date')}</Th><Th>{w('grade')}</Th><Th right>{w('litresAdded')}</Th><Th right className={DESK}>{w('levelAfter')}</Th><Th className={DESK}>{c('notes')}</Th>
              </tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {deliveryPaged.items.map((d: any, j: number) => { const i = deliveryPaged.from - 1 + j; return (   // A475: keyed over the whole log
                  <Fragment key={i}>
                  <tr>
                    <td className="py-2 text-gray-500 text-xs whitespace-nowrap">
                      {fmt.dayTime(d.recorded_at)}
                      <ViewMore open={moreD.isOpen(String(i))} onClick={() => moreD.toggle(String(i))} />
                    </td>
                    <td className="py-2 text-gray-800 dark:text-gray-200">{d.product_name ?? '—'}</td>
                    <td className="py-2 text-end tabular-nums text-green-600 dark:text-green-400 font-medium">+{fmt.litres(d.litres, 0, '—')}</td>
                    <td className={`py-2 text-end tabular-nums text-gray-500 ${DESK}`}>{fmt.litres(d.level_after, 0, '—')}</td>
                    <td className={`py-2 text-gray-500 text-xs max-w-[200px] truncate ${DESK}`}>{d.notes ?? '—'}</td>
                  </tr>
                  <MoreRow open={moreD.isOpen(String(i))} colSpan={3} items={[
                    [w('levelAfter'), fmt.litres(d.level_after, 0, '—')],
                    [c('notes'), d.notes ?? '—'],
                  ]} />
                  </Fragment>
                ); })}
              </tbody>
            </table>
            <Pager paged={deliveryPaged} noun={w('nounDeliveries')} onPage={setDeliveryPage} onSize={n => { setDeliveryPageSize(n); setDeliveryPage(1); }} />
            </>
          )}
      </SectionCard>
    </div>
  );
}


export default function ReportsPage() {
  const { business } = useBusiness();
  const isPetrol = business?.type === 'petrol_station';
  usePageLanguage();
  const w = useWords(REPORTS_PAGE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const said = useAnalyticsWords(business?.type);   // A575: "Menu engineering matrix" (food) / "Product performance matrix" (shop), in the page's language
  const foodService = isFoodService(business?.type);
  const visibleTabs = TAB_LIST.filter(t => {
    if (t.id === 'fuel_sales' || t.id === 'wet_stock') return isPetrol;
    if (t.id === 'matrix')     return !isPetrol;
    if (t.id === 'food_cost')  return foodService;   // A573: covers, recipes and dishes — a food-service report only
    return true;
  }).map(t => (t.id === 'matrix' ? { ...t, label: said.matrix } : { ...t, label: w(t.label) }));
  const { branches, activeBranchId, allLabel, allowAll, allMine } = useBranch();   // A582: allLabel, allMine
  // A576: ?tab=&from=&to=&branch=&staff= — a watch-list alert opens the list behind it (that day, branch and person).
  const [params] = useSearchParams();
  const isDay = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const [activeTab, setActiveTab] = useState(() => { const t = params.get('tab'); return t && TAB_LIST.some(x => x.id === t) ? t : 'master'; });
  const [range, setRange]         = useState<DateRange>(() => {
    const f = params.get('from'), t = params.get('to');
    return isDay(f) && isDay(t) ? { from: f, to: t } : { from: today(), to: today() };
  });
  const [branchId, setBranchId]   = useState(params.get('branch') || activeBranchId || '');
  const [staffId, setStaffId]     = useState(params.get('staff') || '');
  const currency = business?.currency ?? 'KES';
  // A467: the About sheet of every tab's Excel — the business, and the branch picked (blank = All branches).
  const meta: ReportMeta = {
    businessName: business?.name ?? '',
    branchName: branchId ? ((branches ?? []).find(b => b.id === branchId)?.name ?? '') : (allMine ? allLabel : ''),   // A582
  };
  const tabProps: TabProps = { range, branchId, currency, meta, staffId, type: business?.type };
  // A620 (owner, 2026-11-01: "emails we can add it in reports"): who receives the scheduled report e-mails — the owner's
  // and the partners' (the cloud's mayReportEmails), opened from here instead of Settings › Integrations.
  const { isOwner, isPartner, can } = usePermissions();
  const mayEmails = isOwner || isPartner || can('settings.report_emails');
  const [emailsOpen, setEmailsOpen] = useState(false);

  // The selected report's body — the one implementation, shared by the desktop tabs and the phone's list → detail.
  const renderBody = (tab: string) => (
    <>
      {tab === 'master' && <MasterTab  {...tabProps} />}
      {tab === 'monthly' && <MonthlyPackTab branchId={branchId} currency={currency} branches={(branches ?? []) as any} />}
      {tab === 'hourly' && <HourlyTab  {...tabProps} />}
      {tab === 'items'     && <ItemMixTab   {...tabProps} />}
      {tab === 'matrix'    && <MatrixTab    {...tabProps} />}
      {tab === 'food_cost'  && foodService && <FoodCostTab    {...tabProps} />}
      {tab === 'voids'  && <VoidsTab   {...tabProps} />}
      {tab === 'refunds'   && <RefundsTab   {...tabProps} />}
      {tab === 'mpesa_unmatched' && <MpesaUnmatchedTab range={tabProps.range} branchId={tabProps.branchId} currency={tabProps.currency} canRelease={isOwner} />}
      {tab === 'mpesa_statement' && (
        <Suspense fallback={<p className="text-sm text-gray-500">{c('loading')}</p>}><MpesaStatementTab branchId={tabProps.branchId} currency={tabProps.currency} /></Suspense>
      )}
      {tab === 'inventory' && <InventoryTab {...tabProps} />}
      {tab === 'exports'   && <ExportsTab   {...tabProps} />}
      {tab === 'tax'    && <TaxTab     {...tabProps} />}
      {tab === 'staff'  && <StaffTab   {...tabProps} />}
      {tab === 'splh'      && <SplhTab      {...tabProps} />}
      {tab === 'fuel_sales' && <FuelSalesTab  {...tabProps} />}
      {tab === 'wet_stock'  && <WetStockTab   {...tabProps} />}
    </>
  );

  // Android owner phone → a short Reports LIST that opens each report full-screen (list → detail), the #5 fix. Same
  // report bodies (renderBody) and the same date / branch bar. The email schedule is NOT here on the phone (#4 — it moves
  // to Settings). Web and desktop keep the tabbed page below.
  if (isNativeApp()) {
    return (
      <ReportsPhone
        visibleTabs={visibleTabs}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        initialTab={params.get('tab')}
        dateBar={
          <DateRangeBar range={range} onChange={setRange} branches={branches ?? []} branchId={branchId} onBranchChange={setBranchId}
            allLabel={allLabel} showAll={allowAll || allMine} />
        }
        staffNote={staffId ? (
          <div className="mt-3 flex items-center gap-3 text-sm text-gray-300" data-testid="reports-one-person">
            <span>{w('oneStaff')}</span>
            <button type="button" onClick={() => setStaffId('')} className="text-swift-text hover:underline">{w('showEveryone')}</button>
          </div>
        ) : null}
        renderBody={renderBody}
      />
    );
  }

  return (
    <div className="p-4 sm:p-6 w-full">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{w('title')}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{w('subtitle')}</p>
        </div>
        {mayEmails && (
          <button type="button" data-testid="report-emails-toggle" onClick={() => setEmailsOpen((o) => !o)} aria-expanded={emailsOpen}
            className="text-sm px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">
            {emailsOpen ? w('closeEmails') : w('emails')}
          </button>
        )}
      </div>
      {mayEmails && emailsOpen && (
        <div data-testid="report-emails" className="mb-6 rounded-xl border border-gray-200 dark:border-gray-800 p-4">
          <ReportSchedulerTab />
        </div>
      )}

      <DateRangeBar range={range} onChange={setRange} branches={branches ?? []} branchId={branchId} onBranchChange={setBranchId}
        allLabel={allLabel} showAll={allowAll || allMine} />
      {staffId && (
        <div className="mb-3 flex items-center gap-3 text-sm text-gray-600 dark:text-gray-300" data-testid="reports-one-person">
          <span>{w('oneStaff')}</span>
          <button type="button" onClick={() => setStaffId('')} className="text-swift-text hover:underline">{w('showEveryone')}</button>
        </div>
      )}

      {/* Tab bar */}
      <div className="flex gap-0 overflow-x-auto border-b border-gray-200 dark:border-gray-700 mb-5">
        {visibleTabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`whitespace-nowrap text-sm px-4 py-2.5 border-b-2 transition-colors flex-shrink-0 ${
              activeTab === t.id
                ? 'border-swift-strong text-swift-text dark:text-swift-text font-medium'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
            }`}>{t.label}
          </button>
        ))}
      </div>

      {renderBody(activeTab)}
    </div>
  );
}
