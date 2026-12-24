/**
 * DayCloseTab — the manager's end-of-day cash sign-off for THIS till.
 *
 * This is the escape route for the trading-day gate. The gate refuses to open a
 * new day, or to sell, while the previous day is still open — so without this
 * screen a till would be stranded the first morning nobody closed it. The
 * enforcement and the way out have to ship together.
 *
 * BLIND BY DEFAULT
 *   Expected cash is hidden until the manager has entered their count. This is
 *   the second count of the day — each cashier already counted their own drawer
 *   at their own close — and two counts by two people is the entire point. A
 *   counter who can see the target can close a shortage to zero without ever
 *   deciding to; showing the figure first quietly converts a control into
 *   paperwork. It can still be revealed, because someone investigating a known
 *   discrepancy has a legitimate reason to look, but it is a deliberate act.
 *
 * UNCOUNTED DRAWERS ARE CALLED OUT
 *   A day containing a force-closed shift is not "balanced" whatever the
 *   arithmetic says, because nobody counted that drawer. It is surfaced as its
 *   own line rather than folded into the totals.
 */

import { useCallback, useEffect, useState } from 'react';
import { posApi, type AwaitingShift } from '../lib/posApi';
import ConfirmShiftModal from '../components/ConfirmShiftModal';
import { CreditAwaitingNotice } from '../components/CreditSalesTab';   // A545
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { DAILY_DAY_CLOSE_WORDS } from '@zaptill/core/words/office/daily/dayClose';
import { DAILY_SHIFTS_WORDS } from '@zaptill/core/words/office/daily/shifts';
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

interface Props { currency: string }

interface Conflict {
  id: string;
  cashier_name: string;
  business_date: string | null;
  notes: string | null;
}

interface Summary {
  day: { id: string; business_date: string };
  shifts: number;
  unreconciledShifts: number;
  expectedCash: number;
  countedCash: number;
  variance: number;
}

