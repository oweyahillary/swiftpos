/**
 * ShiftReportsPage — the owner's view of every cashier's shift and its confirmation (0.6.23, A365).
 *
 * Owner, 2026-09-29: "a table like cashier name, shift date, confirmed (if its still running or not), view — when they
 * click view now they get such a table … you can improve on my suggestion".
 *
 * The list: Cashier · Till · Shift (opened–closed) · Status (Running / Awaiting manager check / Confirmed by … /
 * Self-confirmed / Force-closed / before confirmation) · Difference (what is over or short, so a problem shows without
 * opening it) · View. Filters: dates, status, "problems only". CSV of the list.
 * View: the per-method table — Cashier said · Manager counted · Till recorded · Variance — with the shift's float, times,
 * who confirmed and when, and the notes. "Print report" builds an A4 document from the data (lib/documentSpecs shiftDocSpec /
 * shiftListDocSpec, the same printer as purchase orders) — never a picture of the page.
 *
 * Reads only existing routes: GET /api/shifts (the list, with the confirmation columns) and GET /api/shifts/:id (what the
 * cloud recorded per method). The rules are shared/shiftConfirm.ts, the same file the till and the web POS use.
 */
import { useCallback, useEffect, useMemo, useState, Fragment } from 'react';
import { useSearchParams } from 'react-router-dom';   // A576
import { DESK, useRowMore, ViewMore, MoreRow } from '../components/RowMore';   // A464
import { api } from '../lib/api';
import { localDateStr } from '../lib/localDate';
import { useBusiness } from '../context/BusinessContext';
import Pager, { usePageSize } from '../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { printDocument } from '../lib/printDocument';
import { shiftDocSpec, shiftListDocSpec } from '../lib/documentSpecs';
import {
  methodName, shiftReportStatus, shiftStatusLabel, shiftReportLines, shiftDifference, type ShiftReportStatus,
} from '@zaptill/core/shiftConfirm';
import { money, num, dayTime, time } from '../lib/format';
import ExpectedCashBreakdown, { type ExpectedBreakdown } from '../components/ExpectedCashBreakdown';   // A594
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_SHIFTS_WORDS } from '@zaptill/core/words/office/daily/shifts';

/** The CSV and the printed report keep their own (English) words. */
const WEB = 'Web';
/** A report status's words (the status itself stays as core/shiftConfirm works it out). */
const ST_WORD = { running: 'st_running', awaiting: 'st_awaiting', confirmed: 'st_confirmed', self: 'st_self', force_closed: 'st_force_closed', not_required: 'st_not_required' } as const;

interface ShiftRow {
  id: string;
  cashier_name: string;
  terminal_code: string | null;
  status: string;
  opened_at: string;
  closed_at: string | null;
  opening_float: number;
  closing_float: number | null;
  expected_cash: number | null;
  cash_variance: number | null;
  notes: string | null;
  declared_methods: Record<string, number> | null;
  expected_methods: Record<string, number> | null;
  confirmed_methods: Record<string, number> | null;
  confirmed_at: string | null;
  confirmer_name: string | null;
  confirm_self: boolean | null;
  expected_cash_live: number | null;
}

type StatusFilter = 'all' | 'running' | 'awaiting' | 'confirmed' | 'problems';


/** A shift the owner should look at: over/short, the manager's count differs, still awaiting, or never counted. */
export function isProblem(s: ShiftRow): boolean {
  const st = shiftReportStatus(s);
  if (st === 'awaiting' || st === 'force_closed') return true;
  if (st === 'running' || st === 'not_required') return Math.round(Number(s.cash_variance ?? 0) * 100) !== 0;
  return shiftReportLines(s).some((l) => l.mismatch || Math.round((l.variance ?? 0) * 100) !== 0);
}

const STATUS_TONE: Record<ShiftReportStatus, string> = {
  running:      'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  awaiting:     'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
  confirmed:    'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-200',
  self:         'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300',
  force_closed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  not_required: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
};

