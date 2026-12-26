/**
 * OverviewPhone — the owner / manager phone Home (the "money hero"). DashboardLayout's MobileShell renders this inside its
 * <Outlet/> when the route is /dashboard on the Android app; OverviewPage branches to it on isNativeApp(). It is a pure
 * PRESENTATION of the data OverviewPage already loads (live revenue ticker, today's sales, top items, …) — one dashboard,
 * one data path (pos-one-design), reflowed for a phone: one bold number, then quiet stacked sections, no desktop grid.
 *
 * The approved prototype's feel (C:\Users\USER\Documents\Claude Artifacts\zaptill-owner-app-mobile): a gradient money hero
 * with a live dot and a 7-day spark, two calm stat tiles, a payment split, and flat list rows — rendered here with the
 * back office's own colours (A329): the fixed ZapTill teal (swift-*) for links and accents, never the client's theme
 * (action-*); green and red only where they mean something (live, up / down on yesterday, all healthy, a shift open);
 * the payment split in each method's own colour (@zaptill/core/paymentColours), the same as the POS and Reports.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { methodColour } from '@zaptill/core/paymentColours';
import { money, num, elapsed } from '../../lib/format';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_WHEN_WORDS } from '@zaptill/core/words/office/daily/when';   // how long ago, in the page's language
import { useMethodWords } from '@zaptill/ui/methodWords';
import { DAILY_OVERVIEW_WORDS } from '@zaptill/core/words/office/daily/overview';

// Structural shapes of the data OverviewPage passes down (kept local so there is no page↔component coupling).
interface TopProd  { product_id: string; name: string; qty: number; revenue: number }
interface StockR   { product_id: string; quantity: number; low_stock_threshold: number; products: { name: string } }
interface ShiftR   { id: string; cashier_name: string; branch_name: string; opened_at: string; status: string; opening_float: number }
interface BranchR  { branch_id: string; name: string; revenue: number; orders: number }

export interface OverviewPhoneProps {
  currency: string;
  branchLabel: string;
  todayLabel: string;         // the selected window's date line under the hero number
  periodPicker: ReactNode;    // the date / period selector, placed in its own row ABOVE the hero card (so its menu isn't clipped)
  live: boolean;              // today → the live dot + the 60-minute pulse; a past window → settled totals
  compareNote: string;        // what the delta compares against ("vs yesterday", "vs prev. 7d")
  loading: boolean;
  onRefresh: () => void;
  // money
  rev: number; ydRev: number;
  orders: number; ydOrders: number;
  avg: number;
  mpesa: number;
  orders60rev: number; orders60count: number;
  dailySeries: { date: string; revenue: number }[];
  paymentMethods: Record<string, number>;
  topProducts: TopProd[];
  lowStock: StockR[];
  openShifts: ShiftR[];
  branchBreakdown?: BranchR[];
  showBranchBreakdown: boolean;
  hasBranchSelected: boolean;
  isPetrol: boolean;
  // A business-type live panel shown under the hero tiles: the pump monitor (petrol) or the parking bays (parking).
  // Omitted for every other business type. The page owns it so OverviewPhone stays a pure presentation.
  livePanel?: ReactNode;
  // vocabulary (business-type aware, computed by the page)
  topLabel: string;
  ordersLabel: string;
  avgLabel: string;
  lowStockLabel: string;
  lowStockLink: string;
}

// A delta vs yesterday, as a coloured pill. null when there is no prior figure to compare.
function delta(curr: number, prev: number) {
  if (!prev) return null;
  const pct = Math.round(((curr - prev) / prev) * 100);
  return { pct: Math.abs(pct), up: pct >= 0 };
}

// A quiet inline sparkline of the last 7 days' revenue — the hero's one flourish.
function Spark({ series }: { series: { date: string; revenue: number }[] }) {
  const last7 = series.slice(-7);
  if (last7.length < 2) return null;
  const max = Math.max(...last7.map(d => d.revenue), 1);
  const w = 116, h = 40;
  const pts = last7.map((d, i) => {
    const x = (i / (last7.length - 1)) * w;
    const y = h - (d.revenue / max) * (h - 4) - 2;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' L ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" preserveAspectRatio="none" aria-hidden
      className="absolute end-4 bottom-4 opacity-80 rtl:-scale-x-100">
      <path d={`M ${pts}`} stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" className="text-green-400" />
    </svg>
  );
}

function DeltaPill({ d, note }: { d: { pct: number; up: boolean } | null; note: string }) {
  if (!d) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[13px] font-bold px-2.5 py-1 rounded-full ${
      d.up ? 'text-green-400 bg-green-500/10' : 'text-red-400 bg-red-500/10'}`}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d={d.up ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'} />
      </svg>
      {d.pct}% {note}
    </span>
  );
}

function SectionTitle({ children, link, linkLabel }: { children: React.ReactNode; link?: string; linkLabel?: string }) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  return (
    <div className="flex items-baseline justify-between mt-6 mb-2.5 px-0.5">
      <h2 className="text-[13px] font-bold text-gray-400">{children}</h2>
      {link && <Link to={link} className="text-[13px] font-semibold text-swift-text">{linkLabel ?? w('seeAll')}</Link>}
    </div>
  );
}

// A payment method's own colour (M-Pesa green, cash amber, card blue, a custom tender by its code) — one palette for the POS,
// Reports and this split (A439).
const payColour = (method: string) => methodColour(method.toLowerCase().replace(/\s+/g, '_')).dot;

export default function OverviewPhone(p: OverviewPhoneProps) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  const ago = useWords(DAILY_WHEN_WORDS);
  const mw = useMethodWords();
  const revDelta = delta(p.rev, p.ydRev);
  const ordDelta = delta(p.orders, p.ydOrders);
  const payEntries = Object.entries(p.paymentMethods ?? {}).sort(([, a], [, b]) => b - a);
  const mpesaPct = p.rev > 0 ? Math.round((p.mpesa / p.rev) * 100) : 0;

  return (
    <div className="px-4 pt-3 pb-6">

      {/* ── Date / period selector — ABOVE the card so its drop-down menu is never clipped by the hero's overflow-hidden ── */}
      <div className="flex items-center justify-between mb-3">
        {p.periodPicker}
        <button onClick={p.onRefresh} disabled={p.loading} aria-label={w('refreshArrow')}
          className="h-8 w-8 -me-1 grid place-items-center rounded-lg text-gray-500 active:bg-white/5 disabled:opacity-40">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            className={p.loading ? 'animate-spin' : ''}><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" /></svg>
        </button>
      </div>

      {/* ── Money hero — the one bold thing ──────────────────────────────── */}
      <section className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-gray-800 to-gray-900 border border-gray-800">
        <p className="leading-none font-extrabold tracking-tight text-white">
          <span className="text-lg font-bold text-gray-400 me-1.5 align-baseline">{p.currency}</span>
          <span className="text-[44px]">{num(p.rev)}</span>
        </p>
        <div className="mt-2.5">
          <DeltaPill d={revDelta} note={p.compareNote} />
        </div>
        <Spark series={p.dailySeries} />
        <p className="mt-3 text-[12px] font-medium text-gray-500">{p.branchLabel} · {p.todayLabel}</p>
      </section>

      {/* ── Two calm tiles ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <div className="rounded-2xl p-4 bg-gray-900 border border-gray-800">
          <p className="text-[13px] font-semibold text-gray-400">{p.ordersLabel}</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-white tabular-nums">{p.orders}</p>
          {ordDelta && <p className={`mt-0.5 text-xs font-semibold ${ordDelta.up ? 'text-green-400' : 'text-red-400'}`}>{ordDelta.up ? '▲' : '▼'} {ordDelta.pct}% {p.compareNote}</p>}
        </div>
        <div className="rounded-2xl p-4 bg-gray-900 border border-gray-800">
          <p className="text-[13px] font-semibold text-gray-400">{p.avgLabel}</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-white tabular-nums" dir="ltr">{money(p.avg, p.currency)}</p>
          <p className="mt-0.5 text-xs font-semibold text-gray-600">{p.isPetrol ? w('perFill') : w('perOrder')}</p>
        </div>
      </div>

      {/* ── Business-type live panel — pumps (petrol) or bays (parking) ──── */}
      {p.livePanel && <div className="mt-3">{p.livePanel}</div>}

      {/* ── Last 60 minutes — live pulse (today only) ────────────────────── */}
      {p.live && p.orders60count > 0 && (
        <div className="mt-3 rounded-2xl p-4 bg-gray-900 border border-gray-800 flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[13px] font-semibold text-gray-400">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" /> {w('last60')}
            </p>
            <p className="mt-1 text-lg font-bold text-white tabular-nums">{money(p.orders60rev, p.currency)}</p>
          </div>
          <span className="text-sm font-semibold text-gray-500 tabular-nums">{w(p.isPetrol ? 'fillsN' : 'ordersN', { count: p.orders60count })}</span>
        </div>
      )}

      {/* ── How they paid ────────────────────────────────────────────────── */}
      <SectionTitle>{w('howTheyPaid')}</SectionTitle>
      <div className="rounded-2xl px-4 bg-gray-900 border border-gray-800">
        {payEntries.length === 0 ? (
          <p className="py-4 text-sm text-gray-600">{p.live ? w('noPaymentsToday') : w('noPaymentsPeriod')}</p>
        ) : payEntries.map(([method, amount]) => {
          const pct = p.rev > 0 ? Math.round((amount / p.rev) * 100) : 0;
          return (
            <div key={method} className="flex items-center gap-3 py-3 border-b border-gray-800 last:border-b-0">
              <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: payColour(method) }} />
              <span className="font-semibold text-gray-200 capitalize">{mw.name(method, method.replace(/_/g, ' '))}</span>
              <span className="ms-auto font-bold text-white tabular-nums" dir="ltr">{money(amount, p.currency)}</span>
              <span className="w-10 text-end text-[12.5px] font-semibold text-gray-500 tabular-nums">{pct}%</span>
            </div>
          );
        })}
      </div>

      {/* ── Top items ────────────────────────────────────────────────────── */}
      <SectionTitle link="/dashboard/reports?tab=items" linkLabel={w('itemMix')}>{p.topLabel}</SectionTitle>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {p.topProducts.length === 0 ? (
          <p className="px-4 py-4 text-sm text-gray-600">{p.live ? w('noSalesToday') : w('noSalesPeriod')}</p>
        ) : p.topProducts.map((t, i) => (
          <div key={t.product_id} className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-800 last:border-b-0">
            <span className="w-5 text-center font-extrabold text-gray-600 flex-shrink-0 tabular-nums">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white truncate">{t.name}</p>
              <p className="text-[13px] text-gray-500">{w('qtySold', { qty: t.qty })}</p>
            </div>
            <span className="font-bold text-white flex-shrink-0 tabular-nums">{money(t.revenue, p.currency)}</span>
          </div>
        ))}
      </div>

      {/* ── Low stock ────────────────────────────────────────────────────── */}
      <SectionTitle link={p.lowStockLink} linkLabel={w('manage')}>{p.lowStockLabel}</SectionTitle>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {!p.hasBranchSelected ? (
          <p className="px-4 py-4 text-sm text-gray-600">{w('pickBranchStock')}</p>
        ) : p.lowStock.length === 0 ? (
          <p className="px-4 py-4 text-sm text-gray-500 flex items-center gap-2"><span className="text-green-400">✓</span> {w('allStockHealthy')}</p>
        ) : p.lowStock.map(r => {
          const critical = r.quantity === 0 || r.quantity <= Math.floor(r.low_stock_threshold / 2);
          return (
            <div key={r.product_id} className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-800 last:border-b-0">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${critical ? 'bg-red-500' : 'bg-amber-400'}`} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white truncate">{r.products?.name ?? '—'}</p>
                <p className="text-[13px] text-gray-500">{w('threshold', { n: r.low_stock_threshold })}</p>
              </div>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex-shrink-0 ${
                critical ? 'bg-red-500/10 text-red-400' : 'bg-amber-400/10 text-amber-400'}`}>{w('qtyLeft', { qty: r.quantity })}</span>
            </div>
          );
        })}
      </div>

      {/* ── Open shifts ──────────────────────────────────────────────────── */}
      <SectionTitle>{w('openShifts')}</SectionTitle>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {p.openShifts.length === 0 ? (
          <p className="px-4 py-4 text-sm text-gray-600">{w('noOpenShifts')}</p>
        ) : p.openShifts.map(s => (
          <div key={s.id} className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-800 last:border-b-0">
            <span className="w-2 h-2 rounded-full bg-green-400 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white truncate">{s.cashier_name}</p>
              <p className="text-[13px] text-gray-500 truncate">{s.branch_name} · {elapsed(s.opened_at, Date.now(), ago)}</p>
            </div>
            <span className="text-[13px] font-semibold text-gray-500 flex-shrink-0 tabular-nums">{w('float', { amount: money(s.opening_float, p.currency) })}</span>
          </div>
        ))}
      </div>

      {/* ── Branches today (all-branches view, multi-branch only) ────────── */}
      {p.showBranchBreakdown && (p.branchBreakdown?.length ?? 0) > 0 && (() => {
        const rows = [...p.branchBreakdown!].sort((a, b) => b.revenue - a.revenue);
        const maxRev = rows[0]?.revenue ?? 1;
        return (
          <>
            <SectionTitle link="/dashboard/branches" linkLabel={w('manage')}>{w('branchesToday')}</SectionTitle>
            <div className="rounded-2xl p-4 bg-gray-900 border border-gray-800 space-y-3.5">
              {rows.map((b, i) => {
                const pct = Math.round((b.revenue / Math.max(maxRev, 1)) * 100);
                return (
                  <div key={b.branch_id}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {i === 0 && <span className="text-[11px] text-amber-400">★</span>}
                        <span className="font-semibold text-white truncate">{b.name}</span>
                      </span>
                      <span className="font-bold text-white flex-shrink-0 tabular-nums">{money(b.revenue, p.currency)}</span>
                    </div>
                    <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-swift rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-[12.5px] text-gray-500">{w('ordersAvg', { orders: b.orders, avg: money(b.orders > 0 ? b.revenue / b.orders : 0, p.currency) })}</p>
                  </div>
                );
              })}
            </div>
          </>
        );
      })()}

      <p className="mt-6 text-center text-[11px] text-gray-600 select-none">
        {p.live ? w('updatesLive') : w('tapDate')}
      </p>
    </div>
  );
}
