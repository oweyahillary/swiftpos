/**
 * OverviewPage.tsx — Live Cockpit Dashboard
 *
 * Key upgrades over previous version:
 *  - Supabase realtime subscription on orders → live revenue ticker
 *  - Rolling 60-min order count + sparkline
 *  - Top item of the day (live)
 *  - Branch comparison widget (multi-branch)
 *  - KPI cards with animated delta vs yesterday
 *  - Auto-refresh every 60s as fallback
 *  - "Last updated" timestamp
 */

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { OverviewSkeleton } from './pos/cashier/POSSkeletons';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useBusiness } from '../context/BusinessContext';
import { useBranch } from '../context/BranchContext';
import { localDateStr } from '../lib/localDate';
import { money, litres, time, elapsed } from '../lib/format';
import { whenVisible, refreshOnShow } from '../lib/visiblePoll';   // A591
import ParkingLivePanel from '../components/ParkingLivePanel';   // A608
import { businessTerms } from '@zaptill/core/businessTerms';   // A608
import { isNativeApp } from '../lib/config';   // Android owner phone → the native money-hero Home
import OverviewPhone from './overview/OverviewPhone';
import PumpMonitorPhone from './overview/PumpMonitorPhone';   // petrol pump monitor, reflowed for the phone
import PeriodPicker from './overview/PeriodPicker';
import { type Period, presetPeriods, comparisonRange, compareWord, periodDateLabel, dateLocale, PRESET_WORD } from './overview/periods';
import { useWords, usePageLanguage, useI18n } from '@zaptill/ui/i18n';
import { DAILY_WHEN_WORDS } from '@zaptill/core/words/office/daily/when';   // how long ago, in the page's language
import { useMethodWords } from '@zaptill/ui/methodWords';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_OVERVIEW_WORDS } from '@zaptill/core/words/office/daily/overview';
import { DAILY_PARTS_WORDS } from '@zaptill/core/words/office/daily/parts';

/** A brand: never translated. */
const MPESA = 'M-Pesa';

// ── Types ─────────────────────────────────────────────────────────────────────

interface SalesSummary {
  summary: {
    totalRevenue: number; totalOrders: number; avgOrderValue: number;
    totalDiscount: number; totalVat: number;
  };
  paymentMethods: Record<string, number>;
  dailySeries: { date: string; revenue: number }[];
  branchBreakdown: { branch_id: string; name: string; revenue: number; orders: number }[];
}

interface TopProduct { product_id: string; name: string; qty: number; revenue: number; }
interface StockRow { product_id: string; quantity: number; low_stock_threshold: number; products: { name: string }; }
interface Shift { id: string; cashier_name: string; branch_name: string; opened_at: string; status: string; opening_float: number; }

// ── Helpers ───────────────────────────────────────────────────────────────────

function deltaLabel(curr: number, prev: number) {
  if (!prev) return null;
  const pct = Math.round(((curr - prev) / prev) * 100);
  return { pct, up: pct >= 0 };
}
// The 7-day trend always ends at the selected window's last day (so the spark tracks the period you're looking at).
function sevenDaysEnding(toStr: string) { return localDateStr(new Date(new Date(toStr + 'T12:00:00').getTime() - 6 * 86_400_000)); }

// ── Sub-components ────────────────────────────────────────────────────────────

function KpiCard({ label, value, delta, deltaNote, sub, accent }: {
  label: string; value: string; delta?: { pct: number; up: boolean } | null;
  deltaNote?: string; sub?: string; accent?: boolean;
}) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  return (
    <div className={`rounded-xl p-4 flex flex-col gap-1.5 border ${accent
      ? 'bg-swift-strong border-swift-strong'
      : 'bg-gray-900 border-gray-800'
    }`}>
      <span className={`text-xs uppercase tracking-wider font-medium ${accent ? 'text-teal-100' : 'text-gray-500'}`}>{label}</span>
      <span className={`text-xl font-semibold tabular-nums ${accent ? 'text-white' : 'text-white'}`} dir="ltr">{value}</span>
      {delta != null && (
        <span className={`text-xs font-medium ${delta.up ? 'text-green-400' : 'text-red-400'}`}>
          {delta.up ? '▲' : '▼'} {Math.abs(delta.pct)}% {deltaNote ?? w('vsYesterday')}
        </span>
      )}
      {sub && <span className="text-xs text-gray-500">{sub}</span>}
    </div>
  );
}

