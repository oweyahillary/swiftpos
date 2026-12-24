/**
 * MonthlyPackTab — A455: a branch's month as the clients' own workbook (Summary, Expenses, Cash / M-Pesa books).
 *
 * Owner, 2026-10-12: "I want to be able to generate such reports from the system" (a client's monthly daily-report workbook and
 * October expense books); "email and downloadable"; "manager can record". The cloud builds it (lib/monthlyPack.ts); here:
 * pick a month, see it, download the Excel, and record what no till records — an opening balance, other income (used oil
 * sold), the owner's personal use, bank deposits, charges.
 */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { api, downloadFile } from '../../lib/api';
import { methodLabel } from '@zaptill/core/paymentCatalogue';
import { num } from '../../lib/format';
import { useWords } from '@zaptill/ui/i18n';
import { useMethodWords } from '@zaptill/ui/methodWords';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { REPORTS_MONTHLY_WORDS } from '@zaptill/core/words/office/reports/monthly';

type Kind = 'opening' | 'other_income' | 'drawing' | 'bank_deposit' | 'charges';
/** What a manager records, and its words (REPORTS_MONTHLY_WORDS) — the id is what the cloud stores. */
const KINDS: { id: Kind; label: 'kindOpening' | 'kindOtherIncome' | 'kindDrawing' | 'kindBankDeposit' | 'kindCharges' }[] = [
  { id: 'opening', label: 'kindOpening' }, { id: 'other_income', label: 'kindOtherIncome' },
  { id: 'drawing', label: 'kindDrawing' }, { id: 'bank_deposit', label: 'kindBankDeposit' }, { id: 'charges', label: 'kindCharges' },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.id, k.label])) as Record<Kind, (typeof KINDS)[number]['label']>;

interface SummaryRow { day: string; byMethod: Record<string, number>; total: number; expected: number | null; counted: number | null; variance: number | null; cashiers: string[]; remarks: string[] }
interface BookRow { day: string; sales: number; otherIn: number; expenses: number; paidOut: number; drawings: number; deposits: number; charges: number; balance: number }
interface Pack {
  title: string; methods: string[];
  summary: { rows: SummaryRow[]; byMethod: Record<string, number>; total: number; expected: number; counted: number; variance: number };
  expenses: { days: { day: string; lines: { type: string | null; description: string; amount: number; method: string; by: string | null }[]; total: number }[];
    byType: { type: string; amount: number }[]; byMethod: { method: string; amount: number }[]; total: number };
  books: { method: string; label: string; opening: number; rows: BookRow[]; totals: Omit<BookRow, 'day' | 'balance'>; closing: number }[];
}
interface Movement { id: string; movement_date: string; method: string; kind: Kind; amount: number; note: string | null; recorded_by_name: string | null }

const thisMonth = () => new Date().toISOString().slice(0, 7);
const cell = 'px-2 py-1.5 text-end tabular-nums whitespace-nowrap';
const head = 'px-2 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap';

