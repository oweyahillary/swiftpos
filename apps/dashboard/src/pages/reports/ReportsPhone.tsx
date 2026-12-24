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
import { useWords } from '@zaptill/ui/i18n';
import { REPORTS_PHONE_WORDS } from '@zaptill/core/words/office/reports/phone';

type PhoneWord = keyof typeof REPORTS_PHONE_WORDS.en;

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

// A short code + one-line description per report (their words: REPORTS_PHONE_WORDS), for the list rows. Falls back to the tab's own label.
const INFO: Record<string, { code: string; title: PhoneWord; sub: PhoneWord }> = {
  master:          { code: 'DSR',  title: 'masterTitle',          sub: 'masterSub' },
  monthly:         { code: 'PACK', title: 'monthlyTitle',         sub: 'monthlySub' },
  hourly:          { code: 'HRS',  title: 'hourlyTitle',          sub: 'hourlySub' },
  items:           { code: 'MIX',  title: 'itemsTitle',           sub: 'itemsSub' },
  matrix:          { code: 'MTX',  title: 'matrixTitle',          sub: 'matrixSub' },
  food_cost:       { code: 'FC',   title: 'foodCostTitle',        sub: 'foodCostSub' },
  voids:           { code: 'VX',   title: 'voidsTitle',           sub: 'voidsSub' },
  refunds:         { code: 'RF',   title: 'refundsTitle',         sub: 'refundsSub' },
  mpesa_unmatched: { code: 'M?',   title: 'mpesaUnmatchedTitle',  sub: 'mpesaUnmatchedSub' },
  mpesa_statement: { code: 'M=',   title: 'mpesaStatementTitle',  sub: 'mpesaStatementSub' },
  inventory:       { code: 'INV',  title: 'inventoryTitle',       sub: 'inventorySub' },
  exports:         { code: 'XLS',  title: 'exportsTitle',         sub: 'exportsSub' },
  tax:             { code: 'TAX',  title: 'taxTitle',             sub: 'taxSub' },
  staff:           { code: 'STF',  title: 'staffTitle',           sub: 'staffSub' },
  splh:            { code: 'SPLH', title: 'splhTitle',            sub: 'splhSub' },
  fuel_sales:      { code: 'FUEL', title: 'fuelSalesTitle',       sub: 'fuelSalesSub' },
  wet_stock:       { code: 'TANK', title: 'wetStockTitle',        sub: 'wetStockSub' },
};

export default function ReportsPhone({ visibleTabs, activeTab, setActiveTab, initialTab, dateBar, staffNote, renderBody }: ReportsPhoneProps) {
  const w = useWords(REPORTS_PHONE_WORDS);   // multilingual phase 4 (the page, ReportsPage, turns the page)
  const deepLinked = !!initialTab && visibleTabs.some(t => t.id === initialTab);
  const [view, setView] = useState<'list' | 'detail'>(deepLinked ? 'detail' : 'list');

  // Hardware back from a report returns to the list (no page jump); from the list it falls through to App.tsx.
  useBackDismiss(() => setView('list'), view === 'detail');

  const open = (id: string) => { setActiveTab(id); setView('detail'); };
  const info = (id: string, label: string) => {
    const i = INFO[id];
    const base = i ? { code: i.code, title: w(i.title), sub: w(i.sub) } : { code: label.slice(0, 3).toUpperCase(), title: label, sub: '' };
    // A573: the Matrix report's name follows the business type (visibleTabs carries it) — a shop reads
    // "Product performance matrix", not "Menu matrix".
    return id === 'matrix' ? { ...base, title: label } : base;
  };

  if (view === 'detail') {
    const meta = info(activeTab, visibleTabs.find(t => t.id === activeTab)?.label ?? w('report'));
    return (
      <div className="px-4 pt-2 pb-8">
        <div className="flex items-center gap-1 -ms-2 mb-1">
          <button onClick={() => setView('list')} aria-label={w('backToReports')}
            className="flex items-center gap-1.5 px-2 py-2 text-white font-bold text-[17px] active:opacity-60">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="rtl:rotate-180"><path d="M15 6l-6 6 6 6" /></svg>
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
      <h1 className="px-0.5 text-[22px] font-extrabold tracking-tight text-white">{w('title')}</h1>
      <p className="px-0.5 mt-0.5 mb-4 text-[13px] text-gray-500">{w('tapToOpen')}</p>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {visibleTabs.map(t => {
          const m = info(t.id, t.label);
          return (
            <button key={t.id} onClick={() => open(t.id)}
              className="w-full flex items-center gap-3.5 px-4 py-3.5 text-start border-b border-gray-800 last:border-b-0 active:bg-gray-800/60">
              <span className="w-11 h-11 rounded-xl bg-gray-800 text-gray-400 flex-shrink-0 grid place-items-center text-[11px] font-bold tracking-wide">{m.code}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white truncate">{m.title}</span>
                {m.sub && <span className="block text-[13px] text-gray-500 truncate">{m.sub}</span>}
              </span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600 flex-shrink-0 rtl:rotate-180"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
