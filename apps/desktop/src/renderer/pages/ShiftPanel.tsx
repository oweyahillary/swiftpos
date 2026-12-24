import MethodDot from '@zaptill/ui/MethodDot';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { printShiftReport as PrintShiftReport } from '../lib/printShiftReport';
import { posApi } from '../lib/posApi';
import { checkTypeName } from '../lib/expenseTypes';
import type { ZReport, OpenKitchenOrder } from '../lib/posApi';
// Multilingual (2026-12-20): what only a CLOSE needs loads then, off the POS's start-up chunk (lazy-load-a517's 460 kB) —
// the manager's confirm-the-count window and the Z-report printer. (The hidden printable ZReportView that sat here went:
// the Z-report prints through ESC/POS in printShiftReport, and nothing read its ref since the browser print was retired.)
const ConfirmShiftModal = lazy(() => import('../components/ConfirmShiftModal'));
const printShiftReport: typeof PrintShiftReport = async (...args) => (await import('../lib/printShiftReport')).printShiftReport(...args);
import { methodName, methodsToDeclare, readAmounts, confirmationLabel, type MethodOption } from '@zaptill/core/shiftConfirm';
import { expenseLabel } from '@zaptill/core/expenseMethod';
import { methodLabel } from '@zaptill/core/paymentCatalogue';   // A442
import { DRAWER_COUNT_WARNING, cashMovementNeedsApprover } from '@zaptill/core/posFeatures';   // A594 (its texts: core/words/shift)
import { useWords } from '@zaptill/ui/i18n';   // multilingual (phase 2b)
import { useMethodWords } from '@zaptill/ui/methodWords';
import { SHIFT_WORDS } from '@zaptill/core/words/shift';
import { can, mayMoveMoney, type SessionLike } from '../lib/access';   // A490 / A594: the main process's rules
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

/** 0.6.27: what an expense can be paid with — cash, M-Pesa, card and the business's own methods. */
function expenseMethodChoices(options: MethodOption[]): string[] {
  return [...new Set(['cash', 'mpesa', 'card', ...options.map(o => String(o.code).toLowerCase())])];
}

interface Props {
  business: { name: string; currency: string };
  canForceClose?: boolean;
  /** A341: may this person add an expense type (expenses.manage)? */
  canAddExpenseType?: boolean;
  onClose: () => void;
  onShiftChange: (report: ZReport | null) => void;
  /** A421 (owner, 2026-10-09: "once they close their shift take them directly to the keypad for the other cashier to log
   *  in, no open drawer"): a closed shift signs this person out to the PIN screen. A cashier's (blind) close goes at once;
   *  a manager's stays to print the Z-report or confirm, and Done signs them out. Never back to "Opening float". */
  onSignOut?: (notice?: string) => void;
}

/** A334 + cross-sync stage 1: the web POS's part of a shared drawer — downloaded onto this till (webSales) plus what is
 *  still only in the cloud (foreign). Both are already inside the totals; this is only what the panel says about them. */
function webPart(report: { totals: { webSales?: { orders: number; cash_sales: number }; foreign?: { orders: number; cash_sales: number; float_in: number; float_out: number; expenses: number } | null } } | null) {
  const w = report?.totals.webSales, f = report?.totals.foreign;
  const sales = (w?.orders ?? 0) + (f?.orders ?? 0);
  const cash = Number(w?.cash_sales ?? 0) + Number(f?.cash_sales ?? 0);
  return { sales, cash, show: sales > 0 || !!(f && (f.float_in || f.float_out || f.expenses)) };
}

