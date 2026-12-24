/**
 * ConfirmShiftModal — A365: a manager confirms a closed shift with a recount of every payment method, approved with
 * their own PIN. A452 (owner, 2026-10-12: "let the manager see what the system holds … so that he can get the variance
 * before confirming"): a manager signed in sees the expected figure per method and the variance as they type. The
 * cashier's own close stays blind; a manager confirming with a PIN on the cashier's screen sees no expected figures.
 * A527: the signed-in manager also sees the cash in four lines (float, cash sold, both, what the cashier keyed in).
 */
import { useEffect, useState } from 'react';
import { posApi, type Confirmation } from '../lib/posApi';
import { methodName, readAmounts, cashLines, type MethodOption, type CashBreakdown } from '@zaptill/core/shiftConfirm';
import { reasonsNeeded, missingReasons, REASON_MAX } from '@zaptill/core/confirmReasons';
import MethodDot from '@zaptill/ui/MethodDot';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_SHIFTS_WORDS } from '@zaptill/core/words/office/daily/shifts';

/** The cash lines' words, by core/shiftConfirm cashLines key (an unknown key keeps its own label). */
const CASH_WORD = { float: 'cash_float', sold: 'cash_sold', float_sold: 'cash_float_sold', other: 'cash_other', expected: 'cash_expected', cashier: 'cash_cashier' } as const;

interface Props {
  shiftId: string;
  cashierName: string;
  /** Codes to recount — the shift's declared methods (cash first). */
  methods: string[];
  currency: string;
  /** 0.6.29: the shift's open and close times, at the head of the table. */
  openedAt?: string | null;
  closedAt?: string | null;
  /** A433: a shift another till holds — read and confirmed on the cloud, not this till's own record. */
  remote?: boolean;
  onDone: (c: Confirmation) => void;
  onClose: () => void;
}

