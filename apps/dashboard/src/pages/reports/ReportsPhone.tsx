/**
 * ReportsPhone — the owner / manager phone Reports. DashboardLayout's MobileShell renders this inside its <Outlet/> when
 * the route is /dashboard/reports on the Android app; ReportsPage swaps to it on isNativeApp().
 *
 * It fixes the owner's #5 ("the scroll bar is too long for reports"): the desktop stacks a wide tab bar and one long tab
 * body into a single endless scroll. Here Reports is a short LIST — tap one and it opens FULL-SCREEN with a back arrow
 * (list → detail). The report bodies themselves are the SAME components ReportsPage already renders (renderBody), so the
 * numbers and exports are identical — only the navigation changes.
 */
import { useState } from 'react';
import { useBackDismiss } from '../../hooks/useBackDismiss';

interface TabRef { id: string; label: string }

export interface ReportsPhoneProps {
  visibleTabs: TabRef[];
  activeTab: string;
  setActiveTab: (id: string) => void;
  initialTab: string | null;          // from ?tab= (a deep link from the Home screen opens straight into detail)
  dateBar: React.ReactNode;           // the configured <DateRangeBar/> (same instance the desktop uses)
  staffNote: React.ReactNode;         // the "one person" filter note, or null
  renderBody: (tab: string) => React.ReactNode;
}

// A short code + one-line description per report, for the list rows. Falls back to the tab's own label.
const INFO: Record<string, { code: string; title: string; sub: string }> = {
  master:          { code: 'DSR',  title: 'Daily sales',        sub: 'Sales, tax and discounts — by day' },
  monthly:         { code: 'PACK', title: 'Monthly pack',       sub: 'The full books, one month' },
  hourly:          { code: 'HRS',  title: 'Hourly sales',       sub: 'Peaks across the day and week' },
  items:           { code: 'MIX',  title: 'Item mix',           sub: 'What sold, by product and category' },
  matrix:          { code: 'MTX',  title: 'Menu matrix',        sub: 'Items against categories, at a glance' },
  food_cost:       { code: 'FC',   title: 'Food cost',          sub: 'Recipe cost against selling price' },
  voids:           { code: 'VX',   title: 'Voids & exceptions', sub: 'What was cancelled, and by who' },
  refunds:         { code: 'RF',   title: 'Refunds',            sub: 'What was refunded, and by who' },
  mpesa_unmatched: { code: 'M?',   title: 'M-Pesa unmatched',   sub: 'Till / Paybill payments with no sale' },
  mpesa_statement: { code: 'M=',   title: 'M-Pesa statement',   sub: 'Your statement against POS M-Pesa sales' },
  inventory:       { code: 'INV',  title: 'Inventory',          sub: 'Stock on hand and movements' },
  exports:         { code: 'XLS',  title: 'Exports',            sub: 'Download the spreadsheets' },
  tax:             { code: 'TAX',  title: 'Tax report',         sub: 'VAT collected and taxable sales' },
  staff:           { code: 'STF',  title: 'Staff',              sub: 'Sales and shifts per person' },
  splh:            { code: 'SPLH', title: 'SPLH & labour',      sub: 'Sales per labour hour' },
  fuel_sales:      { code: 'FUEL', title: 'Fuel sales',         sub: 'Litres and revenue by grade' },
  wet_stock:       { code: 'TANK', title: 'Wet stock',          sub: 'Tank dips and variance' },
};

export default function ReportsPhone({ visibleTabs, activeTab, setActiveTab, initialTab, dateBar, staffNote, renderBody }: ReportsPhoneProps) {
  const deepLinked = !!initialTab && visibleTabs.some(t => t.id === initialTab);
  const [view, setView] = useState<'list' | 'detail'>(deepLinked ? 'detail' : 'list');

  // Hardware back from a report returns to the list (no page jump); from the list it falls through to App.tsx.
  useBackDismiss(() => setView('list'), view === 'detail');

  const open = (id: string) => { setActiveTab(id); setView('detail'); };
  const info = (id: string, label: string) => {
    const base = INFO[id] ?? { code: label.slice(0, 3).toUpperCase(), title: label, sub: '' };
    // A573: the Matrix report's name follows the business type (visibleTabs carries it) — a shop reads
    // "Product performance matrix", not "Menu matrix".
    return id === 'matrix' ? { ...base, title: label } : base;
  };

  if (view === 'detail') {
    const meta = info(activeTab, visibleTabs.find(t => t.id === activeTab)?.label ?? 'Report');
    return (
      <div className="px-4 pt-2 pb-8">
        <div className="flex items-center gap-1 -ml-2 mb-1">
          <button onClick={() => setView('list')} aria-label="Back to reports"
            className="flex items-center gap-1.5 px-2 py-2 text-white font-bold text-[17px] active:opacity-60">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
            {meta.title}
          </button>
        </div>
        <div className="mt-1">{dateBar}</div>
        {staffNote}
        <div className="mt-2 overflow-x-auto">{renderBody(activeTab)}</div>
      </div>
    );
  }

  return (
    <div className="px-4 pt-3 pb-8">
      <h1 className="px-0.5 text-[22px] font-extrabold tracking-tight text-white">Reports</h1>
      <p className="px-0.5 mt-0.5 mb-4 text-[13px] text-gray-500">Tap a report to open it full-screen.</p>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {visibleTabs.map(t => {
          const m = info(t.id, t.label);
          return (
            <button key={t.id} onClick={() => open(t.id)}
              className="w-full flex items-center gap-3.5 px-4 py-3.5 text-left border-b border-gray-800 last:border-b-0 active:bg-gray-800/60">
              <span className="w-11 h-11 rounded-xl bg-gray-800 text-gray-400 flex-shrink-0 grid place-items-center text-[11px] font-bold tracking-wide">{m.code}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white truncate">{m.title}</span>
                {m.sub && <span className="block text-[13px] text-gray-500 truncate">{m.sub}</span>}
              </span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600 flex-shrink-0"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