export default function ShiftPanel({ business, canForceClose = false, canAddExpenseType = false, onClose, onShiftChange, onSignOut }: Props) {
  const w = useWords(SHIFT_WORDS);   // multilingual (phase 2b)
  const mw = useMethodWords();
  const [report, setReport] = useState<ZReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'shift' | 'expenses'>('shift');

  // Open form
  const [openingFloat, setOpeningFloat] = useState('');

  // Float form
  const [floatType, setFloatType] = useState<'float_in' | 'float_out'>('float_out');
  const [floatAmount, setFloatAmount] = useState('');
  const [floatReason, setFloatReason] = useState('');
  // 0.6.37 (A388): a cash-out and an expense need a manager — signed in (no PIN), or their PIN typed here.
  const [isManager, setIsManager] = useState(false);
  // A453: 'cashier_no_money_out' — still decides "Record cash in" on a map from before the catalogue (mayMoveMoney).
  const [managerOnlyMoney, setManagerOnlyMoney] = useState(false);
  // A490: the person signed in — cash in / out and expenses are shifts.cash_movements.
  const [me, setMe] = useState<SessionLike | null>(null);
  const [floatPin, setFloatPin] = useState('');
  // A594: a cash in is confirmed ("This ADDS …"), and confirmed again when it looks like a drawer count.
  const [floatStep, setFloatStep] = useState<'form' | 'adds' | 'count'>('form');
  const [expPin, setExpPin] = useState('');

  // Close form
  const [closingFloat, setClosingFloat] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  // A365: the cashier declares every other payment method too; a manager then confirms (now, or later from Close).
  const [methodOptions, setMethodOptions] = useState<MethodOption[]>([]);
  // Multilingual: a payment method's name in the POS's language (a built-in's word; the owner's own methods as typed).
  const mName = (m: string) => mw.name(m, methodName(m, methodOptions));
  // The manager's check, as core's confirmationLabel says it — in the POS's language.
  const confirmWords = (c: Parameters<typeof confirmationLabel>[0]) => {
    if (!c) return null;
    if (c.status === 'awaiting') return w('awaitingCheck');
    const t = c.confirmed_at ? new Date(c.confirmed_at) : null;
    const hm = t && !isNaN(t.getTime()) ? ` ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
    return w('confirmedBy', { name: c.confirmed_by_name ?? w('aManager'), time: hm }) + (c.self ? w('selfConfirmed') : '');
  };
  const [declaredInputs, setDeclaredInputs] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  // A366: only the shift's owner or a manager may close it (another cashier still sells, pays in/out, records expenses).
  const [closeRights, setCloseRights] = useState<{ allowed: boolean; ownerName: string | null; blind?: boolean }>({ allowed: true, ownerName: null });
  // Forced close: a manager ending a shift nobody counted. Kept behind a second
  // click and a reason, because it writes an UNRECONCILED shift and that record
  // is permanent.
  const [showForce, setShowForce] = useState(false);
  const [forceReason, setForceReason] = useState('');
  const [finalReport, setFinalReport] = useState<ZReport | null>(null);

  // Expense form
  const [categories, setCategories]     = useState<{ id: string; name: string }[]>([]);
  const [expAmount, setExpAmount]       = useState('');
  const [expDesc, setExpDesc]           = useState('');
  const [expCatId, setExpCatId]         = useState('');
  // 0.6.27 (request 5): how the expense was paid — only cash comes out of the drawer.
  const [expMethod, setExpMethod]       = useState('cash');
  const [expList, setExpList]           = useState<any[]>([]);
  const [expBusy, setExpBusy]           = useState(false);
  const [expError, setExpError]         = useState('');
  const [expSuccess, setExpSuccess]     = useState('');
  // A341: adding an expense type from the picker.
  const [addingType, setAddingType]     = useState(false);
  const [newTypeName, setNewTypeName]   = useState('');
  const [typeBusy, setTypeBusy]         = useState(false);

  const saveNewType = async () => {
    const check = checkTypeName(newTypeName, categories);
    if (check.ok === false) { setExpError(check.error); return; }
    if (check.ok === 'exists') {           // already there: pick it, no duplicate
      setExpCatId(check.id); setAddingType(false); setNewTypeName(''); setExpError('');
      return;
    }
    setTypeBusy(true); setExpError('');
    try {
      const created = await posApi.expense.addCategory(check.name);
      const list = await posApi.expense.categories().catch(() => [] as { id: string; name: string }[]);
      setCategories(list.length ? list : [...categories, created]);
      setExpCatId(created.id);
      setAddingType(false); setNewTypeName('');
      setExpSuccess(w('typeAdded', { name: created.name }));
    } catch (e: any) {
      setExpError(e?.message ?? w('couldNotAddType'));
    } finally { setTypeBusy(false); }
  };

  const currency = business.currency ?? 'KES';

  const refresh = async () => {
    const r = await posApi.shift.current({ includeForeign: true });   // A334: + the web POS's cash on this drawer
    setReport(r);
    onShiftChange(r);
    if (r) posApi.shift.closeRights().then(setCloseRights).catch(() => setCloseRights({ allowed: true, ownerName: null }));
    // 0.6.28: sent to the kitchen on this shift and not paid — said before the count, not after it.
    posApi.kitchen.open().then((k) => setUnpaidKitchen(k?.shift ?? [])).catch(() => setUnpaidKitchen([]));
  };
  const [unpaidKitchen, setUnpaidKitchen] = useState<OpenKitchenOrder[]>([]);
  const [payLater, setPayLater] = useState(false);   // A461: 'pay_later_tabs' — the shift may end with them on hold

  useEffect(() => {
    (async () => { await refresh(); setLoading(false); })();
    // Load expense categories (online only — falls back to empty list offline)
    posApi.expense.categories().then(setCategories).catch(() => {});
    posApi.pos.paymentMethods().then(setMethodOptions).catch(() => {});   // A365
    posApi.shift.canConfirm().then(setIsManager).catch(() => setIsManager(false));   // 0.6.37: no PIN for a manager (A490: shifts.confirm)
    posApi.auth.getStaffSession().then((s) => setMe(s ?? null)).catch(() => setMe(null));   // A490
    posApi.pos.features().then((f) => {
      setManagerOnlyMoney(!!f.cashier_no_money_out);   // A453
      setPayLater(!!(f as any).pay_later_tabs);   // A461
    }).catch(() => {});
  }, []);

  // A465: a manager on the branch server recorded a cash in / out or expense on this drawer — reload its figures.
  useEffect(() => posApi.shift.onChangedElsewhere(() => {
    void refresh();
    if (activeTab === 'expenses') posApi.expense.list().then(setExpList).catch(() => {});
  }), [activeTab]);

  // Reload expense list whenever the expenses tab is opened
  useEffect(() => {
    if (activeTab === 'expenses') {
      posApi.expense.list().then(setExpList).catch(() => {});
    }
  }, [activeTab]);

  const money = (n: number) =>
    `${currency} ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleOpen = async () => {
    // A520 (KRUNCH: cash over by exactly the floats): a blank float is not 0 — the same rule as OpenDrawerModal. A shift
    // opened at 0 while the last float stayed in the drawer counts over by that float at every confirmation.
    const amount = Number(openingFloat);
    if (openingFloat.trim() === '' || !Number.isFinite(amount) || amount < 0) {
      setError(w('countFloat'));
      return;
    }
    setBusy(true); setError('');
    try {
      const r = await posApi.shift.open(amount);
      setReport(r); onShiftChange(r); setOpeningFloat('');
    } catch (e: any) { setError(e?.message ?? w('couldNotOpen')); }
    finally { setBusy(false); }
  };

  // A594: check the form, then (a cash in) confirm "This ADDS …" before anything is sent.
  const handleFloat = async () => {
    if (!(Number(floatAmount) > 0)) { setError(w('amountOverZero')); return; }
    if (!floatReason.trim()) { setError(w('reasonNeeded')); return; }
    if (floatNeedsPin && !floatPin.trim()) {
      setError(floatType === 'float_out' ? w('payOutNeedsManager') : w('cashAskManager')); return;
    }
    setError('');
    if (floatType === 'float_in' && floatStep === 'form') { setFloatStep('adds'); return; }
    await sendFloat(false);
  };
  // countAck: the person confirmed a cash in that looks like a drawer count is a real cash in (the main process asks).
  const sendFloat = async (countAck: boolean) => {
    setBusy(true); setError('');
    try {
      const r = await posApi.shift.float(floatType, Number(floatAmount), floatReason.trim(),
        floatNeedsPin && floatPin.trim() ? floatPin.trim() : undefined, countAck);
      setReport(r); onShiftChange(r); setFloatAmount(''); setFloatReason(''); setFloatPin(''); setFloatStep('form');
    } catch (e: any) {
      const msg = String(e?.message ?? '');
      if (String(e?.english ?? msg).includes(DRAWER_COUNT_WARNING)) { setFloatStep('count'); return; }   // A594: asked again, nothing written
      setFloatStep('form'); setError(msg || w('couldNotRecordFloat'));
    }
    finally { setBusy(false); }
  };

  const handleExpense = async () => {
    if (!expDesc.trim())           { setExpError(w('descriptionRequired')); return; }
    if (!(Number(expAmount) > 0))  { setExpError(w('validAmount')); return; }
    if (!isManager && !expPin.trim()) { setExpError(w('expenseNeedsManager')); return; }
    setExpBusy(true); setExpError(''); setExpSuccess('');
    try {
      const saved = await posApi.expense.create({
        description: expDesc.trim(),
        amount: Number(expAmount),
        expense_category_id: expCatId || undefined,
        // 0.6.27: the type's name rides with it (the Z-report shows the TYPE, offline too), and how it was paid.
        category_name: categories.find(c => c.id === expCatId)?.name,
        payment_method: expMethod,
        pin: expPin.trim() || undefined,   // 0.6.37 (A388)
      });
      setExpDesc(''); setExpAmount(''); setExpCatId(''); setExpMethod('cash'); setExpPin('');
      setExpSuccess(saved?.approvedBy ? w('expenseSavedBy', { name: saved.approvedBy }) : w('expenseSaved'));
      const list = await posApi.expense.list();
      setExpList(list);
    } catch (e: any) { setExpError(e?.message ?? w('couldNotSaveExpense')); }
    finally { setExpBusy(false); }
  };

  // A594: three rights — Record cash in (shifts.cash_movements: with nobody approving), Record cash out (shifts.cash_out),
  // Record expenses (expenses.record). Without one, a manager approves it on the spot (their PIN) — "Ask a manager"; a cash
  // out and an expense always need a manager (A388). A manager signed in approves as themselves (no PIN).
  const mayCashIn = mayMoveMoney(me, managerOnlyMoney);
  const ownRight = floatType === 'float_in' ? mayCashIn : can(me, 'shifts.cash_out');
  const floatNeedsPin = cashMovementNeedsApprover(floatType, mayCashIn) && !isManager;
  const expenseOwnRight = can(me, 'expenses.record');
  const expected   = report?.totals.expectedCash ?? 0;
  const counted    = Number(closingFloat);
  const hasCount   = closingFloat.trim() !== '' && !Number.isNaN(counted);
  const variance   = hasCount ? counted - expected : 0;
  // 0.6.27: a blind close ('blind_shift_close', a cashier) shows no figures — the report arrives without them.
  const blind = !!(report as any)?.blind || !!closeRights.blind;
  const noteRequired = !blind && hasCount && Math.round(variance * 100) !== 0 && !closeNotes.trim();
  // A365: every other method this shift recorded money on (0.6.23: a method at 0 is not asked — it counts as 0).
  const toDeclare = blind ? ((report as any)?.declareMethods ?? []) as string[] : methodsToDeclare(report?.byMethod ?? []);
  const declaredRead = readAmounts(declaredInputs, toDeclare);

  const handleForceClose = async () => {
    if (!forceReason.trim()) return;
    setBusy(true);
    try {
      const z = await posApi.shift.forceClose(forceReason.trim());
      setFinalReport(z);
      onShiftChange?.(null);
    } catch (e: any) {
      setError(e?.message ?? w('couldNotClose'));
    } finally { setBusy(false); }
  };

  const handleClose = async () => {
    if (!hasCount)    { setError(w('enterCounted')); return; }
    if (noteRequired) { setError(w('noteForClose')); return; }
    if (declaredRead.ok === false) {
      setError(w('enterTotals', { methods: declaredRead.missing.map(mName).join(', ') }));
      return;
    }
    setBusy(true); setError('');
    try {
      const r = await posApi.shift.close(counted, closeNotes.trim() || undefined, declaredRead.map);
      // A421: a cashier has nothing to see on a blind close — straight to the PIN screen for the next person.
      // A454 (owner, 2026-10-12): first their own slip on the till's printer — what they declared per method, their
      // expenses and pay-outs; no sales, no expected cash, no variance (shared/printing renderCashierCopy).
      if ((r as any)?.blind && onSignOut) {
        const declared = { ...(declaredRead.ok ? declaredRead.map : {}), cash: counted };
        const p = await printShiftReport(r, { cashierCopy: { declared } })
          .catch((e: any) => ({ ok: false, error: e?.message ?? w('printerSilent') }));
        onSignOut(p.ok ? w('closedSlip') : w('closedNoSlip', { error: sayText(p.error) || w('printerSilent') }));
        return;
      }
      setFinalReport(r);
      onShiftChange(null);
      // Owner, 2026-10-10: "the close and print Z report button only closes but never prints" — it prints now (a manager's
      // close; a cashier's is blind and has no paper). A failed print says so on the closed panel, with Print Z-report.
      printShiftReport(r).then((p) => { if (!p.ok) setPrintMsg(sayText(p.error) || w('zFailed')); })
        .catch(() => setPrintMsg(w('zFailed')));
    } catch (e: any) { setError(e?.message ?? w('couldNotClose')); }
    finally { setBusy(false); }
  };

  const [printMsg, setPrintMsg] = useState('');

  const handlePrint = async () => {
    const r = finalReport ?? report;
    if (!r) return;
    setPrintMsg('');
    // Was window.open(...).print() — the browser's own dialog, which prompts,
    // spools through the driver and rasterises. Slow on a thermal roll and it
    // wrapped unpredictably. Same ESC/POS renderer as every other ticket now.
    const res = await printShiftReport(r);
    if (!res.ok) setPrintMsg(sayText(res.error) || w('zFailed'));
  };

  // A421: once the shift is closed, leaving the panel (Done or ✕) signs out — the next person signs in and opens their own.
  const leave = finalReport && onSignOut ? () => onSignOut(w('closedShort')) : onClose;

  const inputCls = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-400 focus:outline-none focus:border-action-500 transition-colors';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center px-4 z-50 animate-fade-in">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col animate-pop-in">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 flex-shrink-0">
          <h2 className="text-white font-bold">
            {finalReport ? w('shiftClosed') : report ? w('currentShift') : w('openShift')}
          </h2>
          <button onClick={leave} className="text-gray-300 hover:text-white transition-colors">✕</button>
        </div>

        {/* Tabs — only when a shift is open and not finalised */}
        {report && !finalReport && (
          <div className="flex border-b border-gray-800 flex-shrink-0">
            {/* Expenses — owner, 2026-11-27: Record expenses is a RIGHT, OFF by default, so the tab is HIDDEN unless the
                person holds expenses.record (matching the web POS). Every expense still needs a manager (A388). */}
            {(expenseOwnRight ? (['shift', 'expenses'] as const) : (['shift'] as const)).map(t => (
              <button key={t} onClick={() => setActiveTab(t)}
                className={`flex-1 py-2.5 text-sm font-medium transition-colors capitalize ${
                  activeTab === t
                    ? 'text-white border-b-2 border-action-500'
                    : 'text-gray-300 hover:text-white'
                }`}>
                {t === 'expenses' && expList.length > 0
                  ? w('tabExpensesN', { count: expList.length })
                  : t === 'shift' ? w('tabShift') : w('tabExpenses')}
              </button>
            ))}
          </div>
        )}

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {loading && <p className="text-gray-300 text-sm">{w('loading')}</p>}

          {error && (
            <p className="text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-4 py-2.5">{error}</p>
          )}

          {/* ── Final closed report ── */}
          {finalReport && (
            <>
              {(finalReport as any).blind ? (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 text-sm text-gray-300" data-testid="blind-closed">
                  {w('countSaved')}
                </div>
              ) : (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-4">
                  <ZReportRows report={finalReport} money={money} />
                </div>
              )}
              {/* A365: a manager confirms now (recommended) — or later from Manager → Close. */}
              {finalReport.confirmation && (
                <div data-testid="shift-confirmation" className={`text-sm rounded-lg px-3 py-2 border ${finalReport.confirmation.status === 'awaiting' ? 'text-amber-300 bg-amber-400/10 border-amber-400/20' : 'text-gray-200 bg-gray-800 border-gray-700'}`}>
                  {confirmWords(finalReport.confirmation)}
                  {finalReport.confirmation.status === 'awaiting' && (
                    <button onClick={() => setConfirming(true)} data-testid="confirm-now"
                      className="block w-full mt-2 bg-action-500 hover:bg-action-400 text-gray-950 font-bold rounded-lg py-2 text-sm">
                      {w('confirmNow')}
                    </button>
                  )}
                </div>
              )}
              <div className="flex gap-3">
                {!(finalReport as any).blind && (
                  <button onClick={() => void handlePrint()} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">{w('printZ')}</button>
                )}
                <button onClick={leave} className="flex-1 bg-action-500 hover:bg-action-400 text-gray-950 font-bold rounded-xl py-2.5 text-sm transition-colors">{onSignOut ? w('doneSignOut') : w('done')}</button>
              </div>
              {/* A print that silently does nothing is the worst outcome here —
                  the drawer is counted and the paper trail is what is left. */}
              {printMsg && <p className="text-amber-400 text-xs mt-2">⚠ {printMsg}</p>}
            </>
          )}

          {/* ── No open shift ── */}
          {!loading && !report && !finalReport && (
            <>
              <p className="text-gray-400 text-sm">{w('noShiftOpen')}</p>
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">{w('openingFloat', { currency })}</label>
                <input type="number" inputMode="decimal" value={openingFloat} onChange={e => setOpeningFloat(e.target.value)} placeholder="0.00" autoFocus className={inputCls} />
              </div>
              <button onClick={handleOpen} disabled={busy} className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 text-gray-950 font-bold rounded-xl py-3 transition-colors">
                {busy && <span className="btn-spinner" aria-hidden="true" />}{busy ? w('opening') : w('openShift')}
              </button>
            </>
          )}

          {/* ── Shift tab ── */}
          {!loading && report && !finalReport && activeTab === 'shift' && (
            <>
              {blind ? (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-4 text-sm text-gray-300" data-testid="blind-shift">
                  {w('openedAt', { name: report.shift.cashier_name, time: new Date(report.shift.opened_at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) })}
                  {/* A416: the owner's switch (off by default) — the cashier's own sales; never expected cash or a method's figure. */}
                  {report.cashierSales && (
                    <p className="mt-2 text-white" data-testid="cashier-sales">
                      <span className="font-bold">{w('yourSales', { amount: money(report.cashierSales.total) })}</span>
                      <span className="text-gray-400"> · {w('ordersN', { count: report.cashierSales.orders })}</span>
                    </p>
                  )}
                  {/* A442: when more than one person sold on this drawer, each person's own part. */}
                  {(report.cashierSales?.byCashier?.length ?? 0) > 1 && (
                    <div className="mt-1.5 space-y-0.5" data-testid="cashier-sales-by-person">
                      {report.cashierSales!.byCashier!.map((c) => (
                        <p key={c.name} className="flex justify-between text-xs text-gray-300">
                          <span>{c.name} · {w('ordersN', { count: c.orders })}</span>
                          <span className="tabular-nums text-white">{money(c.sales)}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-4">
                  <ZReportRows report={report} money={money} />
                </div>
              )}

              {/* Cash movement — owner, 2026-11-27: "if it's off they should not see that option on the screen". Record
                  cash in / out is a RIGHT, OFF by default, so (matching the web POS) the whole section is HIDDEN unless the
                  person holds shifts.cash_movements or shifts.cash_out. A cash out still needs a manager's PIN (A388); a
                  cash in is confirmed, and again when it looks like a count. */}
              {(mayCashIn || can(me, 'shifts.cash_out')) && (
              <div className="border border-gray-800 rounded-xl p-4 space-y-3" data-testid="cash-movement">
                <p className="text-sm text-gray-300 font-medium">{w('cashMovement')}</p>
                <div className="flex gap-2">
                  {(['float_out', 'float_in'] as const).map(t => (
                    <button key={t} onClick={() => { setFloatType(t); setFloatStep('form'); }} disabled={floatStep !== 'form'}
                      className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${floatType === t ? 'bg-action-500 text-gray-950' : 'bg-gray-800 text-gray-400 hover:text-white'}`}>
                      {t === 'float_out' ? w('cashOut') : w('cashIn')}
                    </button>
                  ))}
                </div>
                {!ownRight && !isManager && (
                  <p className="text-xs text-amber-200" data-testid="cash-ask-manager">{w('cashAskManager')}</p>
                )}
                <input type="number" inputMode="decimal" value={floatAmount} disabled={floatStep !== 'form'}
                  onChange={e => setFloatAmount(e.target.value)} placeholder={w('amountIn', { currency })} className={inputCls} />
                <input type="text" value={floatReason} maxLength={200} disabled={floatStep !== 'form'} data-testid="float-reason"
                  onChange={e => setFloatReason(e.target.value)} placeholder={w('reasonRequired')} className={inputCls} />
                {floatNeedsPin && (
                  <input type="password" inputMode="numeric" autoComplete="off" value={floatPin} data-testid="payout-pin"
                    onChange={e => setFloatPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder={w('pinApproves', { what: floatType === 'float_out' ? w('cashOutLower') : w('cashInLower') })} className={inputCls} />
                )}
                {floatStep === 'form' && (
                  <button onClick={handleFloat} disabled={busy} className="w-full bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-white rounded-lg py-2.5 text-sm font-medium transition-colors">
                    {w('recordWhat', { what: floatType === 'float_out' ? w('cashOutLower') : w('cashInLower') })}
                  </button>
                )}
                {floatStep === 'adds' && (
                  <div className="border border-amber-500/40 bg-amber-500/10 rounded-lg p-3 space-y-2" data-testid="cash-in-adds">
                    <p className="text-sm text-amber-100">{w('cashInAdds', { amount: money(Number(floatAmount)) })}</p>
                    <div className="flex gap-2">
                      <button onClick={() => void sendFloat(false)} disabled={busy} data-testid="cash-in-adds-yes"
                        className="flex-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-gray-950 rounded-lg py-2 text-sm font-semibold">{w('yesAdd')}</button>
                      <button onClick={() => setFloatStep('form')} disabled={busy}
                        className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-2 text-sm">{w('back')}</button>
                    </div>
                  </div>
                )}
                {floatStep === 'count' && (
                  <div className="border border-red-500/40 bg-red-500/10 rounded-lg p-3 space-y-2" data-testid="cash-in-count-warning">
                    <p className="text-sm text-red-100 font-medium">{w('looksLikeCount')}</p>
                    <p className="text-xs text-red-100/80">{w('countBelow')}</p>
                    <div className="flex gap-2">
                      <button onClick={() => { setFloatStep('form'); setFloatAmount(''); }} disabled={busy}
                        className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-2 text-sm">{w('noWillClose')}</button>
                      <button onClick={() => void sendFloat(true)} disabled={busy} data-testid="cash-in-count-yes"
                        className="flex-1 bg-red-500/90 hover:bg-red-500 disabled:opacity-40 text-white rounded-lg py-2 text-sm font-semibold">{w('yesCashIn')}</button>
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* A366: another cashier cannot count out this drawer — its owner or a manager does. */}
              {!closeRights.allowed && (
                <div className="border border-amber-500/30 bg-amber-500/5 rounded-xl p-4" data-testid="close-not-yours">
                  <p className="text-sm text-amber-200 font-medium">{w('closeShift')}</p>
                  <p className="text-xs text-amber-100/80 mt-1">
                    {w('notYours', { name: closeRights.ownerName ?? w('anotherCashier'), who: closeRights.ownerName ?? w('they') })}
                  </p>
                </div>
              )}

              {/* 0.6.28: orders sent to the kitchen and not paid — charged or voided (with 'kitchen_void_approval', before
                  the shift may end). */}
              {closeRights.allowed && unpaidKitchen.length > 0 && (
                <div className="border border-amber-500/30 bg-amber-500/5 rounded-xl p-4" data-testid="close-unpaid-kitchen">
                  <p className="text-sm text-amber-200 font-medium">{w('unpaidKitchen', { count: unpaidKitchen.length })}</p>
                  {unpaidKitchen.map((o) => (
                    <p key={o.order_number} className="text-xs text-amber-100/80 mt-1">
                      #{o.order_number}{o.table_number ? w('dotTable', { table: o.table_number }) : ''}{o.held ? w('onHold') : ''} — {currency} {o.value.toLocaleString()}
                    </p>
                  ))}
                  <p className="text-xs text-amber-100/80 mt-2">{payLater
                    ? w('eatNowPayLater')
                    : w('chargeEach')}</p>
                </div>
              )}

              {/* Close shift */}
              {closeRights.allowed && (
              <div className="border border-gray-800 rounded-xl p-4 space-y-3">
                <p className="text-sm text-gray-300 font-medium">{w('closeShift')}</p>
                <div>
                  <label className="block text-xs text-gray-300 mb-1">{w('countedCash', { currency })}</label>
                  <input type="number" inputMode="decimal" value={closingFloat} onChange={e => setClosingFloat(e.target.value)} placeholder="0.00" className={inputCls} />
                </div>
                {/* A365: every other method, from the M-Pesa statement, the card machine's total, the delivery app. */}
                {toDeclare.map((m) => (
                  <div key={m}>
                    <label className="block text-xs text-gray-300 mb-1"><MethodDot method={m} />{w('methodTotal', { method: mName(m), currency })}</label>
                    <input type="number" inputMode="decimal" value={declaredInputs[m] ?? ''} placeholder="0.00" className={inputCls}
                      data-testid={`declare-${m}`}
                      onChange={e => setDeclaredInputs({ ...declaredInputs, [m]: e.target.value })} />
                  </div>
                ))}
                {blind && (
                  <p className="text-xs text-gray-400" data-testid="blind-note">{w('blindNote')}</p>
                )}
                {hasCount && !blind && (
                  <div className={`text-sm rounded-lg px-3 py-2 border ${variance === 0 ? 'text-green-400 bg-green-400/10 border-green-400/20' : 'text-amber-400 bg-amber-400/10 border-amber-400/20'}`}>
                    {variance === 0 ? w('expectedBalances', { amount: money(expected) })
                      : w(variance > 0 ? 'expectedOver' : 'expectedShort', { amount: money(expected), diff: money(Math.abs(variance)) })}
                  </div>
                )}
                {/* A334 + cross-sync stage 1: a shared drawer — what the web POS rang into it is part of the count, whether
                    already downloaded onto this till (webSales) or still only in the cloud (foreign). */}
                {!blind && webPart(report).show ? (
                  <p className="text-xs text-gray-400" data-testid="foreign-cash">
                    {w('webPart', { count: webPart(report).sales, cash: money(webPart(report).cash) })}
                  </p>
                ) : null}
                {!blind && (report?.totals.foreign?.siblings?.count ?? 0) > 0 && (
                  <p className="text-xs text-amber-300" data-testid="sibling-shifts">
                    {/* A342: one count covers both — the cloud closes the web's shift with this close. */}
                    {w('siblings', { names: report!.totals.foreign!.siblings!.shifts?.map(x => x.opened_by_name ?? w('anotherCashier')).join(', ') || w('anotherCashier'),
                      amount: money(report!.totals.foreign!.siblings!.expected) })}
                  </p>
                )}
                {report && report.totals.foreign === null ? (
                  <p className="text-xs text-gray-500" data-testid="foreign-cash-unknown">
                    {w('webUnchecked')}
                  </p>
                ) : null}
                {(noteRequired || closeNotes) && (
                  <textarea value={closeNotes} onChange={e => setCloseNotes(e.target.value)} placeholder={noteRequired ? w('noteForVariance') : w('notesOptional')} rows={2} className={inputCls} />
                )}
                <button onClick={handleClose} disabled={busy || !hasCount || noteRequired || declaredRead.ok === false} className="w-full bg-red-500/90 hover:bg-red-500 disabled:opacity-40 text-white font-bold rounded-xl py-2.5 text-sm transition-colors">
                  {busy && <span className="btn-spinner" aria-hidden="true" />}{busy ? w('closing') : blind ? w('closeShift') : w('closeAndPrint')}
                </button>

                {/* The escape hatch for a shift nobody counted — typically one
                    left open overnight. Kept below the real close, styled as a
                    plain link, because it must be available and must never look
                    like the normal way to end a day. Shown only to staff who can
                    actually force-close (A59): has('shifts.force_close') ||
                    has('settings.manage'), the same rule the server enforces —
                    so the button no longer 403s for cashiers who can't use it. */}
                {canForceClose && (!showForce ? (
                  <button
                    onClick={() => setShowForce(true)}
                    className="w-full text-xs text-gray-400 hover:text-amber-400 transition-colors pt-1"
                  >
                    {w('cantCount')}
                  </button>
                ) : (
                  <div className="border border-amber-500/30 bg-amber-500/5 rounded-lg p-3 space-y-2">
                    <p className="text-xs text-amber-200">
                      {w('forceNote')}
                    </p>
                    <textarea
                      value={forceReason}
                      onChange={e => setForceReason(e.target.value)}
                      placeholder={w('whyNoCount')}
                      rows={2}
                      className={inputCls}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => { setShowForce(false); setForceReason(''); }}
                        className="flex-1 py-2 rounded-lg text-xs border border-gray-700 text-gray-200 hover:bg-gray-800 transition-colors"
                      >
                        {w('cancel')}
                      </button>
                      <button
                        onClick={handleForceClose}
                        disabled={busy || !forceReason.trim()}
                        className="flex-1 py-2 rounded-lg text-xs bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white transition-colors"
                      >
                        {busy && <span className="btn-spinner" aria-hidden="true" />}{busy ? w('closing') : w('closeUnreconciled')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </>
          )}

          {/* ── Expenses tab ── */}
          {!loading && report && !finalReport && activeTab === 'expenses' && (
            <>
              {/* New expense form */}
              <div className="border border-gray-800 rounded-xl p-4 space-y-3">
                <p className="text-sm text-gray-300 font-medium">{w('recordExpense')}</p>

                {/* Category picker (+ A341: a manager adds a type) */}
                <div className="flex gap-2">
                  <select
                    value={expCatId}
                    onChange={e => setExpCatId(e.target.value)}
                    className={inputCls + ' appearance-none'}>
                    <option value="">{w('noCategory')}</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  {canAddExpenseType && !addingType && (
                    <button type="button" onClick={() => { setAddingType(true); setExpError(''); }}
                      className="flex-shrink-0 text-sm text-gray-200 hover:text-white border border-gray-600 hover:border-gray-400 rounded-lg px-3 transition-colors">
                      {w('addType')}
                    </button>
                  )}
                </div>
                {canAddExpenseType && addingType && (
                  <div data-testid="add-expense-type" className="flex gap-2">
                    <input
                      type="text" autoFocus maxLength={60}
                      value={newTypeName}
                      onChange={e => setNewTypeName(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') void saveNewType(); if (e.key === 'Escape') setAddingType(false); }}
                      placeholder={w('newTypePh')}
                      className={inputCls}
                    />
                    <button type="button" disabled={typeBusy} onClick={() => void saveNewType()}
                      className="flex-shrink-0 text-sm font-medium bg-action-500 hover:bg-action-400 disabled:opacity-50 text-gray-950 rounded-lg px-3 transition-colors">
                      {typeBusy ? w('saving') : w('save')}
                    </button>
                    <button type="button" disabled={typeBusy} onClick={() => { setAddingType(false); setNewTypeName(''); }}
                      className="flex-shrink-0 text-sm text-gray-300 hover:text-white px-2 transition-colors">
                      {w('cancel')}
                    </button>
                  </div>
                )}

                <input
                  type="text"
                  value={expDesc}
                  onChange={e => setExpDesc(e.target.value)}
                  placeholder={w('descriptionPh')}
                  className={inputCls}
                />
                <input
                  type="number"
                  inputMode="decimal"
                  value={expAmount}
                  onChange={e => setExpAmount(e.target.value)}
                  placeholder={w('amountIn', { currency })}
                  className={inputCls}
                />

                {/* 0.6.27: paid with — cash leaves the drawer; M-Pesa etc. come off that method's total at close. */}
                <div data-testid="expense-method">
                  <p className="text-xs text-gray-300 mb-1.5">{w('paidWith')}</p>
                  <div className="flex flex-wrap gap-2">
                    {expenseMethodChoices(methodOptions).map(m => (
                      <button key={m} type="button" onClick={() => setExpMethod(m)} aria-pressed={expMethod === m}
                        className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${expMethod === m
                          ? 'bg-action-700 border-action-500 text-white' : 'bg-gray-800 border-gray-700 text-gray-200 hover:border-gray-500'}`}>
                        <MethodDot method={m} />{methodName(m, methodOptions)}
                      </button>
                    ))}
                  </div>
                  {expMethod !== 'cash' && (
                    <p className="text-[11px] text-gray-400 mt-1">{w('notFromDrawer', { method: mName(expMethod) })}</p>
                  )}
                </div>

                {/* 0.6.37 (A388): a manager approves every expense — signed in, or their PIN here. A594: without "Record
                    expenses" the screen says so first (ask a manager). */}
                {!isManager && !expenseOwnRight && <p className="text-xs text-amber-200" data-testid="expense-ask-manager">{w('expenseAskManager')}</p>}
                {!isManager && (
                  <input type="password" inputMode="numeric" autoComplete="off" value={expPin} data-testid="expense-pin"
                    onChange={e => setExpPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder={w('pinApprovesExpense')} className={inputCls} />
                )}
                {expError   && <p className="text-red-400 text-xs">{expError}</p>}
                {expSuccess && <p className="text-green-400 text-xs">{expSuccess}</p>}

                <button
                  onClick={handleExpense}
                  disabled={expBusy}
                  className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 text-gray-950 font-bold rounded-xl py-2.5 text-sm transition-colors">
                  {expBusy ? w('saving') : w('saveExpense')}
                </button>
              </div>

              {/* List of expenses this shift */}
              {expList.length > 0 ? (
                <div className="border border-gray-800 rounded-xl overflow-hidden">
                  <p className="text-xs text-gray-300 px-4 py-2 border-b border-gray-800">{w('thisShift')}</p>
                  <div className="divide-y divide-gray-800">
                    {expList.map(e => (
                      <div key={e.id} className="flex items-center justify-between px-4 py-2.5 gap-2">
                        <div className="min-w-0">
                          <p className="text-white text-sm truncate">{expenseLabel(e.category_name, e.description, e.payment_method, methodName(e.payment_method ?? 'cash', methodOptions))}</p>
                          <p className="text-gray-400 text-xs">
                            {new Date(e.created_at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}
                            {e.sync_status === 'pending' && <span className="ms-1.5 text-amber-500">{w('notSynced')}</span>}
                          </p>
                        </div>
                        <span className="text-white font-semibold tabular-nums text-sm flex-shrink-0">
                          {money(Number(e.amount))}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between px-4 py-2.5 text-sm font-semibold border-t border-gray-700">
                      <span className="text-gray-400">{w('total')}</span>
                      <span className="text-white">{money(expList.reduce((s, e) => s + Number(e.amount), 0))}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-gray-400 text-sm text-center py-4">{w('noExpenses')}</p>
              )}
            </>
          )}
        </div>
      </div>

      {confirming && finalReport && (
        <Suspense fallback={null}><ConfirmShiftModal
          shiftId={finalReport.shift.id}
          cashierName={finalReport.shift.cashier_name}
          openedAt={finalReport.shift.opened_at} closedAt={finalReport.shift.closed_at}
          methods={finalReport.confirmation?.methods ?? finalReport.confirmation?.lines.map((l) => l.method) ?? ['cash']}
          currency={currency}
          onClose={() => setConfirming(false)}
          onDone={async () => {
            setConfirming(false);
            try { setFinalReport(await posApi.shift.zreport(finalReport.shift.id)); } catch { /* keep the closed report */ }
          }}
        /></Suspense>
      )}
    </div>
  );
}

// Compact on-screen rows (the printable version is ZReportView).
function ZReportRows({ report, money }: { report: ZReport; money: (n: number) => string }) {
  const w = useWords(SHIFT_WORDS);
  const mw = useMethodWords();
  const { shift, byMethod, totals } = report;
  const people = report.byCashier ?? [];   // A442: who sold what on this drawer
  const Line = ({ l, v, strong, dot }: { l: string; v: string; strong?: boolean; dot?: string }) => (
    <div className={`flex justify-between text-sm ${strong ? 'font-semibold text-white' : 'text-gray-400'}`}>
      <span>{dot && <MethodDot method={dot} />}{l}</span><span dir="ltr">{v}</span>
    </div>
  );
  return (
    <div className="space-y-1.5">
      {/* A442: with more than one person selling, the shift is the drawer that one of them opened. */}
      <Line l={people.length > 1 ? w('openedBy') : w('cashier')} v={shift.cashier_name} />
      <Line l={w('orders')}  v={String(totals.orderCount)} />
      <Line l={w('grossSales')} v={money(totals.grossSales)} strong />
      <div className="border-t border-gray-800 my-2" />
      {byMethod.length === 0
        ? <p className="text-xs text-gray-400">{w('noSalesYet')}</p>
        : byMethod.map(m => (
          <Line key={m.method} dot={m.method} l={`${mw.name(m.method, m.method[0].toUpperCase() + m.method.slice(1))} (${m.orders})`} v={money(m.amount)} />
        ))}
      {people.length > 0 && (
        <div data-testid="zreport-by-cashier">
          <div className="border-t border-gray-800 my-2" />
          <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">{w('salesByCashier')}</p>
          {people.map((c) => (
            <div key={c.cashier_id ?? 'none'} className="mb-1.5">
              <Line l={`${c.name} (${c.orders})`} v={money(c.sales)} strong />
              {c.byMethod.map((m) => (
                <div key={m.method} className="flex justify-between text-xs text-gray-400 ps-3">
                  <span><MethodDot method={m.method} />{mw.name(m.method, methodLabel(m.method))}</span><span className="tabular-nums">{money(m.amount)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="border-t border-gray-800 my-2" />
      <Line l={w('openingFloatPlain')} v={money(shift.opening_float)} />
      <Line l={w('cashSales')}    v={money(totals.cashSales)} />
      <Line l={w('floatInOut')} v={`${money(totals.floatIn)} / ${money(totals.floatOut)}`} />
      <Line l={w('expectedCash')} v={money(shift.expected_cash)} strong />
      {totals.voidCount > 0 && <Line l={w('voids')} v={String(totals.voidCount)} />}
    </div>
  );
}