function Section({ title, sub, linkTo, linkLabel, live, children }: {
  title: string; sub?: string; linkTo?: string; linkLabel?: string;
  live?: boolean; children: React.ReactNode;
}) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-white text-sm font-medium">{title}</span>
          {live && (
            <span className="flex items-center gap-1 text-[10px] text-green-400 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
              {w('live')}
            </span>
          )}
          {sub && <span className="text-xs text-gray-600">{sub}</span>}
        </div>
        {linkTo && (
          <Link to={linkTo} className="text-xs text-gray-500 hover:text-white transition-colors">
            {linkLabel ?? w('viewAllArrow')}
          </Link>
        )}
      </div>
      {children}
    </div>
  );
}

function MiniBarChart({ series, currency }: { series: { date: string; revenue: number }[]; currency: string }) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const last7 = series.slice(-7);
  const max = Math.max(...last7.map(d => d.revenue), 1);
  const days = [w('monShort'), w('tueShort'), w('wedShort'), w('thuShort'), w('friShort'), w('satShort'), w('sunShort')];
  return (
    <div>
      <div className="flex items-end gap-1 h-12" dir="ltr">
        {last7.map((d, i) => {
          const isToday = i === last7.length - 1;
          const pct = Math.max(6, Math.round((d.revenue / max) * 100));
          return (
            <div key={i} className="flex-1 flex flex-col justify-end h-full">
              <div
                style={{ height: `${pct}%` }}
                className={`rounded-sm transition-all ${isToday ? 'bg-blue-500' : 'bg-gray-700'}`}
                title={`${d.date}: ${money(d.revenue, currency)}`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between mt-1" dir="ltr">
        {last7.map((d, i) => {
          const isToday = i === last7.length - 1;
          const dow = new Date(d.date + 'T12:00:00').getDay();
          const label = days[dow === 0 ? 6 : dow - 1];
          return (
            <span key={i} className={`flex-1 text-center text-[10px] ${isToday ? 'text-blue-400 font-medium' : 'text-gray-600'}`}>
              {isToday ? c('today') : label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// Rolling 60-min sparkline — buckets by 10-min intervals
function HourlySparkline({ orders60 }: { orders60: { ts: number; total: number }[] }) {
  const now = Date.now();
  const buckets = Array.from({ length: 6 }, (_, i) => {
    const from = now - (6 - i) * 600_000;
    const to = from + 600_000;
    return orders60.filter(o => o.ts >= from && o.ts < to).reduce((s, o) => s + o.total, 0);
  });
  const max = Math.max(...buckets, 1);
  return (
    <div className="flex items-end gap-1 h-8">
      {buckets.map((v, i) => (
        <div key={i} className="flex-1 flex flex-col justify-end h-full">
          <div
            style={{ height: `${Math.max(6, Math.round((v / max) * 100))}%` }}
            className="rounded-sm bg-teal-500/60"
          />
        </div>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function OverviewPage() {
  usePageLanguage();
  const w = useWords(DAILY_OVERVIEW_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const pw = useWords(DAILY_PARTS_WORDS);
  const ago = useWords(DAILY_WHEN_WORDS);
  const mw = useMethodWords();
  const { lang } = useI18n();
  const { business, loading: businessLoading } = useBusiness();
  const { activeBranch, activeBranchId, branches, allowAll, allowMine } = useBranch();   // A582: allLabel
  // The context's label, in the page's language: "All branches", or a partner's "All my branches (3)".
  const allLabel = allowMine && !allowAll ? pw('allMyBranches', { count: branches.length }) : c('allBranches');
  const currency = business?.currency ?? 'KES';

  // Which day(s) the page shows. Default: today, live. Presets + a pick-a-day control drive this (overview/periods.ts).
  const presets = useMemo(() => presetPeriods(), []);
  const [period, setPeriod] = useState<Period>(() => presetPeriods()[0]);

  const [sales, setSales]             = useState<SalesSummary | null>(null);
  const [prev, setPrev]               = useState<SalesSummary | null>(null);   // the comparison window (immediately before `period`)
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [lowStock, setLowStock]       = useState<StockRow[]>([]);
  const [shifts, setShifts]           = useState<Shift[]>([]);
  const [loading, setLoading]         = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Live data: rolling 60-min orders + live revenue
  const [liveRevenue, setLiveRevenue]   = useState<number | null>(null);
  const [liveOrders, setLiveOrders]     = useState<number | null>(null);
  const [orders60, setOrders60]         = useState<{ ts: number; total: number }[]>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const [pumpMonitor, setPumpMonitor] = useState<any>(null);

  const load = useCallback(async () => {
    if (!business) { setLoading(false); return; }
    setLoading(true);
    try {
      const bq = activeBranchId ? `&branch_id=${activeBranchId}` : '';
      const { from, to } = period;                 // the selected window
      const cmp = comparisonRange(period);         // the equal-length window just before it (for the ▲/▼ delta)
      const trendFrom = sevenDaysEnding(to);       // the 7-day spark ends on the window's last day

      // All fetches in parallel — previously pump monitor and stock were
      // sequential, adding 300-500ms of unnecessary wait on every load.
      const [periodSales, cmpData, trendData, prodData, shiftsData, pmData, stockData] = await Promise.all([
        api.get<any>(`/api/reports/sales?from=${from}&to=${to}${bq}`),
        api.get<any>(`/api/reports/sales?from=${cmp.from}&to=${cmp.to}${bq}`),
        api.get<any>(`/api/reports/sales?from=${trendFrom}&to=${to}${bq}`),
        api.get<any>(`/api/reports/products?from=${from}&to=${to}${bq}`),
        api.get<any>(`/api/shifts?status=open${bq}`).catch(() => []),
        isPetrol
          ? api.get<any>(`/api/reports/pump-monitor${activeBranchId ? `?branch_id=${activeBranchId}` : ''}`).catch(() => null)
          : Promise.resolve(null),
        activeBranchId
          ? api.get<StockRow[]>(`/api/inventory?branch_id=${activeBranchId}`).catch(() => [])
          : Promise.resolve([] as StockRow[]),
      ]);

      const salesData = { ...periodSales, dailySeries: trendData?.dailySeries ?? [] };
      setSales(salesData);
      setPrev(cmpData);
      setTopProducts((prodData?.products ?? []).slice(0, 5));
      setShifts(shiftsData ?? []);
      // The live ticker only means anything for today; for a past window the hero shows the settled fetched total.
      if (period.live) {
        setLiveRevenue(periodSales?.summary?.totalRevenue ?? 0);
        setLiveOrders(periodSales?.summary?.totalOrders ?? 0);
      }
      if (isPetrol) setPumpMonitor(pmData);
      setLowStock(((stockData ?? []) as StockRow[])
        .filter(r => r.quantity <= r.low_stock_threshold)
        .sort((a, b) => a.quantity - b.quantity).slice(0, 5));

      setLastUpdated(new Date());
    } catch (err) {
      console.error('Overview load failed:', err);
    } finally {
      setLoading(false);
    }
  }, [business?.id, activeBranchId, period]);

  // Initial load + 60s auto-refresh — A591: not while the tab is hidden (lib/visiblePoll.ts); shown again, at once if stale.
  const loadedAt = useRef(0);
  useEffect(() => {
    const run = () => { if (!businessLoading) { loadedAt.current = Date.now(); load(); } };
    run();
    const t = setInterval(whenVisible(run), 60_000);
    const off = refreshOnShow(run, () => loadedAt.current, 60_000);
    return () => { clearInterval(t); off(); };
  }, [load, businessLoading]);

  // Supabase realtime — listen for new completed orders
  useEffect(() => {
    if (!business?.id) return;
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    const filter = activeBranchId
      ? `business_id=eq.${business.id}&branch_id=eq.${activeBranchId}&status=eq.completed`
      : `business_id=eq.${business.id}&status=eq.completed`;

    const channel = supabase
      .channel(`cockpit-orders-${business.id}-${activeBranchId ?? 'all'}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'orders', filter,
      }, (payload) => {
        const order = payload.new as any;
        const total = Number(order.total ?? 0);
        // Increment live counters
        setLiveRevenue(prev => (prev ?? 0) + total);
        setLiveOrders(prev => (prev ?? 0) + 1);
        // Add to rolling 60-min window
        setOrders60(prev => {
          const now = Date.now();
          const fresh = prev.filter(o => o.ts > now - 3_600_000);
          return [...fresh, { ts: now, total }];
        });
      })
      .subscribe();

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [business?.id, activeBranchId]);

  // Prune orders60 older than 60 min every 30s
  useEffect(() => {
    const t = setInterval(() => {
      setOrders60(prev => prev.filter(o => o.ts > Date.now() - 3_600_000));
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  // Derived values. The live ticker only drives the number for today; a past window shows its settled fetched total.
  const rev      = period.live ? (liveRevenue ?? sales?.summary?.totalRevenue ?? 0) : (sales?.summary?.totalRevenue ?? 0);
  const orders   = period.live ? (liveOrders  ?? sales?.summary?.totalOrders  ?? 0) : (sales?.summary?.totalOrders  ?? 0);
  const avg      = orders > 0 ? rev / orders : 0;
  const prevRev    = prev?.summary?.totalRevenue ?? 0;
  const prevOrders = prev?.summary?.totalOrders ?? 0;
  const cmpWord    = compareWord(period);
  const cmpNote    = w(cmpWord.key, { count: cmpWord.count });
  const periodLive = period.live;
  const periodLabelLine = periodDateLabel(period, dateLocale(lang));
  // "today", or the period's own word (lower case, as the English read): a preset's word, a picked day's dates.
  const periodWhen = periodLive ? w('todayLower')
    : period.key in PRESET_WORD ? c(PRESET_WORD[period.key as keyof typeof PRESET_WORD]).toLocaleLowerCase() : period.label.toLowerCase();
  const mpesa    = sales?.paymentMethods?.mpesa ?? 0;
  const openShifts = (shifts ?? []).filter(s => s.status === 'open');
  const orders60count = orders60.length;
  const orders60rev   = orders60.reduce((s, o) => s + o.total, 0);

  // The date/period control, shared by the phone hero and the desktop header.
  const periodPickerEl = <PeriodPicker period={period} presets={presets} onChange={setPeriod} />;

  const isPetrol = business?.type === 'petrol_station';
  // The pump's status is the cloud's value; its word is shown (an unknown one as it came).
  const pumpWord = (s: string) => (s === 'dispensing' || s === 'idle' || s === 'error' ? w(`pump_${s}`) : s);
  const isParking = businessTerms(business?.type).type === 'parking';

  if (loading && !sales) return <OverviewSkeleton />;

  // Android owner phone → the native money-hero Home, for EVERY business type. Petrol shows its pump monitor and parking its
  // live bays as the hero's live panel (both reflowed for the phone); every other type has no live panel. Web and desktop are
  // never on this path (isNativeApp() is false) — they keep the Cockpit grid below.
  if (isNativeApp()) {
    const livePanel = isPetrol
      ? (pumpMonitor ? <PumpMonitorPhone pumpMonitor={pumpMonitor} currency={currency} /> : null)
      : isParking
        ? <ParkingLivePanel
            branchId={branches.some(b => b.id === activeBranchId) ? activeBranchId : null}
            branchName={activeBranch?.name ?? null} currency={currency} />
        : null;
    return (
      <OverviewPhone
        currency={currency}
        branchLabel={activeBranch?.name ?? allLabel}
        todayLabel={periodLabelLine}
        periodPicker={periodPickerEl}
        live={periodLive}
        compareNote={cmpNote}
        loading={loading}
        onRefresh={load}
        rev={rev} ydRev={prevRev}
        orders={orders} ydOrders={prevOrders}
        avg={avg}
        mpesa={mpesa}
        orders60rev={orders60rev} orders60count={orders60count}
        dailySeries={sales?.dailySeries ?? []}
        paymentMethods={sales?.paymentMethods ?? {}}
        topProducts={topProducts}
        lowStock={lowStock}
        openShifts={openShifts}
        branchBreakdown={sales?.branchBreakdown}
        showBranchBreakdown={!activeBranchId && !!branches && branches.length > 1}
        hasBranchSelected={!!activeBranchId}
        isPetrol={isPetrol}
        livePanel={livePanel}
        topLabel={isPetrol ? w('topGrades') : w('topSellers')}
        ordersLabel={isPetrol ? w('transactions') : c('orders')}
        avgLabel={isPetrol ? w('avgTransaction') : w('avgOrder')}
        lowStockLabel={isPetrol ? w('tankLevels') : w('lowStock')}
        lowStockLink={isPetrol ? '/dashboard/reports?tab=wet_stock' : '/dashboard/inventory'}
      />
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-950">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-white">{w('cockpit')}</h1>
            {periodLive && (
              <span className="flex items-center gap-1 text-[10px] text-green-400 font-medium px-1.5 py-0.5 bg-green-400/10 rounded-full border border-green-400/20">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                {w('live')}
              </span>
            )}
          </div>
          <p className="text-gray-500 text-sm mt-0.5">
            {activeBranch?.name ?? allLabel} · {periodLabelLine}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <PeriodPicker period={period} presets={presets} onChange={setPeriod} align="right" />
          {lastUpdated && (
            <span className="text-xs text-gray-600">
              {w('updated', { time: time(lastUpdated.toISOString()) })}
            </span>
          )}
          <button onClick={load} disabled={loading}
            className="text-xs text-gray-500 hover:text-white border border-gray-800 rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40">
            {w('refreshArrow')}
          </button>
        </div>
      </div>

      {/* ── A608: the parking bays now — parking only (moved here from the retired web manager portal) ── */}
      {businessTerms(business?.type).type === 'parking' && (
        <ParkingLivePanel branchId={branches.some(b => b.id === activeBranchId) ? activeBranchId : null}
          branchName={activeBranch?.name ?? null} currency={currency} />
      )}

      {/* ── Pump Monitor — petrol only ─────────────────────────────────── */}
      {isPetrol && pumpMonitor && (
        <div className="mb-5">
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-gray-800">
              <div className="flex items-center gap-2">
                <span className="text-white text-sm font-medium">{w('pumpMonitorTitle')}</span>
                <span className="flex items-center gap-1 text-[10px] text-green-400 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />{w('live')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-xs text-gray-500">
                <span>{w('amountToday', { amount: money(pumpMonitor.totals?.total_revenue_today ?? 0, currency) })}</span>
                <span>{w('litresSold', { litres: litres(pumpMonitor.totals?.total_litres_today, 1) })}</span>
                <span>{w('transactionsN', { count: pumpMonitor.totals?.total_transactions ?? 0 })}</span>
              </div>
            </div>

            {pumpMonitor.pumps?.length === 0 ? (
              <p className="text-gray-600 text-sm px-5 py-4">{w('noPumpsConfigured')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-800">
                      {([w('colPump'), w('colGrade'), w('colPricePerL'), w('colOpening'), w('colSoldToday'), w('colRemaining'), w('colCapacity'), w('colRevenueToday'), w('colTransactions'), w('colStatus')]).map((h, i) => (
                        <th key={i} className="px-4 py-2.5 text-start text-xs font-medium text-gray-500 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/50">
                    {(pumpMonitor.pumps as any[]).map((p: any) => {
                      const pct = p.capacity_litres && p.remaining_litres != null
                        ? Math.min(100, Math.round((p.remaining_litres / p.capacity_litres) * 100)) : null;
                      const colour = p.is_low ? 'text-red-400' : (pct ?? 100) < 50 ? 'text-amber-400' : 'text-green-400';
                      return (
                        <tr key={p.pump_id} className={`hover:bg-gray-800/30 transition-colors ${p.is_low ? 'bg-red-500/5' : ''}`}>
                          <td className="px-4 py-3 font-medium text-white whitespace-nowrap">{p.pump_name}</td>
                          <td className="px-4 py-3 text-gray-300">{p.product_name ?? '—'}</td>
                          <td className="px-4 py-3 text-gray-400 tabular-nums">
                            {p.price_per_litre ? money(p.price_per_litre, currency) : '—'}
                          </td>
                          <td className="px-4 py-3 text-gray-400 tabular-nums">{litres(p.opening_litres, 1, '—')}</td>
                          <td className="px-4 py-3 text-amber-400 font-medium tabular-nums">{litres(p.sold_litres, 1, '—')}</td>
                          <td className={`px-4 py-3 font-semibold tabular-nums ${colour}`}>
                            {litres(p.remaining_litres, 1, '—')}
                            {p.is_low && <span className="ms-1.5 text-[10px] bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded-full">{w('low')}</span>}
                          </td>
                          <td className="px-4 py-3">
                            {pct != null ? (
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 bg-gray-700 rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${p.is_low ? 'bg-red-500' : (pct < 50 ? 'bg-amber-400' : 'bg-green-500')}`} style={{ width: `${pct}%` }} />
                                </div>
                                <span className={`text-xs tabular-nums ${colour}`}>{pct}%</span>
                              </div>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3 text-green-400 font-semibold tabular-nums">
                            {money(p.revenue_today, currency)}
                          </td>
                          <td className="px-4 py-3 text-gray-400 tabular-nums text-center">{p.transactions_today}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              p.pump_status === 'dispensing' ? 'bg-blue-500/15 text-blue-400' :
                              p.pump_status === 'idle'       ? 'bg-green-500/15 text-green-400' :
                              p.pump_status === 'error'      ? 'bg-red-500/15 text-red-400' :
                                                               'bg-gray-700 text-gray-400'
                            }`}>{pumpWord(p.pump_status ?? 'idle')}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-700">
                      <td colSpan={4} className="px-4 py-2.5 text-xs text-gray-500 font-medium">{w('totals')}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-amber-400 tabular-nums">
                        {litres(pumpMonitor.totals?.total_litres_today, 1)}
                      </td>
                      <td colSpan={2} />
                      <td className="px-4 py-2.5 text-xs font-semibold text-green-400 tabular-nums">
                        {money(pumpMonitor.totals?.total_revenue_today ?? 0, currency)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-gray-400 tabular-nums text-center">
                        {pumpMonitor.totals?.total_transactions ?? 0}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* KPI row — values for the selected window */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <KpiCard label={w('revenue')}                                     value={money(rev, currency)} delta={deltaLabel(rev, prevRev)} deltaNote={cmpNote} accent />
        <KpiCard label={isPetrol ? w('transactions') : c('orders')}      value={orders.toString()} delta={deltaLabel(orders, prevOrders)} deltaNote={cmpNote} />
        <KpiCard label={isPetrol ? w('avgTransaction') : w('avgOrder')} value={money(avg, currency)} />
        <KpiCard label={MPESA}                                           value={money(mpesa, currency)}
          sub={rev > 0 ? w('pctOfRevenue', { pct: Math.round((mpesa / rev) * 100) }) : undefined} />
      </div>

      {/* Live row — only for the live "today" window (a past day has no rolling 60-minute pulse) */}
      {periodLive && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        {/* Last 60 minutes */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 sm:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-white text-sm font-medium">{w('last60')}</span>
              <span className="flex items-center gap-1 text-[10px] text-green-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />{w('live')}
              </span>
            </div>
            <div className="text-end">
              <p className="text-white text-sm font-semibold tabular-nums" dir="ltr">{money(orders60rev, currency)}</p>
              <p className="text-gray-500 text-xs">{w('ordersN', { count: orders60count })}</p>
            </div>
          </div>
          <HourlySparkline orders60={orders60} />
          <div className="flex justify-between mt-1" dir="ltr">
            {['-60m', '-50m', '-40m', '-30m', '-20m', '-10m'].map(l => (
              <span key={l} className="flex-1 text-center text-[9px] text-gray-700">{l}</span>
            ))}
          </div>
        </div>

        {/* Open shifts live */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-white text-sm font-medium">{w('openShifts')}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
              openShifts.length > 0
                ? 'bg-green-500/10 text-green-400 border-green-500/20'
                : 'bg-gray-800 text-gray-500 border-gray-700'
            }`}>{openShifts.length}</span>
          </div>
          {openShifts.length === 0
            ? <p className="text-gray-600 text-xs">{w('noOpenShifts')}</p>
            : openShifts.slice(0, 3).map(s => (
              <div key={s.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-white text-xs font-medium truncate">{s.cashier_name}</p>
                  <p className="text-gray-600 text-[10px]">{w('elapsedFloat', { elapsed: elapsed(s.opened_at, Date.now(), ago), amount: money(s.opening_float, currency) })}</p>
                </div>
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" />
              </div>
            ))
          }
        </div>
      </div>
      )}

      {/* Main grid — A258: Top sellers + Payment methods side by side (owner Overview
          matched the manager Overview, which already paired them). */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Payment split */}
        <Section title={w('paymentMethods')} sub={periodWhen}>
          {!sales?.paymentMethods || Object.keys(sales.paymentMethods).length === 0
            ? <p className="text-gray-600 text-sm">{w('noPayments')}</p>
            : (
              <div className="space-y-2">
                {Object.entries(sales.paymentMethods)
                  .sort(([, a], [, b]) => b - a)
                  .map(([method, amount]) => {
                    const pct = rev > 0 ? Math.round((amount / rev) * 100) : 0;
                    return (
                      <div key={method}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-gray-300 capitalize">{mw.name(method, method.replace(/_/g, ' '))}</span>
                          <span className="text-white font-medium tabular-nums" dir="ltr">
                            {money(amount, currency)} <span className="text-gray-500 font-normal text-xs">{pct}%</span>
                          </span>
                        </div>
                        <div className="h-1 bg-gray-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )
          }
        </Section>

        {/* Top sellers */}
        <Section title={isPetrol ? w('topGrades') : w('topSellers')} live={periodLive} linkTo="/dashboard/reports?tab=items" linkLabel={w('itemMixArrow')}>
          {topProducts.length === 0
            ? <p className="text-gray-600 text-sm">{periodLive ? w('noSalesToday') : w('noSalesPeriod')}</p>
            : (
              <div className="flex flex-col divide-y divide-gray-800">
                {topProducts.map((p, i) => (
                  <div key={p.product_id} className="flex items-center justify-between py-2 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-gray-700 text-xs w-4 flex-shrink-0 tabular-nums">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-white text-sm truncate">{p.name}</p>
                        <p className="text-gray-600 text-xs">{w('qtySold', { qty: p.qty })}</p>
                      </div>
                    </div>
                    <span className="text-white text-sm font-medium flex-shrink-0 tabular-nums">{money(p.revenue, currency)}</span>
                  </div>
                ))}
              </div>
            )
          }
        </Section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Revenue trend */}
        <Section title={w('trend7')} linkTo="/dashboard/reports" linkLabel={w('fullReportArrow')}>
          {(sales?.dailySeries?.length ?? 0) > 0
            ? <MiniBarChart series={sales!.dailySeries} currency={currency} />
            : <p className="text-gray-600 text-sm">{w('noDataYet')}</p>}
        </Section>

        {/* Low stock */}
        <Section title={isPetrol ? w('tankLevels') : w('lowStock')} linkTo={isPetrol ? '/dashboard/reports?tab=wet_stock' : '/dashboard/inventory'} linkLabel={w('manageArrow')}>
          {!activeBranchId
            ? <p className="text-gray-600 text-sm">{w('selectBranchStock')}</p>
            : lowStock.length === 0
              ? <p className="text-gray-600 text-sm flex items-center gap-2"><span className="text-green-400">✓</span> {w('allStockHealthy')}</p>
              : (
                <div className="flex flex-col divide-y divide-gray-800">
                  {lowStock.map(r => {
                    const critical = r.quantity === 0 || r.quantity <= Math.floor(r.low_stock_threshold / 2);
                    return (
                      <div key={r.product_id} className="flex items-center justify-between py-2 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${critical ? 'bg-red-500' : 'bg-amber-400'}`} />
                          <div className="min-w-0">
                            <p className="text-white text-sm truncate">{r.products.name}</p>
                            <p className="text-gray-600 text-xs">{w('thresholdColon', { n: r.low_stock_threshold })}</p>
                          </div>
                        </div>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                          critical ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                            : 'bg-amber-400/10 text-amber-400 border border-amber-400/20'}`}>
                          {w('qtyLeft', { qty: r.quantity })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )
          }
        </Section>
      </div>

      {/* Branch breakdown — multi-branch only */}
      {!activeBranchId && branches && branches.length > 1 && sales?.branchBreakdown?.length ? (
        <Section title={w('branchComparison')} sub={periodWhen} linkTo="/dashboard/branches" linkLabel={w('manageArrow')}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {sales.branchBreakdown
              .sort((a, b) => b.revenue - a.revenue)
              .map((b, i) => {
                const maxRev = sales.branchBreakdown![0]?.revenue ?? 1;
                const pct = Math.round((b.revenue / Math.max(maxRev, 1)) * 100);
                return (
                  <div key={b.branch_id} className="bg-gray-800 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        {i === 0 && <span className="text-[10px] text-amber-400">★</span>}
                        <p className="text-white text-sm font-medium">{b.name}</p>
                      </div>
                      <span className="text-white text-sm font-semibold tabular-nums">{money(b.revenue, currency)}</span>
                    </div>
                    <div className="h-1 bg-gray-700 rounded-full overflow-hidden mb-1">
                      <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-gray-500 text-xs">{w('ordersAvg', { orders: b.orders, avg: money(b.orders > 0 ? b.revenue / b.orders : 0, currency) })}</p>
                  </div>
                );
              })}
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-gray-800">
            <span className="text-gray-500 text-xs">{w('combined', { when: periodWhen })}</span>
            <span className="text-white text-base font-semibold tabular-nums">{money(rev, currency)}</span>
          </div>
        </Section>
      ) : null}
    </div>
  );
}
