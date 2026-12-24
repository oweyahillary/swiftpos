/**
 * areas.tsx — A561: the Analytics page's "Dig into the details" tiles and the three new areas.
 *
 * The owner, on A558's tab row (2026-10-22): "this menu here its hidden it looks like all item in the page". The tabs are
 * now TILES — an icon, the name, ONE live figure as the hook ("4 stars · 2 dogs", "2 items run out this week") and an
 * amber "To do" badge when a "Do this next" card or a warning points there — in a role=tablist (arrow keys, Home / End,
 * a visible focus ring). The open tile is teal-bordered and raised. Desktop: four across, wrapping; a phone: one row that
 * scrolls sideways with the next tile partly in view and a fade at the edge. While the owner scrolls inside an area a
 * compact copy of the bar sticks to the top (the one sticky element; below the dashboard's phone header) to switch
 * without scrolling back.
 *
 * The areas: Stock ("How fast your stock goes"), Customers ("Who comes back") and Costs ("What each sale really earns",
 * with "Set these costs to see your real margins" at the top when items have no cost). Every table is the top 10 and
 * says so; no text here ever suggests a price rise (A560).
 * A565: Branches (the owner or a partner of every branch, two or more branches) — the branches side by side (a report:
 * numbers) and the stock moves to consider (recommendations in words: no quantity, no KES — the owner decides how much).
 * A575: each business type's words (lib/analyticsTerms.ts analyticsWords) — a shop's tile reads "Product performance" and
 * its Costs area "Cost of sales", "items you sell"; a restaurant or café keeps "Menu engineering" and "Food cost".
 * Multilingual phase 4: the words come from REPORTS_AREAS_WORDS (useWords) in the page's language. Phase 5 (part C): the
 * cloud's own sentences (the tiles' figures, notes, reasons, the why of a move) are said in it too (@zaptill/ui/serverWords
 * useServerSay — the phrase the cloud sends beside its English, else the words found in the lists, else the English).
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as fmt from '../../lib/format';
import { DESK } from '../../components/RowMore';
import { useWords } from '@zaptill/ui/i18n';
import { useServerSay } from '@zaptill/ui/serverWords';   // multilingual phase 5
import type { Phrase } from '@zaptill/core/words/server/screen/phrase';
import { REPORTS_AREAS_WORDS } from '@zaptill/core/words/office/reports/areas';
import { REPORTS_CHARTS_WORDS } from '@zaptill/core/words/office/reports/charts';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { type ChartPalette, type OrderTypeKey } from './chartPalette';
import { capRows, changeCell, daysLeftWords, nextArea, type AreaHook, type AreaKey, type Tr } from './chartMath';
import { ChartCard, Legend, OrderMixBars, AvgBillLine, type MixBucket } from './charts';
import { analyticsWords, type AnalyticsWords } from '@zaptill/core/analyticsTerms';

const TOP = 10;
const pc = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
type AK = keyof typeof REPORTS_AREAS_WORDS.en;
type CK = keyof typeof REPORTS_CHARTS_WORDS.en;
/** the charts' words as the chartMath helpers take them (changeCell, daysLeftWords) */
const useChartTr = () => useWords(REPORTS_CHARTS_WORDS) as unknown as Tr;

// ── The tiles ─────────────────────────────────────────────────────────────────