export default function DayCloseTab({ currency }: Props) {
  usePageLanguage();
  const w = useWords(DAILY_DAY_CLOSE_WORDS);
  const sw = useWords(DAILY_SHIFTS_WORDS);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [gate, setGate] = useState<{ canTrade: boolean; reason?: string } | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [showExpected, setShowExpected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState<Summary | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [retryBusy, setRetryBusy] = useState<string | null>(null);
  const [retryMsg, setRetryMsg] = useState<Record<string, string>>({});

  const [loadError, setLoadError] = useState('');
  // A365: shifts a manager must confirm before the day can close.
  const [awaiting, setAwaiting] = useState<AwaitingShift[]>([]);
  const [confirmingShift, setConfirmingShift] = useState<AwaitingShift | null>(null);

  // Four INDEPENDENT calls, deliberately not Promise.all.
  //
  // With Promise.all, one rejection skipped every setState and the screen fell
  // through to "No trading day is open on this till" — which is not just unhelpful
  // but WRONG: a day was open, we simply could not ask. A UI that reports absence
  // when it means failure sends someone hunting for a data problem that does not
  // exist. (That is exactly what happened: day:conflicts threw "no such table:
  // staff" and blanked the whole tab.)
  const load = useCallback(async () => {
    setLoadError('');
    const couldNotRead = (what: 'what_summary' | 'what_gate' | 'what_manager' | 'what_conflicts' | 'what_awaiting') => (e: unknown) => {
      console.error(`[DayClose] ${what} failed:`, e);
      setLoadError(w('couldNotRead', { what: w(what) }));
      return null;
    };

    const [s, g, m, c] = await Promise.all([
      posApi.day.summary().catch(couldNotRead('what_summary')),
      posApi.day.gate().catch(couldNotRead('what_gate')),
      posApi.day.isManager().catch(couldNotRead('what_manager')),
      posApi.day.conflicts().catch(couldNotRead('what_conflicts')),
    ]);

    setSummary((s ?? null) as Summary | null);
    setGate(g);
    setIsManager(m === true);
    setConflicts(Array.isArray(c) ? c : []);
    const a = await posApi.shift.awaiting().catch(couldNotRead('what_awaiting'));
    setAwaiting(Array.isArray(a) ? a : []);
  }, [w]);

  useEffect(() => { void load(); }, [load]);

  const retryConflict = async (shiftId: string) => {
    setRetryBusy(shiftId);
    setRetryMsg(m => ({ ...m, [shiftId]: '' }));
    try {
      const r = await posApi.day.retryConflict(shiftId);
      if (!r.ok) {
        setRetryMsg(m => ({ ...m, [shiftId]: sayText(r.error) || w('couldNotRetry') }));
        return;
      }
      // The re-arm triggered a push in main. Give it a moment, then reload: if
      // the cause has cleared, the card row disappears; if not, the row comes
      // back as 'conflict' carrying the server's fresh reason — which is the
      // honest outcome, not a failure of the button.
      await new Promise(res => setTimeout(res, 2500));
      await load();
      setRetryMsg(m => ({ ...m, [shiftId]: w('reoffered') }));
    } finally {
      setRetryBusy(null);
    }
  };

  const money = (v: number) =>
    `${currency} ${v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleClose = async () => {
    const amount = Number(counted);
    if (!Number.isFinite(amount) || amount < 0) { setMsg(w('enterCash')); return; }
    setBusy(true); setMsg('');
    const res = await posApi.day.close(amount, notes.trim() || undefined);
    setBusy(false);
    if (!res.ok) { setMsg(sayText(res.error) || w('couldNotClose')); return; }
    setResult(res.summary as Summary);
    setCounted(''); setNotes(''); setShowExpected(false);
    await load();
  };

  if (result) {
    const over = result.variance > 0;
    return (
      <div className="max-w-xl space-y-4">
        <h2 className="text-lg font-semibold text-white">{w('dayClosed')}</h2>
        <div className="bg-gray-800/50 rounded-lg p-4 space-y-2 text-sm">
          <Row label={w('tradingDate')} value={result.day.business_date} />
          <Row label={w('counted')} value={money(result.countedCash)} />
          <Row label={w('expected')} value={money(result.expectedCash)} />
          <div className="border-t border-gray-700 pt-2">
            <Row
              label={w('variance')}
              value={`${over ? '+' : ''}${money(result.variance)}`}
              className={Math.abs(result.variance) < 0.005 ? 'text-green-400'
                : over ? 'text-amber-400' : 'text-red-400'}
            />
          </div>
        </div>
        <button onClick={() => setResult(null)}
          className="text-xs text-gray-400 hover:text-white transition-colors">
          {w('back')}
        </button>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="max-w-xl space-y-3">
        <h2 className="text-lg font-semibold text-white">{w('closeTheDay')}</h2>
        {loadError && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
            <p className="text-sm text-red-300">{loadError}</p>
          </div>
        )}
        <p className="text-sm text-gray-400">{w('noDayOpen')}</p>
        {gate && !gate.canTrade && (
          <p className="text-sm text-amber-400">{gate.reason}</p>
        )}
      </div>
    );
  }

  const stale = gate && !gate.canTrade;

  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('closeTheDay')}</h2>
        <p className="text-sm text-gray-400">
          {(() => { const [a, b] = w('tradingDateOn', { date: '\u0000' }).split('\u0000'); return <>{a}<span className="text-white">{summary.day.business_date}</span>{b}</>; })()}
        </p>
        {/* A364: a cash-up, not the end of trading — a later shift reopens the day. */}
        <p data-testid="day-close-cashup" className="text-xs text-gray-500">
          {w('cashUp')}
        </p>
      </div>
      {/* A545: credit sales still waiting for a manager — said, never a block on the close (the owner: no deadlocks). */}
      <CreditAwaitingNotice />

      {loadError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
          <p className="text-sm text-red-300">{loadError}</p>
        </div>
      )}

      {/* Shifts the server refused. Shown first because each one is a cashier who
          cannot open a drawer anywhere until it is resolved — more urgent than
          today's cash-up, and invisible everywhere else in the app. */}
      {conflicts.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 space-y-2">
          <p className="text-sm text-red-300 font-medium">
            {w('shiftsNotSynced', { count: conflicts.length })}
          </p>
          {conflicts.map(c => (
            <div key={c.id} className="text-xs text-red-300/80 flex items-start gap-3">
              <div className="flex-1">
                <span className="text-red-200">{c.cashier_name}</span>
                {c.business_date && <span className="text-red-400/60"> · {c.business_date}</span>}
                <p className="text-red-400/70">
                  {/* The server's actual refusal, written to notes by the sync
                      engine. The old hardcoded sentence asserted one cause for
                      every conflict and promised a sync that nothing retried. */}
                  {c.notes ? sayText(c.notes) : w('serverRefused')}
                </p>
                {retryMsg[c.id] && <p className="text-red-200/90 mt-0.5">{retryMsg[c.id]}</p>}
              </div>
              <button
                onClick={() => retryConflict(c.id)}
                disabled={retryBusy === c.id}
                className="text-xs px-2.5 py-1 rounded-md bg-red-600/80 hover:bg-red-500 text-white transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {retryBusy === c.id ? w('retrying') : w('retrySync')}
              </button>
            </div>
          ))}
        </div>
      )}

      {stale && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
          <p className="text-sm text-amber-300">{gate?.reason}</p>
          <p className="text-xs text-amber-400/70 mt-1">
            {w('cannotSell')}
          </p>
        </div>
      )}

      {!isManager && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
          <p className="text-sm text-red-300">
            {w('onlyManager')}
          </p>
        </div>
      )}

      {/* A365: every shift is confirmed by a manager (blind recount of every method) before the day closes. */}
      {awaiting.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 space-y-2" data-testid="awaiting-shifts">
          <p className="text-sm text-amber-200 font-medium">
            {sw('awaitsN', { count: awaiting.length })}
          </p>
          {awaiting.map((a) => (
            <div key={a.id} className="flex items-center justify-between text-xs text-amber-100/90">
              <span>{a.cashier_name} · {hm(a.opened_at)}–{hm(a.closed_at)}</span>
              <button onClick={() => setConfirmingShift(a)} data-testid={`confirm-${a.id}`}
                className="bg-action-600 hover:bg-action-500 text-white rounded px-2.5 py-1">{sw('confirm')}</button>
            </div>
          ))}
        </div>
      )}
      {confirmingShift && (
        <ConfirmShiftModal
          shiftId={confirmingShift.id} cashierName={confirmingShift.cashier_name} methods={confirmingShift.methods}
          openedAt={confirmingShift.opened_at} closedAt={confirmingShift.closed_at}
          currency={currency}
          onClose={() => setConfirmingShift(null)}
          onDone={async () => { setConfirmingShift(null); await load(); }}
        />
      )}

      <div className="bg-gray-800/50 rounded-lg p-4 space-y-2 text-sm">
        <Row label={w('drawersOnDay')} value={String(summary.shifts)} />
        {summary.unreconciledShifts > 0 && (
          <Row
            label={w('drawersUncounted')}
            value={String(summary.unreconciledShifts)}
            className="text-amber-400"
          />
        )}
        <Row label={w('cashiersTotal')} value={money(summary.countedCash)} />
      </div>

      {summary.unreconciledShifts > 0 && (
        <p className="text-xs text-amber-400/80">
          {w('forceClosedNote', { count: summary.unreconciledShifts })}
        </p>
      )}

      <div className="space-y-2">
        <label className="block text-sm text-gray-300">{w('cashYouCounted')}</label>
        <input
          type="number" min={0} step="0.01" inputMode="decimal"
          value={counted}
          disabled={!isManager || busy}
          onChange={e => setCounted(e.target.value)}
          placeholder="0.00"
          className="w-40 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white
                     disabled:opacity-50"
        />
        {/* Expected stays hidden until asked for. Counting to a known figure is
            how a shortage becomes a zero without anyone deciding to. */}
        {showExpected ? (
          <p className="text-xs text-gray-400">
            {w('expectedLine', { amount: money(summary.expectedCash) })}
            {counted !== '' && (
              <span className="ms-2 text-gray-500">
                {w('varianceArrow', { amount: money(Number(counted) - summary.expectedCash) })}
              </span>
            )}
          </p>
        ) : (
          <button onClick={() => setShowExpected(true)}
            className="block text-xs text-gray-500 hover:text-gray-300 transition-colors">
            {w('showExpected')}
          </button>
        )}
      </div>

      <div className="space-y-1">
        <label className="block text-sm text-gray-300">{w('notes')}</label>
        <textarea
          rows={2} value={notes} disabled={!isManager || busy}
          onChange={e => setNotes(e.target.value)}
          placeholder={w('notesPh')}
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm
                     disabled:opacity-50"
        />
      </div>

      {msg && <p className="text-sm text-red-400">{msg}</p>}

      {awaiting.length > 0 && (
        <p className="text-sm text-amber-300" data-testid="close-blocked">
          {w('confirmFirst')}
        </p>
      )}

      <button
        onClick={handleClose}
        disabled={!isManager || busy || counted === '' || awaiting.length > 0}
        className="bg-action-600 hover:bg-action-500 disabled:bg-gray-700 disabled:text-gray-500
                   text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
      >
        {busy ? w('closing') : w('countVerified')}
      </button>
    </div>
  );
}

function hm(iso: string | null): string {
  if (!iso) return '?';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '?' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function Row({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-gray-400">{label}</span>
      <span dir="ltr" className={`text-white ${className}`}>{value}</span>
    </div>
  );
}