export default function MonthlyPackTab({ branchId, currency, branches }: { branchId: string; currency: string; branches: { id: string; name: string }[] }) {
  const w = useWords(REPORTS_MONTHLY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const mw = useMethodWords();
  const methodName = (m: string) => mw.name(m, methodLabel(m));
  const [month, setMonth] = useState(thisMonth());
  const [branch, setBranch] = useState(branchId || branches[0]?.id || '');
  const [pack, setPack] = useState<Pack | null>(null);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'summary' | 'expenses' | 'books'>('summary');
  const moreS = useRowMore();    // A464: Daily sales on a phone: Date, Total, Variance
  const moreE = useRowMore();    // A464: Expenses on a phone: Date, Item, Amount
  const moreBk = useRowMore();   // A464: the books on a phone: Date, Sales in, Balance
  // The books show figures without the currency code (as the Excel pack does) — lib/format's num to 2 dp.
  const money = (n: number | null | undefined) => (n == null ? '—' : num(n, 2));

  useEffect(() => { if (branchId) setBranch(branchId); }, [branchId]);

  const load = useCallback(async () => {
    if (!branch) { setPack(null); return; }
    setBusy(true); setErr('');
    try {
      const q = `month=${month}&branch_id=${encodeURIComponent(branch)}`;
      const [p, m] = await Promise.all([
        api.get<Pack>(`/api/reports/monthly?${q}`),
        api.get<Movement[]>(`/api/reports/monthly/movements?${q}`).catch(() => [] as Movement[]),
      ]);
      setPack(p); setMoves(m);
    } catch (e: any) { setErr(e?.message ?? w('couldNotBuild')); setPack(null); }
    finally { setBusy(false); }
  }, [month, branch]);
  useEffect(() => { void load(); }, [load]);

  const branchName = branches.find((b) => b.id === branch)?.name ?? 'branch';
  const download = () => void downloadFile(`/api/reports/monthly/export?month=${month}&branch_id=${encodeURIComponent(branch)}`,
    `zaptill-monthly-${branchName.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${month}.xlsx`);

  return (
    <div className="space-y-4" data-testid="monthly-pack">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-gray-600 dark:text-gray-300">{w('month')}
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} data-testid="pack-month"
            className="block mt-1 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white" />
        </label>
        <label className="text-sm text-gray-600 dark:text-gray-300">{c('branch')}
          <select value={branch} onChange={(e) => setBranch(e.target.value)} data-testid="pack-branch"
            className="block mt-1 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white">
            {!branch && <option value="">{w('pickBranch')}</option>}
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <button onClick={download} disabled={!pack} data-testid="pack-download"
          className="px-4 py-2 rounded-lg bg-swift-strong hover:bg-swift-deep text-white text-sm font-semibold disabled:opacity-40">{w('downloadExcel')}</button>
        <p className="text-xs text-gray-500 dark:text-gray-400 basis-full">{w('webNote')}</p>
      </div>

      {err && <p className="text-sm text-red-500">{err}</p>}
      {busy && !pack && <p className="text-sm text-gray-500">{c('loading')}</p>}

      {pack && (<>
        <div className="flex gap-2">
          {(['summary', 'expenses', 'books'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-lg text-sm ${view === v ? 'bg-swift-strong text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'}`}>
              {v === 'summary' ? w('dailySales') : v === 'expenses' ? w('expensesTotal', { amount: money(pack.expenses.total) }) : w('books')}
            </button>
          ))}
        </div>

        {view === 'summary' && (
          <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-xl" data-testid="pack-summary">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 dark:border-gray-700 text-start">
                <th className={head}>{c('date')}</th>
                {pack.methods.map((m) => <th key={m} className={`${head} text-end ${DESK}`}>{methodName(m)}</th>)}
                <th className={`${head} text-end`}>{c('total')}</th><th className={`${head} text-end ${DESK}`}>{w('expected')}</th>
                <th className={`${head} text-end ${DESK}`}>{w('counted')}</th><th className={`${head} text-end`}>{w('variance')}</th>
                <th className={`${head} ${DESK}`}>{w('cashiers')}</th><th className={`${head} ${DESK}`}>{w('remarks')}</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-800 dark:text-gray-200">
                {pack.summary.rows.filter((r) => r.total !== 0 || r.cashiers.length).map((r) => (
                  <Fragment key={r.day}>
                  <tr>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.day}
                      <ViewMore open={moreS.isOpen(String(r.day))} onClick={() => moreS.toggle(String(r.day))} />
                    </td>
                    {pack.methods.map((m) => <td key={m} className={`${cell} ${DESK}`}>{money(r.byMethod[m] ?? 0)}</td>)}
                    <td className={`${cell} font-medium`}>{money(r.total)}</td>
                    <td className={`${cell} ${DESK}`}>{money(r.expected)}</td><td className={`${cell} ${DESK}`}>{money(r.counted)}</td>
                    <td className={`${cell} ${r.variance != null && r.variance < 0 ? 'text-red-500' : r.variance ? 'text-amber-500' : ''}`} dir="ltr">{money(r.variance)}</td>
                    <td className={`px-2 py-1.5 text-xs ${DESK}`}>{r.cashiers.join(', ')}</td>
                    <td className={`px-2 py-1.5 text-xs text-gray-500 ${DESK}`}>{r.remarks.join('; ')}</td>
                  </tr>
                  <MoreRow open={moreS.isOpen(String(r.day))} colSpan={3} items={[
                    ...pack.methods.map((m): [string, React.ReactNode] => [methodName(m), money(r.byMethod[m] ?? 0)]),
                    [w('expected'), money(r.expected)],
                    [w('counted'), money(r.counted)],
                    [w('cashiers'), r.cashiers.join(', ')],
                    [w('remarks'), r.remarks.join('; ')],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
              <tfoot><tr className="border-t border-gray-300 dark:border-gray-600 font-semibold text-gray-900 dark:text-white">
                <td className="px-2 py-1.5">{c('total')}</td>
                {pack.methods.map((m) => <td key={m} className={`${cell} ${DESK}`}>{money(pack.summary.byMethod[m] ?? 0)}</td>)}
                <td className={cell}>{money(pack.summary.total)}</td><td className={`${cell} ${DESK}`}>{money(pack.summary.expected)}</td>
                <td className={`${cell} ${DESK}`}>{money(pack.summary.counted)}</td><td className={cell} dir="ltr">{money(pack.summary.variance)}</td><td className={DESK} /><td className={DESK} />
              </tr></tfoot>
            </table>
            <p className="text-xs text-gray-500 px-2 py-2">{w('summaryNote', { currency })}</p>
          </div>
        )}

        {view === 'expenses' && (
          <div className="grid md:grid-cols-3 gap-4" data-testid="pack-expenses">
            <div className="md:col-span-2 border border-gray-200 dark:border-gray-700 rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-start border-b border-gray-200 dark:border-gray-700">
                  <th className={head}>{c('date')}</th><th className={`${head} ${DESK}`}>{c('type')}</th><th className={head}>{w('item')}</th><th className={`${head} ${DESK}`}>{w('paidWith')}</th><th className={`${head} text-end`}>{c('amount')}</th>
                </tr></thead>
                <tbody className="text-gray-800 dark:text-gray-200">
                  {pack.expenses.days.map((d) => (<Fragment key={d.day}>
                    {d.lines.map((l, i) => (
                      <Fragment key={`${d.day}-${i}`}>
                      <tr className="border-b border-gray-50 dark:border-gray-800/50">
                        <td className="px-2 py-1 whitespace-nowrap text-xs">{i === 0 ? d.day : ''}</td>
                        <td className={`px-2 py-1 text-xs ${DESK}`}>{l.type ?? w('uncategorised')}</td><td className="px-2 py-1">{l.description}
                          <ViewMore open={moreE.isOpen(`${d.day}-${i}`)} onClick={() => moreE.toggle(`${d.day}-${i}`)} />
                        </td>
                        <td className={`px-2 py-1 text-xs ${DESK}`}>{methodName(l.method)}</td><td className={cell}>{money(l.amount)}</td>
                      </tr>
                      <MoreRow open={moreE.isOpen(`${d.day}-${i}`)} colSpan={3} items={[
                        [c('type'), l.type ?? w('uncategorised')],
                        [w('paidWith'), methodName(l.method)],
                      ]} />
                      </Fragment>
                    ))}
                    <tr key={`${d.day}-t`} className="border-b border-gray-200 dark:border-gray-700 font-medium"><td /><td className={DESK} /><td className="px-2 py-1 text-xs">{w('totalDay', { day: d.day })}</td><td className={DESK} /><td className={cell}>{money(d.total)}</td></tr>
                  </Fragment>))}
                  {pack.expenses.days.length === 0 && <tr><td colSpan={5} className="px-2 py-3 text-gray-500">{w('noExpenses')}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="space-y-3">
              <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                <p className="text-sm font-medium text-gray-900 dark:text-white mb-2">{w('byType')}</p>
                {pack.expenses.byType.map((t) => <div key={t.type} className="flex justify-between text-sm text-gray-700 dark:text-gray-300"><span>{t.type}</span><span className="tabular-nums">{money(t.amount)}</span></div>)}
              </div>
              <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-3">
                <p className="text-sm font-medium text-gray-900 dark:text-white mb-2">{w('paidWith')}</p>
                {pack.expenses.byMethod.map((t) => <div key={t.method} className="flex justify-between text-sm text-gray-700 dark:text-gray-300"><span>{methodName(t.method)}</span><span className="tabular-nums">{money(t.amount)}</span></div>)}
                <div className="flex justify-between text-sm font-semibold text-gray-900 dark:text-white border-t border-gray-200 dark:border-gray-700 mt-2 pt-2"><span>{c('total')}</span><span className="tabular-nums">{money(pack.expenses.total)}</span></div>
              </div>
            </div>
          </div>
        )}

        {view === 'books' && (
          <div className="space-y-4" data-testid="pack-books">
            {pack.books.map((b) => (
              <div key={b.method} className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-x-auto">
                <p className="px-3 pt-3 text-sm font-medium text-gray-900 dark:text-white">{w('bookLine', { label: b.label, opening: money(b.opening), closing: money(b.closing) })}</p>
                <table className="w-full text-sm">
                  <thead><tr className="text-start border-b border-gray-200 dark:border-gray-700">
                    <th className={head}>{c('date')}</th><th className={`${head} text-end`}>{w('salesIn')}</th><th className={`${head} text-end ${DESK}`}>{w('kindOtherIncome')}</th>
                    <th className={`${head} text-end ${DESK}`}>{w('expenses')}</th>{b.method === 'cash' && <th className={`${head} text-end ${DESK}`}>{w('paidOut')}</th>}
                    <th className={`${head} text-end ${DESK}`}>{w('personal')}</th><th className={`${head} text-end ${DESK}`}>{w('kindBankDeposit')}</th><th className={`${head} text-end ${DESK}`}>{w('kindCharges')}</th>
                    <th className={`${head} text-end`}>{w('balance')}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-800 dark:text-gray-200">
                    {b.rows.filter((r) => r.sales || r.otherIn || r.expenses || r.paidOut || r.drawings || r.deposits || r.charges).map((r) => (
                      <Fragment key={r.day}>
                      <tr>
                        <td className="px-2 py-1.5 whitespace-nowrap">{r.day}
                          <ViewMore open={moreBk.isOpen(`${b.method}-${r.day}`)} onClick={() => moreBk.toggle(`${b.method}-${r.day}`)} />
                        </td><td className={cell}>{money(r.sales)}</td><td className={`${cell} ${DESK}`}>{money(r.otherIn)}</td>
                        <td className={`${cell} ${DESK}`}>{money(r.expenses)}</td>{b.method === 'cash' && <td className={`${cell} ${DESK}`}>{money(r.paidOut)}</td>}
                        <td className={`${cell} ${DESK}`}>{money(r.drawings)}</td><td className={`${cell} ${DESK}`}>{money(r.deposits)}</td><td className={`${cell} ${DESK}`}>{money(r.charges)}</td>
                        <td className={`${cell} font-medium`} dir="ltr">{money(r.balance)}</td>
                      </tr>
                      <MoreRow open={moreBk.isOpen(`${b.method}-${r.day}`)} colSpan={3} items={[
                        [w('kindOtherIncome'), money(r.otherIn)],
                        [w('expenses'), money(r.expenses)],
                        ...(b.method === 'cash' ? [[w('paidOut'), money(r.paidOut)] as [string, React.ReactNode]] : []),
                        [w('personal'), money(r.drawings)],
                        [w('kindBankDeposit'), money(r.deposits)],
                        [w('kindCharges'), money(r.charges)],
                      ]} />
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <MovementsCard branch={branch} month={month} methods={[...new Set(['cash', 'mpesa', ...pack.methods])]} moves={moves} onChange={load} money={money} />
          </div>
        )}
      </>)}
    </div>
  );
}

/** A455: what a manager records for the books — opening balance, other income, personal, bank deposits, charges. */
function MovementsCard({ branch, month, methods, moves, onChange, money }: {
  branch: string; month: string; methods: string[]; moves: Movement[]; onChange: () => void; money: (n: number) => string;
}) {
  const w = useWords(REPORTS_MONTHLY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const mw = useMethodWords();
  const methodName = (m: string) => mw.name(m, methodLabel(m));
  const firstDay = `${month}-01`;
  const [f, setF] = useState({ movement_date: firstDay, method: 'cash', kind: 'bank_deposit' as Kind, amount: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const more = useRowMore();   // A464: a phone shows Date, Amount, Remove
  useEffect(() => { setF((x) => ({ ...x, movement_date: x.movement_date.startsWith(month) ? x.movement_date : firstDay })); }, [month, firstDay]);
  const input = 'bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-1.5 text-sm text-gray-900 dark:text-white';

  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/api/reports/monthly/movements', { branch_id: branch, ...f, amount: Number(f.amount) });
      setF((x) => ({ ...x, amount: '', note: '' }));
      onChange();
    } catch (e: any) { setErr(e?.message ?? w('couldNotRecord')); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!confirm(w('removeConfirm'))) return;
    try { await api.delete(`/api/reports/monthly/movements/${id}`); onChange(); } catch (e: any) { setErr(e?.message ?? w('couldNotRemove')); }
  };

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-xl p-3 space-y-3" data-testid="pack-movements">
      <p className="text-sm font-medium text-gray-900 dark:text-white">{w('recordForBooks')}</p>
      <p className="text-xs text-gray-500">{w('recordNote')}</p>
      <div className="flex flex-wrap gap-2 items-end">
        <input type="date" value={f.movement_date} onChange={(e) => setF({ ...f, movement_date: e.target.value })} className={input} />
        <select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} className={input}>
          {methods.map((m) => <option key={m} value={m}>{methodName(m)}</option>)}
        </select>
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Kind })} className={input}>
          {KINDS.map((k) => <option key={k.id} value={k.id}>{w(k.label)}</option>)}
        </select>
        <input type="number" inputMode="decimal" placeholder={c('amount')} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${input} w-28`} />
        <input type="text" maxLength={200} placeholder={w('notePlaceholder')} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={`${input} flex-1 min-w-[160px]`} />
        <button onClick={() => void save()} disabled={busy || !f.amount} className="px-3 py-1.5 rounded-lg bg-swift-strong text-white text-sm disabled:opacity-40">{w('record')}</button>
      </div>
      {err && <p className="text-sm text-red-500">{err}</p>}
      {moves.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-700 dark:text-gray-300">
              {moves.map((m) => (
                <Fragment key={m.id}>
                <tr>
                  <td className="py-1 whitespace-nowrap">{m.movement_date}
                    <ViewMore open={more.isOpen(String(m.id))} onClick={() => more.toggle(String(m.id))} />
                  </td><td className={`py-1 ${DESK}`}>{methodName(m.method)}</td><td className={`py-1 ${DESK}`}>{KIND_LABEL[m.kind] ? w(KIND_LABEL[m.kind]) : m.kind}</td>
                  <td className="py-1 text-end tabular-nums" dir="ltr">{money(Number(m.amount))}</td><td className={`py-1 text-xs text-gray-500 ${DESK}`}>{m.note ?? ''}{m.recorded_by_name ? ` · ${m.recorded_by_name}` : ''}</td>
                  <td className="py-1 text-end"><button onClick={() => void remove(m.id)} className="text-xs text-red-500">{c('remove')}</button></td>
                </tr>
                <MoreRow open={more.isOpen(String(m.id))} colSpan={3} items={[
                  [c('method'), methodName(m.method)],
                  [c('type'), KIND_LABEL[m.kind] ? w(KIND_LABEL[m.kind]) : m.kind],
                  [w('note'), `${m.note ?? ''}${m.recorded_by_name ? ` · ${m.recorded_by_name}` : ''}`],
                ]} />
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