/** Each area's icon; its name is the word a_<area> (REPORTS_AREAS_WORDS). */
export const AREA_META: Record<AreaKey, { icon: string }> = {
  menu: { icon: 'M4 6h16M4 12h16M4 18h10' },
  heatmap: { icon: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z' },
  leaks: { icon: 'M12 3c3 4.5 6 7.8 6 11a6 6 0 0 1-12 0c0-3.2 3-6.5 6-11Z' },
  credit: { icon: 'M3 6h18v12H3zM3 10h18M7 15h4' },
  stock: { icon: 'M3 7.5 12 3l9 4.5-9 4.5-9-4.5ZM3 7.5v9L12 21l9-4.5v-9M12 12v9' },
  branches: { icon: 'M3 21h18M5 21V8l5-3v16M14 21V11l5-2v12' },
  customers: { icon: 'M16 20v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM21 20v-1a3 3 0 0 0-2.5-3M16.5 5.2a3 3 0 0 1 0 5.6' },
  costs: { icon: 'M16.5 7.5H10a2.75 2.75 0 0 0 0 5.5h4a2.75 2.75 0 0 1 0 5.5H7M12 4v3.5M12 18.5V20' },
};

function AreaIcon({ d, active }: { d: string; active: boolean }) {
  return (
    <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${active ? 'bg-swift-strong text-white' : 'bg-gray-800 text-gray-300'}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </span>
  );
}

/**
 * The "Dig into the details" tiles. `areas` is the order shown (visibleAreas), `hooks` the cloud's figure per area (none
 * yet: the tile shows its name only). A compact copy sticks while the owner scrolls inside the open area (`children`).
 */
export function AreaTiles({ areas, hooks, active, onPick, stickyTop, children, labels }: {
  areas: AreaKey[]; hooks: Partial<Record<AreaKey, AreaHook>> | null; active: AreaKey; onPick: (a: AreaKey) => void;
  /** A575: a tile's name in the business type's words ("Product performance" at a shop) */
  labels?: Partial<Record<AreaKey, string>>;
  /** the sticky bar's top: below the dashboard's own sticky header on a phone */
  stickyTop: string; children: ReactNode;
}) {
  const say = useServerSay();   // multilingual phase 5: each tile's figure
  const w = useWords(REPORTS_AREAS_WORDS);
  const name = (a: AreaKey) => labels?.[a] ?? w(`a_${a}` as AK);
  const refs = useRef<Partial<Record<AreaKey, HTMLButtonElement | null>>>({});
  const gridRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [gridOut, setGridOut] = useState(false);
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // shown only once the tiles have scrolled up out of view (not while they are still below it)
    const io = new IntersectionObserver(([e]) => setGridOut(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  function key(e: KeyboardEvent<HTMLButtonElement>) {
    const to = nextArea(areas, active, e.key);
    if (to === active) return;
    e.preventDefault();
    onPick(to);
    refs.current[to]?.focus();
  }
  function quick(a: AreaKey) {
    onPick(a);
    contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-white">{w('digTitle')}</h2>
        <p className="text-sm text-gray-400">{w('digSub')}</p>
      </div>
      <div className="relative print:hidden">
        <div ref={gridRef} role="tablist" aria-label={w('tilesAria')} data-testid="analytics-tiles"
          className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1 -mx-1 px-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
          {areas.map((a) => {
            const on = a === active;
            const h = hooks?.[a];
            return (
              <button key={a} ref={(el) => { refs.current[a] = el; }} role="tab" id={`area-tab-${a}`} aria-selected={on} aria-controls="area-panel"
                tabIndex={on ? 0 : -1} onClick={() => onPick(a)} onKeyDown={key} data-area={a} data-active={on ? 'true' : undefined}
                className={`snap-start flex-shrink-0 w-[44%] min-[480px]:w-[31%] sm:w-auto text-start rounded-xl border p-3 flex flex-col gap-2 transition
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-swift focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950
                  ${on ? 'border-swift bg-gray-800 shadow-lg shadow-black/30 -translate-y-0.5' : 'border-gray-800 bg-gray-900 hover:border-gray-600 hover:bg-gray-800/50'}`}>
                <span className="flex items-start justify-between gap-2 w-full">
                  <AreaIcon d={AREA_META[a].icon} active={on} />
                  {h?.alert && <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-400" data-testid="area-alert">{w('toDo')}</span>}
                </span>
                <span className={`text-sm font-semibold leading-tight ${on ? 'text-white' : 'text-gray-200'}`}>{name(a)}</span>
                <span className="text-xs text-gray-400 leading-snug min-h-[2rem]" data-testid="area-hook">{h ? say(h.text, h.say as Phrase | undefined) : ' '}</span>
              </button>
            );
          })}
        </div>
        {/* a phone: the row scrolls — a fade at the edge says there is more */}
        <div aria-hidden className="sm:hidden pointer-events-none absolute end-0 top-0 bottom-1 w-8 bg-gradient-to-l rtl:bg-gradient-to-r from-gray-950 to-transparent" />
      </div>

      <div ref={contentRef} className="scroll-mt-16 space-y-3">
        {/* the one sticky element: a compact copy of the tiles while scrolling inside the open area */}
        <div className={`sticky ${stickyTop} z-10 -mx-1 px-1 py-2 bg-gray-950 border-b border-gray-800 print:hidden ${gridOut ? '' : 'hidden'}`}
          data-testid="analytics-tiles-compact">
          <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label={w('switchArea')}>
            {areas.map((a) => (
              <button key={a} onClick={() => quick(a)} aria-pressed={a === active}
                className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap border focus:outline-none focus-visible:ring-2 focus-visible:ring-swift
                  ${a === active ? 'border-swift bg-swift-strong text-white' : 'border-gray-700 text-gray-300 hover:text-white'}`}>
                {name(a)}{hooks?.[a]?.alert ? ' •' : ''}
              </button>
            ))}
          </div>
        </div>
        <div id="area-panel" role="tabpanel" aria-labelledby={`area-tab-${active}`} className="space-y-3">{children}</div>
      </div>
    </div>
  );
}

// ── Pieces ────────────────────────────────────────────────────────────────────

function CapNote({ shown, total, by }: { shown: number; total: number; by: string }) {
  const w = useWords(REPORTS_AREAS_WORDS);
  if (total <= shown) return null;
  return <p className="px-3 py-2 text-[11px] text-gray-500 border-t border-gray-800" data-testid="analytics-cap">{w('capNote', { shown, total, by })}</p>;
}
function Stat({ label, value, sub, testId, ltr }: { label: string; value: string; sub?: string; testId?: string; ltr?: boolean }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 min-w-0" data-testid={testId}>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-xl font-semibold text-white mt-0.5 tabular-nums truncate"><span dir={ltr ? 'ltr' : undefined}>{value}</span></p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">{sub}</p>}
    </div>
  );
}
function Table({ title, sub, testId, children }: { title: string; sub?: string; testId?: string; children: ReactNode }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden min-w-0" data-testid={testId}>
      <div className="px-3 pt-3">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {sub && <p className="text-xs text-gray-500">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
const th = 'p-2 font-medium';
/** an amount or a quantity, kept left to right in an Arabic page */
const Num = ({ children }: { children: ReactNode }) => <span dir="ltr">{children}</span>;

// ── Stock ─────────────────────────────────────────────────────────────────────

export interface StockItem {
  kind: 'product' | 'ingredient'; id: string | null; name: string; unit: string | null; used: number; sold: number; wasted: number;
  prevUsed: number; change: number | null; perDay: number; onHand: number | null; daysLeft: number | null; wasteShare: number | null;
}
export interface StockAnswer {
  days: number; items: StockItem[]; runOut: StockItem[]; runOutTotal: number; wasted: StockItem[]; wastedTotal: number;
  onHandKnown: boolean; note: string | null; covers: string;
}
const unit = (x: StockItem) => (x.unit ? ` ${x.unit}` : '');
const daysTone = (d: number | null) => (d === null ? 'text-gray-500' : d < 3 ? 'text-red-400 font-semibold' : d < 7 ? 'text-amber-400 font-semibold' : 'text-gray-300');

export function StockSection({ s }: { s: StockAnswer }) {
  const w = useWords(REPORTS_AREAS_WORDS);
  const cw = useChartTr();
  const say = useServerSay();
  if (!s.items.length) return <p className="text-sm text-gray-500">{w('stockNone')}</p>;
  const most = capRows(s.items, TOP);
  return (
    <div className="space-y-4" data-testid="analytics-stock">
      {s.note && <p className="text-sm text-amber-400" data-testid="analytics-stock-branch-note">{say(s.note)}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        {s.onHandKnown ? (
          <Table title={w('runOutTitle')} sub={w('runOutSub')} testId="analytics-run-out">
            {s.runOut.length === 0 ? <p className="p-3 text-sm text-gray-500">{w('runOutNone')}</p> : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                  <th className={`${th} text-start`}>{w('item')}</th><th className={`${th} text-end`}>{w('left')}</th><th className={`${th} text-end ${DESK}`}>{w('usedADay')}</th>
                  <th className={`${th} text-end`}>{w('lasts')}</th><th className={`${th} text-end ${DESK}`}>{w('useVsBefore')}</th>
                </tr></thead>
                <tbody>
                  {s.runOut.map((x) => (
                    <tr key={`${x.kind}-${x.id ?? x.name}`} className="border-b border-gray-800 last:border-0">
                      <td className="p-2 text-white">{x.name}{x.kind === 'ingredient' && <span className="block text-[11px] text-gray-500">{w('ingredient')}</span>}</td>
                      <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.qty(x.onHand ?? 0, 1)}{unit(x)}</Num></td>
                      <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{fmt.qty(x.perDay, 1)}</Num></td>
                      <td className={`p-2 text-end whitespace-nowrap ${daysTone(x.daysLeft)}`}>{daysLeftWords(x.daysLeft, cw)}</td>
                      <td className={`p-2 text-end text-gray-400 ${DESK}`}><Num>{changeCell(x.change, x.prevUsed, cw)}</Num></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
            <CapNote shown={s.runOut.length} total={s.runOutTotal} by={w('bySoonest')} />
          </Table>
        ) : (
          <Table title={w('usedMostTitle')} sub={w('usedMostSub')} testId="analytics-used-most">
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                <th className={`${th} text-start`}>{w('item')}</th><th className={`${th} text-end`}>{w('used')}</th><th className={`${th} text-end`}>{w('aDay')}</th><th className={`${th} text-end ${DESK}`}>{w('useVsBefore')}</th>
              </tr></thead>
              <tbody>
                {most.rows.map((x) => (
                  <tr key={`${x.kind}-${x.id ?? x.name}`} className="border-b border-gray-800 last:border-0">
                    <td className="p-2 text-white">{x.name}</td>
                    <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.qty(x.used, 1)}{unit(x)}</Num></td>
                    <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.qty(x.perDay, 1)}</Num></td>
                    <td className={`p-2 text-end text-gray-400 ${DESK}`}><Num>{changeCell(x.change, x.prevUsed, cw)}</Num></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <CapNote shown={most.rows.length} total={most.total} by={w('byUsed')} />
          </Table>
        )}
        <Table title={w('wastedTitle')} sub={w('wastedSub')} testId="analytics-wasted">
          {s.wasted.length === 0 ? <p className="p-3 text-sm text-gray-500">{w('wastedNone')}</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                <th className={`${th} text-start`}>{w('item')}</th><th className={`${th} text-end ${DESK}`}>{w('used')}</th><th className={`${th} text-end`}>{w('thrownAway')}</th><th className={`${th} text-end`}>{w('share')}</th>
              </tr></thead>
              <tbody>
                {s.wasted.map((x) => (
                  <tr key={`${x.kind}-${x.id ?? x.name}`} className="border-b border-gray-800 last:border-0">
                    <td className="p-2 text-white">{x.name}</td>
                    <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{fmt.qty(x.used, 1)}{unit(x)}</Num></td>
                    <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.qty(x.wasted, 1)}</Num></td>
                    <td className={`p-2 text-end ${(x.wasteShare ?? 0) >= 0.15 ? 'text-amber-400 font-semibold' : 'text-gray-300'}`}><Num>{pc(x.wasteShare)}</Num></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <CapNote shown={s.wasted.length} total={s.wastedTotal} by={w('byWasteShare')} />
        </Table>
      </div>
      <p className="text-xs text-gray-500">{w('stockFoot', { days: s.days })} {say(s.covers)}</p>
    </div>
  );
}

// ── Customers ─────────────────────────────────────────────────────────────────

export interface CustomerLine { customerId: string; name: string; phone: string | null; visits: number; spend: number; lastVisit: string | null; visits90: number; gap: number | null; daysSince: number | null }
export interface CustomersAnswer {
  customersHidden: boolean;
  now: { orders: number; customers: number; newCustomers: number; returning: number };
  prev: { customers: number; newCustomers: number; returning: number };
  change: { customers: number | null; newCustomers: number | null; returning: number | null };
  coverage: { share: number | null; low: boolean; note: string | null };
  top: CustomerLine[]; totalCustomers: number; frequency: { regulars: number; medianGap: number | null };
  lapsed: CustomerLine[]; avgBill: { customer: number | null; walkIn: number | null };
  mix: MixBucket[]; byWeek: boolean; mixTotals: { key: OrderTypeKey; label: string; orders: number; share: number }[];
}

export function CustomersSection({ c, p, currency }: { c: CustomersAnswer; p: ChartPalette; currency: string }) {
  const w = useWords(REPORTS_AREAS_WORDS);
  const say = useServerSay();
  const ch = useWords(REPORTS_CHARTS_WORDS);
  const cw = ch as unknown as Tr;
  const m0 = (n: number | null) => fmt.money(n, currency, { decimals: 0, blank: '—' });
  const vsBefore = (now: number, prev: number, change: number | null) =>
    change === null ? (prev === 0 && now > 0 ? w('noneBefore') : w('noEarlier')) : w('onBefore', { change: changeCell(change, prev, cw), prev: fmt.num(prev) });
  const lapsed = capRows(c.lapsed, TOP);
  const otName = (k: OrderTypeKey) => ch(`ot_${k}` as CK);
  return (
    <div className="space-y-4" data-testid="analytics-customers">
      {c.customersHidden ? (
        <p className="text-sm text-gray-400">{w('namesHidden')}</p>
      ) : (
        <>
          {c.coverage.note && <p className="text-sm text-amber-400" data-testid="analytics-coverage-note">{say(c.coverage.note)}</p>}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Stat label={w('custCame')} value={fmt.num(c.now.customers)} sub={vsBefore(c.now.customers, c.prev.customers, c.change.customers)} ltr />
            <Stat label={w('newThis')} value={fmt.num(c.now.newCustomers)} sub={w('firstVisit')} ltr />
            <Stat label={w('cameBack')} value={fmt.num(c.now.returning)} sub={vsBefore(c.now.returning, c.prev.returning, c.change.returning)} ltr />
            <Stat label={w('avgBill')} value={m0(c.avgBill.customer)} sub={w('withCustomer', { walkIn: m0(c.avgBill.walkIn) })} ltr />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Table title={w('lapsedTitle')} sub={c.frequency.regulars ? w('regularsSub', { count: c.frequency.regulars, gap: Math.round(c.frequency.medianGap ?? 0) }) : w('noRegulars')} testId="analytics-lapsed">
              {lapsed.rows.length === 0 ? <p className="p-3 text-sm text-gray-500">{w('lapsedNone')}</p> : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                    <th className={`${th} text-start`}>{w('customer')}</th><th className={`${th} text-end`}>{w('usuallyEvery')}</th><th className={`${th} text-end`}>{w('lastCame')}</th><th className={`${th} text-end ${DESK}`}>{w('visits90')}</th>
                  </tr></thead>
                  <tbody>
                    {lapsed.rows.map((x) => (
                      <tr key={x.customerId} className="border-b border-gray-800 last:border-0">
                        <td className="p-2 text-white">{x.name}{x.phone && <span className="block text-[11px] text-gray-500" dir="ltr">{x.phone}</span>}</td>
                        <td className="p-2 text-end text-gray-300">{w('everyDays', { count: Math.round(x.gap ?? 0) })}</td>
                        <td className="p-2 text-end text-amber-400 font-semibold whitespace-nowrap">{w('daysAgo', { count: x.daysSince ?? 0 })}</td>
                        <td className={`p-2 text-end text-gray-300 ${DESK}`}>{x.visits90}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
              <CapNote shown={lapsed.rows.length} total={lapsed.total} by={w('byRegular')} />
            </Table>
            <Table title={w('bestTitle')} sub={w('bestSub')} testId="analytics-top-customers">
              {c.top.length === 0 ? <p className="p-3 text-sm text-gray-500">{w('bestNone')}</p> : (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                    <th className={`${th} text-start`}>{w('customer')}</th><th className={`${th} text-end`}>{w('visits')}</th><th className={`${th} text-end`}>{w('spent')}</th><th className={`${th} text-end ${DESK}`}>{w('lastVisit')}</th>
                  </tr></thead>
                  <tbody>
                    {c.top.map((x) => (
                      <tr key={x.customerId} className="border-b border-gray-800 last:border-0">
                        <td className="p-2 text-white">{x.name}</td>
                        <td className="p-2 text-end text-gray-300">{x.visits}</td>
                        <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{m0(x.spend)}</Num></td>
                        <td className={`p-2 text-end text-gray-400 whitespace-nowrap ${DESK}`}>{x.lastVisit ? fmt.dateShort(`${x.lastVisit}T12:00:00`) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
              <CapNote shown={c.top.length} total={c.totalCustomers} by={w('bySpent')} />
            </Table>
          </div>
        </>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title={w('mixTitle')} sub={c.byWeek ? w('mixSubWeek') : w('mixSubDay')} testId="analytics-order-mix-card"
          legend={<Legend items={c.mixTotals.map((t) => ({ label: otName(t.key), colour: p.orderTypes[t.key], value: pc(t.share) }))} />}>
          {c.mixTotals.length ? <OrderMixBars mix={c.mix} p={p} /> : <p className="text-sm text-gray-500 py-6 text-center">{w('noOrders')}</p>}
          {c.mixTotals.length > 0 && (
            <ul className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1 text-xs">
              {c.mixTotals.map((t) => <li key={t.key} className="text-gray-400">{otName(t.key)} <span className="text-white font-semibold tabular-nums">{fmt.num(t.orders)}</span></li>)}
            </ul>
          )}
        </ChartCard>
        <ChartCard title={w('avgBill')} sub={c.byWeek ? w('avgSubWeek') : w('avgSubDay')} testId="analytics-avg-bill-card">
          {c.mixTotals.length ? <AvgBillLine mix={c.mix} p={p} currency={currency} /> : <p className="text-sm text-gray-500 py-6 text-center">{w('noOrders')}</p>}
        </ChartCard>
      </div>
      {!c.customersHidden && <p className="text-xs text-gray-500">{w('custFoot')}</p>}
    </div>
  );
}

// ── Costs ─────────────────────────────────────────────────────────────────────

export interface CostsAnswer {
  days: number;
  foodCost: { now: number | null; prev: number | null; change: number | null; costedShare: number | null; movers: { name: string; now: number; prev: number }[] };
  thin: { productId: string | null; name: string; qty: number; avgPrice: number; unitCost: number; unitMargin: number; marginPct: number; topIngredient: string | null }[];
  thinTotal: number;
  rises: { ingredientId: string | null; name: string; unit: string | null; from: number; to: number; change: number; usedIn: number; products: { name: string }[]; extraMonth: number }[];
  risesTotal: number; historyNote: string;
  noCost: { items: { productId: string | null; name: string; category: string | null; qty: number; revenue: number }[]; total: number; revenue: number; share: number | null; unsold: number; unsoldNames: string[] };
}
const SET_COSTS = '/dashboard/products?costs=1';
const fine = (n: number, currency: string) => fmt.money(n, currency, { decimals: Math.abs(n) < 100 && Math.round(n * 100) % 100 !== 0 ? 2 : 0 });

/** "Set these costs to see your real margins" — every item sold with no cost, the most sold first (owner: links to set it). */
function NoCostList({ n, ownerView, currency, words, food }: { n: CostsAnswer['noCost']; ownerView: boolean; currency: string; words: AnalyticsWords; food: boolean }) {
  const w = useWords(REPORTS_AREAS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const more = n.total - n.items.length;
  return (
    <section className="bg-gray-900 border border-amber-500/40 rounded-xl overflow-hidden" aria-label={w('noCostAria')} data-testid="analytics-no-cost">
      <div className="px-3 pt-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-white">{w('noCostTitle')}</h3>
          <p className="text-sm text-gray-300">
            {w('noCostShare', { pct: pc(n.share) })}
          </p>
        </div>
        {ownerView
          ? <Link to={SET_COSTS} className="px-3 py-1.5 rounded-lg text-sm bg-swift-strong hover:bg-swift-deep text-white whitespace-nowrap print:hidden" data-testid="analytics-set-costs">{w('setCosts')}</Link>
          : <p className="text-xs text-gray-500">{w('askOwner')}</p>}
      </div>
      <div className="overflow-x-auto mt-2"><table className="w-full text-sm">
        <thead><tr className="text-gray-500 text-start text-xs border-y border-gray-800">
          <th className={`${th} text-start`}>{w('item')}</th><th className={`${th} text-start ${DESK}`}>{c('category')}</th><th className={`${th} text-end`}>{w('sold')}</th><th className={`${th} text-end`}>{w('sales')}</th>
          {ownerView && <th className={`${th} relative print:hidden`}><span className="sr-only">{w('setItsCost')}</span></th>}
        </tr></thead>
        <tbody>
          {n.items.map((x) => (
            <tr key={x.productId ?? x.name} className="border-b border-gray-800 last:border-0">
              <td className="p-2 text-white">{x.name}</td>
              <td className={`p-2 text-gray-400 ${DESK}`}>{x.category ?? '—'}</td>
              <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.qty(x.qty)}</Num></td>
              <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.money(x.revenue, currency, { decimals: 0 })}</Num></td>
              {ownerView && <td className="p-2 text-end print:hidden"><Link to={`/dashboard/products?q=${encodeURIComponent(x.name)}`} className="text-xs text-swift-text hover:underline whitespace-nowrap">{w('setCost')}</Link></td>}
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="px-3 py-2 text-[11px] text-gray-500 border-t border-gray-800" data-testid="analytics-no-cost-more">
        {more > 0 ? `${w('noCostMore', { shown: n.items.length, total: n.total, more })} ` : ''}
        {n.unsold > 0 ? w('noCostUnsold', { count: n.unsold, list: words.onYourList }) : ''}
        {' '}{food ? w('costIsFood') : w('costIsShop')}
      </p>
    </section>
  );
}

/**
 * The Costs area. `words` = the business type's words as shown (useAnalyticsWords), `food` = a food-service business
 * (isFoodService). Left out (a test rendering the English): the English words, and food read off them.
 */
export function CostsSection({ c, ownerView, currency, words, food: foodIn }: { c: CostsAnswer; ownerView: boolean; currency: string; words?: AnalyticsWords; food?: boolean }) {
  const t = useWords(REPORTS_AREAS_WORDS);
  const say = useServerSay();
  const co = useWords(OFFICE_COMMON_WORDS);
  const f = c.foodCost;
  const w = words ?? analyticsWords(null);   // A575: a shop's "Cost of sales"; a restaurant's "Food cost"
  const food = foodIn ?? w.costOfSales === analyticsWords('restaurant').costOfSales;
  const pts = f.change === null ? null : Math.round(f.change * 1000) / 10;
  return (
    <div className="space-y-4" data-testid="analytics-costs">
      {c.noCost.total > 0 && <NoCostList n={c.noCost} ownerView={ownerView} currency={currency} words={w} food={food} />}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Stat label={w.costOfSales} value={pc(f.now)} testId="analytics-food-cost" ltr
          sub={pts === null ? t(food ? 'ofEveryFood' : 'ofEveryShop', { currency }) : pts === 0 ? t('samePrev', { prev: pc(f.prev) })
            : t(pts > 0 ? 'upPts' : 'downPts', { count: Math.abs(pts), prev: pc(f.prev) })} />
        <Stat label={t('costedShare')} value={pc(f.costedShare)} sub={t('costedSub', { cost: w.costOfSales })} ltr />
        <Stat label={t('movers')} value={f.movers.length ? f.movers[0].name : t('none')} sub={f.movers.length > 1 ? t('moversThen', { names: f.movers.slice(1).map((x) => x.name).join(', '), bill: w.costBill })
          : f.movers.length ? t('moversOne', { bill: w.costBill }) : t('moversNone', { bill: w.costBill })} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Table title={t('thinTitle')} sub={w.thinCheck} testId="analytics-thin">
          {c.thin.length === 0 ? <p className="p-3 text-sm text-gray-500">{t('thinNone')}</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                <th className={`${th} text-start`}>{t('item')}</th><th className={`${th} text-end ${DESK}`}>{t('sold')}</th><th className={`${th} text-end ${DESK}`}>{t('sellsFor')}</th>
                <th className={`${th} text-end`}>{co('cost')}</th><th className={`${th} text-end`}>{t('earns')}</th><th className={`${th} text-start ${DESK}`}>{t('costsMost')}</th>
              </tr></thead>
              <tbody>
                {c.thin.map((x) => (
                  <tr key={x.productId ?? x.name} className="border-b border-gray-800 last:border-0">
                    <td className="p-2 text-white">{x.name}</td>
                    <td className={`p-2 text-end text-gray-300 ${DESK}`}><Num>{fmt.qty(x.qty)}</Num></td>
                    <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{fmt.money(x.avgPrice, currency, { decimals: 0 })}</Num></td>
                    <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{fmt.money(x.unitCost, currency, { decimals: 0 })}</Num></td>
                    <td className={`p-2 text-end font-semibold ${x.marginPct < 0.2 ? 'text-red-400' : 'text-gray-200'}`}><Num>{pc(Math.max(0, x.marginPct))}</Num></td>
                    <td className={`p-2 text-gray-400 ${DESK}`}>{x.topIngredient ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <CapNote shown={c.thin.length} total={c.thinTotal} by={t('byThinnest')} />
        </Table>
        <Table title={t('risesTitle')} sub={t('risesSub')} testId="analytics-rises">
          {c.rises.length === 0 ? <p className="p-3 text-sm text-gray-500">{food ? t('risesNoneFood') : t('risesNoneShop')}</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                <th className={`${th} text-start`}>{t('ingredient')}</th><th className={`${th} text-end`}>{t('fromTo')}</th><th className={`${th} text-end`}>{t('up')}</th><th className={`${th} text-end ${DESK}`}>{t('extraMonth')}</th>
              </tr></thead>
              <tbody>
                {c.rises.map((x) => (
                  <tr key={x.ingredientId ?? x.name} className="border-b border-gray-800 last:border-0">
                    <td className="p-2 text-white">{x.name}{x.products.length > 0 && <span className="block text-[11px] text-gray-500">{x.products.slice(0, 3).map((q) => q.name).join(', ')}{x.products.length > 3 ? ` +${x.products.length - 3}` : ''}</span>}</td>
                    <td className="p-2 text-end text-gray-300 whitespace-nowrap tabular-nums"><Num>{fine(x.from, currency)} → {fine(x.to, currency)}{x.unit ? <span className="text-gray-500"> /{x.unit}</span> : null}</Num></td>
                    <td className="p-2 text-end text-amber-400 font-semibold"><Num>{pc(x.change)}</Num></td>
                    <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{x.extraMonth > 0 ? `≈ ${fmt.money(x.extraMonth, currency, { decimals: 0 })}` : '—'}</Num></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <CapNote shown={c.rises.length} total={c.risesTotal} by={t('byRise')} />
        </Table>
      </div>
      <p className="text-xs text-gray-500">{t('costsFoot', { cost: w.costOfSales })} {say(c.historyNote)}</p>
    </div>
  );
}

/** The call-out under the summary: 5% or more of the period's sales have no cost (costs only). */
export function NoCostBanner({ share, items, onOpen }: { share: number; items: number; onOpen: () => void }) {
  const w = useWords(REPORTS_AREAS_WORDS);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10" data-testid="analytics-no-cost-banner">
      <p className="text-sm text-gray-200">
        <span className="font-semibold text-white">{w('bannerItems', { count: items })}</span> {w('bannerRest', { pct: pc(share) })}
      </p>
      <button onClick={onOpen} className="text-sm font-semibold text-swift-text hover:underline print:hidden">{w('seeWhich')}</button>
    </div>
  );
}

// ── Branches (A565) ───────────────────────────────────────────────────────────

export interface BranchRow {
  id: string; name: string; sales: number; prevSales: number; change: number | null; orders: number; tradingDays: number;
  perDay: number | null; avgBill: number | null; margin: number | null; share: number | null; flagged: boolean; reason: string | null; slowOut: number;
  /** multilingual phase 5 */
  reasonSay?: Phrase | null;
}
export interface MoveLine { fromId: string; from: string; toId: string; to: string; items: { kind: 'product' | 'ingredient'; itemId: string; name: string }[] }
export interface MoveSuggestion { id: string; move: MoveLine; title: string; why: string; say?: { title: Phrase; why: Phrase } }
export interface BranchesAnswer {
  available: boolean; branchCount: number; limited: boolean; note: string | null;
  compare: { days: number; rows: BranchRow[]; total: number; underperforming: BranchRow[]; basis: string; marginHidden: boolean } | null;
  moves: MoveSuggestion[] | null; movesTotal: number; movesNote: string | null;
}
/**
 * The transfer page with the items and the two branches filled in and the quantity LEFT BLANK (the owner's call). Products
 * only — an ingredient moves through the stock pages.
 */
export function transferLink(m: MoveLine): string {
  const q = new URLSearchParams({ from: m.fromId, to: m.toId });
  const products = m.items.filter((x) => x.kind === 'product').map((x) => x.itemId);
  if (products.length) q.set('products', products.join(','));
  return `/dashboard/stock/transfers?${q.toString()}`;
}

export function BranchesSection({ b, currency, ownerView, inView, onBranchTimes }: {
  b: BranchesAnswer; currency: string; ownerView: boolean; inView: string | null; onBranchTimes: (branchId: string) => void;
}) {
  const w = useWords(REPORTS_AREAS_WORDS);
  const co = useWords(OFFICE_COMMON_WORDS);
  const cw = useChartTr();
  const say = useServerSay();
  if (!b.available || !b.compare) return <p className="text-sm text-gray-500">{b.note ? say(b.note) : w('branchesNeed')}</p>;
  const c = b.compare;
  const m0 = (n: number | null) => fmt.money(n, currency, { decimals: 0, blank: '—' });
  const moves = b.moves ?? [];
  return (
    <div className="space-y-4" data-testid="analytics-branches">
      {c.underperforming.map((u) => (
        <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10" data-testid="analytics-branch-flag">
          <p className="text-sm text-gray-200"><span className="font-semibold text-white">{u.name}</span> — {say(u.reason ?? '', u.reasonSay)}</p>
          {ownerView && <button onClick={() => onBranchTimes(u.id)} className="text-sm font-semibold text-swift-text hover:underline print:hidden">{w('whatSellsAt', { name: u.name })}</button>}
        </div>
      ))}
      <div className="grid gap-4 xl:grid-cols-2">
        <Table title={w('sideTitle')} sub={w('sideSub', { days: c.days })} testId="analytics-branch-table">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-gray-500 text-start text-xs border-b border-gray-800">
              <th className={`${th} text-start`}>{co('branch')}</th><th className={`${th} text-end`}>{w('sales')}</th><th className={`${th} text-end`}>{w('vsBefore')}</th>
              <th className={`${th} text-end ${DESK}`}>{w('aDay')}</th><th className={`${th} text-end ${DESK}`}>{w('avgBill')}</th>
              {!c.marginHidden && <th className={`${th} text-end ${DESK}`}>{w('margin')}</th>}
            </tr></thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.id} className={`border-b border-gray-800 last:border-0 ${r.id === inView ? 'bg-gray-800/50' : ''}`} data-branch={r.name} data-flagged={r.flagged ? 'true' : undefined}>
                  <td className="p-2 text-white">{r.name}{r.flagged && <span className="ms-2 px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-400">{w('falling')}</span>}
                    {r.share !== null && <span className="block text-[11px] text-gray-500">{w('ofAllSales', { pct: pc(r.share) })}</span>}</td>
                  <td className="p-2 text-end text-gray-300 tabular-nums"><Num>{m0(r.sales)}</Num></td>
                  <td className={`p-2 text-end whitespace-nowrap ${r.flagged ? 'text-amber-400 font-semibold' : 'text-gray-400'}`}><Num>{changeCell(r.change, r.prevSales, cw)}</Num></td>
                  <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{m0(r.perDay)}</Num></td>
                  <td className={`p-2 text-end text-gray-300 tabular-nums ${DESK}`}><Num>{m0(r.avgBill)}</Num></td>
                  {!c.marginHidden && <td className={`p-2 text-end text-gray-300 ${DESK}`}><Num>{pc(r.margin)}</Num></td>}
                </tr>
              ))}
            </tbody>
          </table></div>
          <CapNote shown={c.rows.length} total={c.total} by={w('bySales')} />
        </Table>
        <Table title={w('movesTitle')} sub={w('movesSub')} testId="analytics-moves">
          {b.movesNote ? <p className="p-3 text-sm text-gray-500">{say(b.movesNote)}</p>
            : moves.length === 0 ? <p className="p-3 text-sm text-gray-500">{w('movesNone')}</p> : (
            <ul className="divide-y divide-gray-800">
              {moves.map((x) => (
                <li key={x.id} className="p-3 flex flex-col gap-1 min-w-0" data-testid="analytics-move">
                  <p className="text-xs text-gray-400"><span className="text-white font-semibold">{x.move.items.map((i) => i.name).join(', ')}</span> · {x.move.from} → {x.move.to}</p>
                  <p className="text-sm text-gray-300 leading-snug">{say(x.why, x.say?.why)}</p>
                  {ownerView && x.move.items.some((i) => i.kind === 'product') && (
                    <Link to={transferLink(x.move)} className="self-start text-xs text-swift-text hover:underline print:hidden" data-testid="analytics-move-transfer">{w('startTransfer')}</Link>
                  )}
                </li>
              ))}
            </ul>
          )}
          <CapNote shown={moves.length} total={b.movesTotal} by={w('byUrgent')} />
        </Table>
      </div>
      <p className="text-xs text-gray-500">
        {w('branchFoot1')} {say(c.basis)} {w('branchFoot2')}
        {b.limited ? ` ${w('firstN', { n: c.rows.length })}` : ''}
      </p>
    </div>
  );
}