export default function ShiftReportsPage() {
  usePageLanguage();
  const w = useWords(DAILY_SHIFTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const statusWord = (st: ShiftReportStatus, name: string | null) => w(ST_WORD[st], { name: name ?? w('aManager') });
  // The list's Difference, as core/shiftConfirm shiftDifference works it out, in the page's language (the CSV and the
  // printed report keep shiftDifference's own words).
  const difference = (s: ShiftRow): { text: string; bad: boolean } => {
    const st = shiftReportStatus(s);
    if (st === 'running') return { text: '', bad: false };
    const f = (n: number) => num(n, 2);
    if (s.confirmed_methods && s.expected_methods) {
      const lines = shiftReportLines(s);
      const off = lines.filter((l) => Math.round((l.variance ?? 0) * 100) !== 0);
      const mism = lines.some((l) => l.mismatch);
      if (!off.length) return { text: w(mism ? 'diffBalancedDiffered' : 'diffBalanced'), bad: mism };
      return { text: off.map((l) => `${methodName(l.method)} ${(l.variance ?? 0) > 0 ? '+' : '−'}${f(Math.abs(l.variance ?? 0))}`).join(' · '), bad: true };
    }
    const v = s.cash_variance === null || s.cash_variance === undefined || !Number.isFinite(Number(s.cash_variance)) ? null : Number(s.cash_variance);
    if (v === null) return st === 'force_closed' ? { text: w('diffNotCounted'), bad: true } : { text: '', bad: false };
    return Math.round(v * 100) === 0 ? { text: w('diffBalanced'), bad: false } : { text: w('diffCash', { amount: `${v > 0 ? '+' : '−'}${f(Math.abs(v))}` }), bad: true };
  };
  const { business } = useBusiness();
  const currency = business?.currency ?? 'KES';
  const more = useRowMore();    // A464: a phone shows Cashier, Status, View
  const moreV = useRowMore();   // A464: the shift's table shows Method, Variance
  // A576: a watch-list alert (a drawer short or over) opens the shifts of that day: ?from=&to=.
  const [params] = useSearchParams();
  const asked = (k: string) => { const v = params.get(k); return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; };
  const [from, setFrom] = useState(() => { const a = asked('from'); if (a) return a; const d = new Date(); d.setDate(d.getDate() - 6); return localDateStr(d); });
  const [to, setTo] = useState(() => asked('to') ?? localDateStr());
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [rows, setRows] = useState<ShiftRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState<ShiftRow | null>(null);
  const [viewByMethod, setViewByMethod] = useState<{ method: string; amount: number }[]>([]);
  // A594: expected cash part by part, with each cash in / out — sent only to someone who may see drawer figures.
  const [viewBreakdown, setViewBreakdown] = useState<ExpectedBreakdown | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const qs = new URLSearchParams({
        from: new Date(`${from}T00:00:00`).toISOString(),
        to: new Date(`${to}T23:59:59.999`).toISOString(),
        limit: '200',
      });
      setRows(await api.get<ShiftRow[]>(`/api/shifts?${qs}`));
    } catch (e: any) {
      setError(e?.message ?? w('couldNotLoadShifts'));   // never an empty list that reads as "no shifts"
    } finally { setLoading(false); }
  }, [from, to, w]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => rows.filter((s) => {
    const st = shiftReportStatus(s);
    if (filter === 'running') return st === 'running';
    if (filter === 'awaiting') return st === 'awaiting';
    if (filter === 'confirmed') return st === 'confirmed' || st === 'self';
    if (filter === 'problems') return isProblem(s);
    return true;
  }), [rows, filter]);
  // A475: the shifts (up to 200) in pages (25 / 50 / 100, remembered in this browser). The counts, the printed report and
  // the CSV use every filtered shift. New dates or a filter → page 1.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.shiftReports');
  useEffect(() => { setPage(1); }, [from, to, filter]);
  const paged = paginate(shown, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  const counts = useMemo(() => ({
    running: rows.filter((s) => shiftReportStatus(s) === 'running').length,
    awaiting: rows.filter((s) => shiftReportStatus(s) === 'awaiting').length,
    problems: rows.filter(isProblem).length,
  }), [rows]);

  const openView = async (s: ShiftRow) => {
    setView(s); setViewByMethod([]); setViewBreakdown(null);
    try {
      const d = await api.get<{ by_method?: { method: string; amount: number }[]; expected_breakdown?: ExpectedBreakdown }>(`/api/shifts/${s.id}`);
      setViewByMethod(Array.isArray(d?.by_method) ? d.by_method : []);
      setViewBreakdown(d?.expected_breakdown && Array.isArray(d.expected_breakdown.movements) ? d.expected_breakdown : null);   // A594
    } catch { /* the table still shows what the shift row holds */ }
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Cashier', 'POS', 'Opened', 'Closed', 'Status', 'Difference', 'Opening float', 'Cash counted', 'Expected cash'];
    const lines = shown.map((s) => [
      s.cashier_name, s.terminal_code ?? WEB, s.opened_at, s.closed_at ?? '',
      shiftStatusLabel(shiftReportStatus(s), s.confirmer_name), shiftDifference(s, (n: number) => num(n, 2)),
      s.opening_float, s.confirmed_methods?.cash ?? s.closing_float ?? '', s.expected_methods?.cash ?? s.expected_cash ?? '',
    ].map(esc).join(','));
    const blob = new Blob([[head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `shift-reports-${from}-to-${to}.csv`; a.click();
    URL.revokeObjectURL(a.href);
  };

  // Owner: the printout "should not be the page screenshot but a report" — an A4 document built from the data.
  const biz = business ?? { name: 'ZapTill' };
  const filterLabel = ({ all: 'All shifts', running: 'Running', awaiting: 'Awaiting a manager', confirmed: 'Confirmed', problems: 'Need a look' } as const)[filter];
  const printList = () => printDocument(shiftListDocSpec({
    business: biz, from, to, filterLabel,
    rows: shown.map((s) => ({
      cashier: s.cashier_name, till: s.terminal_code ?? WEB, opened: dayTime(s.opened_at), closed: s.closed_at ? dayTime(s.closed_at) : 'running',
      status: shiftStatusLabel(shiftReportStatus(s), s.confirmer_name), difference: shiftDifference(s, (n: number) => num(n, 2)),
    })),
    awaiting: shown.filter((s) => shiftReportStatus(s) === 'awaiting').length,
    problems: shown.filter(isProblem).length,
  }));
  const printShift = (s: ShiftRow, byMethod: { method: string; amount: number }[]) => {
    const st = shiftReportStatus(s);
    printDocument(shiftDocSpec({
      business: biz, currency,
      cashier: s.cashier_name, till: s.terminal_code ?? WEB, opened: dayTime(s.opened_at), closed: s.closed_at ? dayTime(s.closed_at) : 'still running',
      openingFloat: Number(s.opening_float) || 0, status: shiftStatusLabel(st, s.confirmer_name),
      confirmedAt: s.confirmed_at ? dayTime(s.confirmed_at) : null, self: st === 'self',
      confirmed: st === 'confirmed' || st === 'self', running: st === 'running',
      lines: shiftReportLines(s, byMethod), methodName: (m) => methodName(m), notes: s.notes,
    }));
  };

  const inputCls = 'rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-1.5 text-sm text-gray-900 dark:text-white';

  return (
    <div className="p-4 sm:p-6 space-y-4" data-testid="shift-reports">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{w('srTitle')}</h1>
          <p className="text-sm text-gray-500">{w('srSub')}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={printList} disabled={!shown.length} data-testid="print-list" className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 disabled:opacity-40">
            {w('printReport')}
          </button>
          <button onClick={exportCsv} disabled={!shown.length} className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 disabled:opacity-40">
            {w('exportCsv')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-gray-600 dark:text-gray-400">{c('from')}</label>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        <label className="text-sm text-gray-600 dark:text-gray-400">{c('to')}</label>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        <div className="flex flex-wrap gap-1 ms-2">
          {([['all', w('f_all')], ['running', w('f_running', { count: counts.running })], ['awaiting', w('f_awaiting', { count: counts.awaiting })],
             ['confirmed', w('f_confirmed')], ['problems', w('f_problems', { count: counts.problems })]] as [StatusFilter, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} data-testid={`filter-${k}`}
              className={`px-2.5 py-1 text-xs rounded-full border ${filter === k
                ? 'border-gray-900 dark:border-white bg-gray-900 dark:bg-white text-white dark:text-gray-900'
                : 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300'}`}>{l}</button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {loading ? <p className="text-sm text-gray-500">{c('loading')}</p> : !error && (
        shown.length === 0 ? <p className="text-sm text-gray-500">{w(filter !== 'all' ? 'noShiftsFilter' : 'noShifts')}</p> : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900 text-start text-xs text-gray-500">
                <tr><th className="px-3 py-2">{w('colCashier')}</th><th className={DESK}>{w('colPos')}</th><th className={DESK}>{w('colShift')}</th><th>{c('status')}</th><th className={DESK}>{w('colDifference')}</th><th /></tr>
              </thead>
              <tbody>
                {paged.items.map((s) => {
                  const st = shiftReportStatus(s);
                  const { text: diff, bad } = difference(s);
                  return (
                    <Fragment key={s.id}>
                    <tr className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-200">
                      <td className="px-3 py-2 font-medium">{s.cashier_name}
                        <ViewMore open={more.isOpen(String(s.id))} onClick={() => more.toggle(String(s.id))} />
                      </td>
                      <td className={DESK}>{s.terminal_code ?? w('web')}</td>
                      <td className={DESK}>{dayTime(s.opened_at)} – {s.closed_at ? time(s.closed_at, '…') : w('now')}</td>
                      <td><span className={`px-2 py-0.5 rounded-full text-xs ${STATUS_TONE[st]}`} data-testid="shift-status">{statusWord(st, s.confirmer_name)}</span></td>
                      <td className={`${bad ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-500'} ${DESK}`}>{diff || '—'}</td>
                      <td className="pe-3 text-end">
                        <button onClick={() => void openView(s)} data-testid={`view-${s.id}`}
                          className="px-3 py-1 rounded bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-medium">{w('view')}</button>
                      </td>
                    </tr>
                    <MoreRow open={more.isOpen(String(s.id))} colSpan={3} items={[
                      [w('colPos'), s.terminal_code ?? w('web')],
                      [w('colShift'), `${dayTime(s.opened_at)} – ${s.closed_at ? time(s.closed_at, '…') : w('now')}`],
                      [w('colDifference'), <span className={bad ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-500'}>{diff || '—'}</span>],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <Pager paged={paged} noun={w('shiftsNoun')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
          </div>
        )
      )}

      {view && (() => {
        const st = shiftReportStatus(view);
        const lines = shiftReportLines(view, viewByMethod);
        const confirmed = st === 'confirmed' || st === 'self';
        return (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-gray-900 rounded-xl w-full max-w-2xl border border-gray-200 dark:border-gray-700 p-5 space-y-4 max-h-[90vh] overflow-y-auto" data-testid="shift-view">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-gray-900 dark:text-white">{view.cashier_name} · {view.terminal_code ?? w('web')}</h2>
                  <p className="text-sm text-gray-500">{dayTime(view.opened_at)} – {view.closed_at ? dayTime(view.closed_at) : w('stillRunning')} · {w('openingFloatIs', { amount: money(Number(view.opening_float), currency, { blank: '—' }) })}</p>
                  <p className="text-sm mt-1"><span className={`px-2 py-0.5 rounded-full text-xs ${STATUS_TONE[st]}`}>{statusWord(st, view.confirmer_name)}</span>
                    {view.confirmed_at && <span className="ms-2 text-xs text-gray-500">{dayTime(view.confirmed_at)}</span>}</p>
                </div>
                <button onClick={() => setView(null)} className="text-gray-400 hover:text-gray-700 dark:hover:text-white print:hidden">✕</button>
              </div>

              {st === 'running' ? (
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  {(() => { const [a, b] = w('runningNote', { amount: '\u0000' }).split('\u0000'); return <>{a}<strong dir="ltr">{money(view.expected_cash_live, currency, { blank: '—' })}</strong>{b}</>; })()}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" data-testid="shift-view-table">
                    <thead className="text-start text-xs text-gray-500">
                      <tr><th className="py-1">{w('colMethod')}</th><th className={`text-end ${DESK}`}>{w('colCashierSaid')}</th><th className={`text-end ${DESK}`}>{w('colManagerCounted')}</th><th className={`text-end ${DESK}`}>{w('colPosRecorded')}</th><th className="text-end">{w('colVariance')}</th></tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => {
                        const v = l.variance ?? 0;
                        return (
                          <Fragment key={l.method}>
                          <tr className={`border-t border-gray-100 dark:border-gray-800 ${l.mismatch ? 'bg-amber-50 dark:bg-amber-900/20' : ''}`}>
                            <td className="py-1.5 font-medium text-gray-800 dark:text-gray-200">{methodName(l.method)}
                              <ViewMore open={moreV.isOpen(String(l.method))} onClick={() => moreV.toggle(String(l.method))} />
                            </td>
                            <td dir="ltr" className={`text-end ${DESK}`}>{money(l.cashier, currency, { blank: '—' })}</td>
                            <td dir="ltr" className={`text-end ${DESK}`}>{confirmed ? money(l.manager, currency, { blank: '—' }) : '—'}</td>
                            <td dir="ltr" className={`text-end ${DESK}`}>{money(l.recorded, currency, { blank: '—' })}</td>
                            <td dir="ltr" className={`text-end font-medium ${Math.round(v * 100) === 0 ? 'text-gray-500' : v < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600'}`}>
                              {l.variance === null ? '—' : Math.round(v * 100) === 0 ? '0' : `${v > 0 ? '+' : '−'}${num(Math.abs(v), 2)}`}
                            </td>
                          </tr>
                          <MoreRow open={moreV.isOpen(String(l.method))} colSpan={2} items={[
                            [w('colCashierSaid'), money(l.cashier, currency, { blank: '—' })],
                            [w('colManagerCounted'), confirmed ? money(l.manager, currency, { blank: '—' }) : '—'],
                            [w('colPosRecorded'), money(l.recorded, currency, { blank: '—' })],
                          ]} />
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <ExpectedCashBreakdown b={viewBreakdown} currency={currency} />

              <div className="text-xs text-gray-500 space-y-1">
                {st !== 'running' && <p>{w(confirmed ? 'varianceNoteConfirmed' : 'varianceNoteCashier')}</p>}
                {lines.some((l) => l.mismatch) && <p className="text-amber-700 dark:text-amber-300">{w('highlighted')}</p>}
                {st === 'self' && <p className="text-amber-700 dark:text-amber-300">{w('selfNote')}</p>}
                {view.notes && <p className="whitespace-pre-wrap">{w('notesLine', { notes: view.notes })}</p>}
              </div>

              <div className="flex justify-end gap-2 print:hidden">
                <button onClick={() => printShift(view, viewByMethod)} data-testid="print-shift" className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200">{w('printReport')}</button>
                <button onClick={() => setView(null)} className="px-4 py-1.5 text-sm rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-medium">{w('close')}</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