export default function ConfirmShiftModal({ shiftId, cashierName, methods, currency, openedAt, closedAt, remote = false, onDone, onClose }: Props) {
  const w = useWords(DAILY_SHIFTS_WORDS);
  const cashWord = (l: { key: string; label: string }) => { const k = CASH_WORD[l.key as keyof typeof CASH_WORD]; return k ? w(k) : l.label; };
  const names = (ms: string[]) => ms.map((m) => methodName(m, options)).join(', ');
  // Who confirmed and when — the same as core/shiftConfirm confirmationLabel, in the screen's language.
  const confirmedLine = (c: Confirmation) => {
    const t = c.confirmed_at ? new Date(c.confirmed_at) : null;
    const hm = t && !isNaN(t.getTime()) ? ` ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
    return w('confirmedBy', { name: c.confirmed_by_name ?? w('aManager'), time: hm }) + (c.self ? w('selfConfirmedTag') : '');
  };
  const [options, setOptions] = useState<MethodOption[]>([]);
  const [pin, setPin] = useState('');
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Confirmation | null>(null);
  // 0.6.23: a manager already signed in confirms as themselves — no PIN (owner: "do they need to key in their password?").
  const [signedInManager, setSignedInManager] = useState(false);
  // 0.6.27 ('confirm_shows_cashier_figures'): the cashier's figure beside each box, and a reason where they differ.
  const [view, setView] = useState<{ showCashier: boolean; declared: Record<string, number> | null; expected?: Record<string, number> | null; cash?: CashBreakdown | null }>({ showCashier: false, declared: null });
  const showExpected = !!view.expected;   // A452
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const codes = [...new Set(['cash', ...methods.map((m) => m.toLowerCase())])];

  useEffect(() => {
    (remote ? posApi.shift.remoteConfirmView(shiftId) : posApi.shift.confirmView(shiftId)).then(setView).catch(() => {});
    posApi.pos.paymentMethods().then(setOptions).catch(() => {});
    posApi.shift.canConfirm().then((v) => setSignedInManager(v === true)).catch(() => setSignedInManager(false));
  }, []);

  const when = (iso?: string | null) => (iso
    ? new Date(iso).toLocaleString('en-KE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  const money = (n: number) => `${currency} ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const submit = async () => {
    const r = readAmounts(inputs, codes);
    if (r.ok === false) { setError(w('enterCountedFor', { list: names(r.missing) })); return; }
    if (view.showCashier) {
      const missing = missingReasons(reasonsNeeded(view.declared, r.map), reasons);
      if (missing.length) { setError(w('giveReason', { list: names(missing) })); return; }
    }
    if (!signedInManager && !pin.trim()) { setError(w('enterPin')); return; }
    setBusy(true); setError('');
    try {
      const confirm = remote ? posApi.shift.remoteConfirm : posApi.shift.confirm;
      const c = await confirm(shiftId, signedInManager ? undefined : pin.trim(), r.map, view.showCashier ? reasons : undefined);
      setResult(c); setPin('');
    } catch (e: any) { setError(e?.message ?? w('couldNotConfirm')); }
    finally { setBusy(false); }
  };

  const inputCls = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-action-500';

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center px-4 z-[60] animate-fade-in" data-testid="confirm-shift">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col animate-pop-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="text-white font-bold">{result ? w('shiftConfirmed') : w('confirmTitle', { name: cashierName })}</h2>
          <button onClick={() => (result ? onDone(result) : onClose())} className="text-gray-300 hover:text-white">✕</button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          {error && <p className="text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">{error}</p>}

          {!result && (
            <>
              <p className="text-xs text-gray-400">
                {w('managerSays', { text: w(showExpected ? 'helpExpected' : view.showCashier ? 'helpCashier' : 'helpBlind') })}
              </p>
              {/* 0.6.29 (owner): one table — who, when, and per method the cashier's figure, the manager's own count
                  (the confirm or the dispute) and the reason where they differ. */}
              <div className="text-xs text-gray-300 grid grid-cols-2 gap-x-3 gap-y-1" data-testid="confirm-head">
                <span className="text-gray-500">{w('colCashier')}</span><span className="text-end">{cashierName}</span>
                <span className="text-gray-500">{w('colShift')}</span>
                <span className="text-end">{when(openedAt)} – {closedAt ? when(closedAt) : w('open')}</span>
              </div>
              {/* A527 (owner, 2026-10-17): the cash in four lines — the float, cash sold, the two together and what the
                  cashier keyed in (with cash in/out and the drawer's expected when there was any). Managers only. */}
              {view.cash && (
                <div className="bg-gray-800/60 rounded-lg px-3 py-2 text-sm" data-testid="confirm-cash">
                  {cashLines(view.cash).map((l) => (
                    <div key={l.key} data-testid={`confirm-cash-${l.key}`}
                      className={`flex justify-between gap-3 py-0.5 ${l.key === 'cashier' ? 'border-t border-gray-700 mt-1 pt-1.5' : ''}`}>
                      <span className={l.strong ? 'text-white font-medium' : 'text-gray-300'}>{cashWord(l)}</span>
                      <span dir="ltr" className={`tabular-nums ${l.strong ? 'text-white font-semibold' : 'text-gray-100'}`}>
                        {l.amount == null ? w('notKeyedIn') : money(l.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <table className="w-full text-sm" data-testid="confirm-table">
                <thead>
                  <tr className="text-xs text-gray-500 text-start">
                    <th className="font-normal pb-1">{w('colMethod')}</th>
                    {showExpected && <th className="font-normal pb-1 text-end pe-2">{w('colExpected')}</th>}
                    {view.showCashier && <th className="font-normal pb-1 text-end pe-2">{w('colCashier')}</th>}
                    <th className="font-normal pb-1">{w('colManagerCur', { currency })}</th>
                    {showExpected && <th className="font-normal pb-1 text-end">{w('colVariance')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => {
                    const cashierSaid = view.showCashier && view.declared ? (view.declared[c] ?? 0) : null;
                    const typed = inputs[c] ?? '';
                    const differs = cashierSaid !== null && typed.trim() !== '' && Math.round(Number(typed) * 100) !== Math.round(cashierSaid * 100);
                    const expectedHere = showExpected ? Number(view.expected?.[c] ?? 0) : null;
                    const variance = expectedHere !== null && typed.trim() !== '' && Number.isFinite(Number(typed)) ? Math.round((Number(typed) - expectedHere) * 100) / 100 : null;
                    return [
                      <tr key={c} className="align-middle">
                        <td className="py-1 text-gray-200 whitespace-nowrap"><MethodDot method={c} />{methodName(c, options)}</td>
                        {showExpected && (
                          <td dir="ltr" className="py-1 pe-2 text-end text-gray-200 tabular-nums" data-testid={`expected-${c}`}>{money(expectedHere ?? 0)}</td>
                        )}
                        {view.showCashier && (
                          <td dir="ltr" className="py-1 pe-2 text-end text-gray-300 tabular-nums" data-testid={`cashier-${c}`}>{money(cashierSaid ?? 0)}</td>
                        )}
                        <td className="py-1">
                          <input type="number" inputMode="decimal" value={typed} placeholder="0.00" className={inputCls + (differs ? ' border-amber-500/60' : '')}
                            data-testid={`confirm-${c}`} onWheel={(e) => (e.target as HTMLInputElement).blur()}
                            onChange={(e) => setInputs({ ...inputs, [c]: e.target.value })} />
                        </td>
                        {showExpected && (
                          <td data-testid={`variance-${c}`} className={`py-1 ps-2 text-end tabular-nums whitespace-nowrap ${variance === null ? 'text-gray-500' : variance === 0 ? 'text-gray-300' : variance > 0 ? 'text-amber-300' : 'text-red-300'}`}>
                            {variance === null ? '—' : variance === 0 ? w('balanced') : w(variance > 0 ? 'overBy' : 'shortBy', { amount: money(Math.abs(variance)) })}
                          </td>
                        )}
                      </tr>,
                      differs && (
                        <tr key={`${c}-reason`}>
                          <td colSpan={2 + (view.showCashier ? 1 : 0) + (showExpected ? 2 : 0)} className="pb-2">
                            <input type="text" maxLength={REASON_MAX} value={reasons[c] ?? ''} data-testid={`reason-${c}`}
                              placeholder={w(Number(typed) > (cashierSaid ?? 0) ? 'reasonMore' : 'reasonLess', { method: methodName(c, options) })}
                              className={inputCls + ' border-amber-500/50'}
                              onChange={(e) => setReasons({ ...reasons, [c]: e.target.value })} />
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </tbody>
              </table>
              {!signedInManager && (
                <div data-testid="confirm-pin">
                  <label className="block text-xs text-gray-300 mb-1">{w('managerPin')}</label>
                  <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} className={inputCls} />
                </div>
              )}
              <button onClick={() => void submit()} disabled={busy}
                className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 text-gray-950 font-bold rounded-xl py-2.5 text-sm">
                {busy && <span className="btn-spinner" aria-hidden="true" />}{busy ? w('confirming') : w('confirmShift')}
              </button>
            </>
          )}

          {result && (
            <>
              <p className={`text-sm ${result.self ? 'text-amber-300' : 'text-gray-200'}`}>
                {confirmedLine(result)}
              </p>
              <table className="w-full text-xs text-gray-300">
                <thead><tr className="text-gray-500"><th className="text-start">{w('colMethod')}</th><th className="text-end">{w('colCashier')}</th><th className="text-end">{w('colCounted')}</th><th className="text-end">{w('colExpected')}</th></tr></thead>
                <tbody>
                  {result.lines.map((l) => (
                    <tr key={l.method} className={l.mismatch ? 'text-amber-300' : ''} data-testid={`confirm-line-${l.method}`}>
                      <td><MethodDot method={l.method} />{methodName(l.method, options)}</td>
                      <td dir="ltr" className="text-end">{money(l.declared ?? 0)}</td>
                      <td dir="ltr" className="text-end">{money(l.confirmed ?? 0)}</td>
                      <td dir="ltr" className="text-end">{money(l.expected ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.lines.some((l) => l.mismatch) && (
                <p className="text-xs text-amber-300">{w('countDiffers')}</p>
              )}
              {result.lines.filter((l) => l.reason).map((l) => (
                <p key={`r-${l.method}`} className="text-xs text-gray-300">{w('reasonLine', { method: methodName(l.method, options), reason: l.reason ?? '' })}</p>
              ))}
              {result.lines.filter((l) => Math.round((l.variance ?? 0) * 100) !== 0).map((l) => (
                <p key={l.method} className="text-xs text-red-300">
                  {methodName(l.method, options)}: {w((l.variance ?? 0) > 0 ? 'overBy' : 'shortBy', { amount: money(Math.abs(l.variance ?? 0)) })}
                </p>
              ))}
              <button onClick={() => onDone(result)} className="w-full bg-action-500 hover:bg-action-400 text-gray-950 font-bold rounded-xl py-2.5 text-sm">{w('done')}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
