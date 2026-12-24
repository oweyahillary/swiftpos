/**
 * TillsAndDays — A523: every till of the business, its open trading day and drawers, and what waits for it — with the
 * actions that close them from the cloud.
 *
 * Owner, 2026-10-17: "I don't want this back and forth, clients not being able to do simple tasks day to day operations,
 * to make it worse there is no location on the cloud where I can close day as the owner or tech support remote force
 * close." One screen per till: name / code, branch, version, when it last synced, its open day, its open drawers (who,
 * since when, float, expected so far when the viewer may see figures), the shifts waiting for a manager, the closes
 * waiting for it (and why), retired / silent flags. Actions — each asks for a short reason, a tick when the till is
 * silent (its sales since are not on the web yet), and is recorded:
 *   • Close day — on the confirmed shift counts, or a count entered; it takes effect on the web AT ONCE and the till
 *     adopts it when it connects. A drawer still open refuses, unless "force-close the open drawer first" is ticked.
 *   • Force-close drawer (uncounted), or close it with a count.
 *   • Withdraw a stuck close; close a retired / silent till's day as abandoned.
 * Used by the owner (pages/TillsDaysPage, every branch), the manager portal (their branch — shifts.close_day /
 * shifts.force_close) — cloud: routes/tills-days.ts — and, as its own card, the admin portal.
 */
import { useCallback, useEffect, useState } from 'react';
import { money, dateTime } from '../lib/format';
import { syncRecent } from '../lib/tillSync';
import { useWords } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_TILLS_WORDS } from '@zaptill/core/words/office/daily/tills';
import { useTillSync } from './CountedCloseModal';
import { whenVisible } from '../lib/visiblePoll';   // A591
import { CreditAwaitingNotice } from './CreditSalesToConfirm';   // A545

interface Client { get: <T>(p: string) => Promise<T>; post: <T>(p: string, body?: unknown) => Promise<T> }

interface Drawer { id: string; cashier_name: string; opened_at: string; opening_float: number; expected_cash: number | null }
interface Awaiting { id: string; cashier_name: string; closed_at: string | null }
interface Waiting { id: string; business_date: string; created_at: string; delivered_at: string | null; waiting: boolean; code: string | null; error: string | null; cloud_closed: boolean; reason: string | null }
interface Till {
  device_id: string; label: string; branch_id: string | null; branch_name: string | null; app_version: string | null; last_sync_at: string | null;
  silent: boolean; long_silent: boolean; retired: boolean; on_fleet: boolean; may_abandon: boolean;
  open_days: Array<{ id: string; business_date: string; opened_at: string | null }>;
  open_drawers: Drawer[]; awaiting: Awaiting[]; pending: Waiting[];
}
interface Overview { tills: Till[]; may: { close_day: boolean; force_close: boolean }; sees_figures: boolean; abandon_after_hours: number }

type Action =
  | { kind: 'close_day'; till: Till; date: string }
  | { kind: 'drawer'; till: Till; drawer: Drawer; counted: boolean }
  | { kind: 'cancel'; till: Till; waiting: Waiting }
  | { kind: 'abandon'; till: Till; date: string };

/** The cloud's wait codes (kept as sent) → their words. */
const WAIT_CODE = { DRAWER_OPEN: 'waitDrawerOpen', SHIFTS_UNCONFIRMED: 'waitUnconfirmed' } as const;

export default function TillsAndDays({ client, currency, base = '/api/tills-days', heading = true }:
  { client: Client; currency: string; base?: string; heading?: boolean }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [act, setAct] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [count, setCount] = useState('');
  const [silentOk, setSilentOk] = useState(false);
  const [forceOk, setForceOk] = useState(false);
  const [abandonOk, setAbandonOk] = useState(false);
  const [askForce, setAskForce] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const t$ = useWords(DAILY_TILLS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const sync = useTillSync();
  const waitingLine = (p: Waiting): string => {
    if (p.cloud_closed) return t$(p.delivered_at ? 'cloudClosedCollected' : 'cloudClosed', { date: p.business_date });
    if (p.waiting) {
      const k = p.code ? WAIT_CODE[p.code as keyof typeof WAIT_CODE] : undefined;
      return t$('closeWaiting', { date: p.business_date, why: k ? t$(k) : (p.error ?? t$('waitCannot')) });
    }
    return t$(p.delivered_at ? 'closeQueuedCollected' : 'closeQueued', { date: p.business_date, ago: sync.ago(p.created_at) });
  };

  const load = useCallback(async () => {
    try { setOv(await client.get<Overview>(`${base}/overview`)); setError(''); }
    catch (e: any) { setError(e?.message ?? t$('couldNotLoad')); }
  }, [client, base, t$]);
  useEffect(() => {
    void load();
    const t = setInterval(whenVisible(() => { void load(); }), 20_000);   // the till answering shows within a beat (A591: not while hidden)
    return () => clearInterval(t);
  }, [load]);

  const open = (a: Action) => {
    setAct(a); setReason(''); setCount(''); setSilentOk(false); setForceOk(false); setAbandonOk(false); setMsg('');
    setAskForce(a.kind === 'close_day' && a.till.open_drawers.length > 0);
  };

  const submit = async () => {
    if (!act) return;
    if (!reason.trim()) { setMsg(t$('sayWhy')); return; }
    const silent = act.till.silent && act.kind !== 'cancel' && act.kind !== 'abandon';
    if (silent && !silentOk) { setMsg(t$('tickSilent')); return; }
    const typed = count.trim();
    const amount = typed === '' ? null : Number(typed);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) { setMsg(t$('countRange')); return; }
    if (act.kind === 'drawer' && act.counted && amount === null) { setMsg(t$('enterCash')); return; }
    setBusy(true); setMsg('');
    try {
      if (act.kind === 'close_day') {
        await client.post(`${base}/close-day`, { device_id: act.till.device_id, business_date: act.date, counted_cash: amount, reason: reason.trim(),
          silent_ok: silentOk, force_drawers: forceOk });
        setDone(t$('doneDay', { pos: act.till.label, date: act.date }));
      } else if (act.kind === 'drawer') {
        await client.post(`${base}/close-drawer`, { shift_id: act.drawer.id, counted_cash: act.counted ? amount : null, reason: reason.trim(), silent_ok: silentOk });
        setDone(t$(act.counted ? 'doneDrawerCount' : 'doneDrawerForce', { name: act.drawer.cashier_name, pos: act.till.label }));
      } else if (act.kind === 'cancel') {
        const r = await client.post<{ delivered?: boolean }>(`${base}/instructions/${act.waiting.id}/cancel`, { reason: reason.trim() });
        setDone(t$(r?.delivered ? 'doneWithdrawnLate' : 'doneWithdrawn'));
      } else {
        if (!abandonOk) { setMsg(t$('tickAbandon')); setBusy(false); return; }
        await client.post(`${base}/abandon`, { device_id: act.till.device_id, business_date: act.date, reason: reason.trim(), confirm: true });
        setDone(t$('doneAbandon', { pos: act.till.label, date: act.date }));
      }
      setAct(null);
      await load();
    } catch (e: any) {
      if (e?.code === 'DRAWER_OPEN') { setAskForce(true); setMsg(e?.message ?? t$('drawerStillOpen')); }
      else setMsg(e?.message ?? t$('didNotGo'));
    } finally { setBusy(false); }
  };

  const tills = ov?.tills ?? [];
  const byBranch = new Map<string, Till[]>();
  for (const t of tills) {
    const k = t.branch_name ?? t$('noBranch');
    byBranch.set(k, [...(byBranch.get(k) ?? []), t]);
  }
  const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold border disabled:opacity-40';

  return (
    <div className="space-y-4" data-testid="tills-and-days">
      {heading && (
        <div>
          <h3 className="text-sm font-semibold text-gray-200">{t$('heading')}</h3>
          <p className="text-xs text-gray-500">{t$('headingSub')}</p>
        </div>
      )}
      {/* A545: credit sales still waiting for a manager — said, never a block on closing (the owner: no deadlocks). */}
      <CreditAwaitingNotice client={client} />
      {error && <p className="text-xs text-red-400">{error}</p>}
      {done && <p className="text-xs text-action-400" data-testid="td-done">{done}</p>}
      {!ov && !error && <p className="text-xs text-gray-500">{t$('loadingTills')}</p>}
      {ov && tills.length === 0 && <p className="text-xs text-gray-500">{t$('noTills')}</p>}

      {[...byBranch.entries()].map(([branch, list]) => (
        <div key={branch} className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{branch}</p>
          {list.map((t) => (
            <div key={t.device_id} className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-2" data-testid={`till-${t.device_id}`}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-sm font-semibold text-gray-100">{t.label}</span>
                <span className="text-xs text-gray-500">{t.app_version ? <span dir="ltr">v{t.app_version}</span> : t$('versionUnknown')}</span>
                <span className={`text-xs ${syncRecent(t.last_sync_at) ? 'text-gray-500' : 'text-amber-400'}`}>{t$('lastSynced', { ago: sync.ago(t.last_sync_at) })}</span>
                {t.retired && <span className="text-xs text-red-400">{t$('retired')}</span>}
                {!t.retired && t.long_silent && <span className="text-xs text-red-400">{t$('silentOver', { hours: ov?.abandon_after_hours ?? 24 })}</span>}
                {!t.on_fleet && <span className="text-xs text-amber-400">{t$('notOnFleet')}</span>}
              </div>

              {t.open_days.length === 0 && t.open_drawers.length === 0 && <p className="text-xs text-gray-500">{t$('noOpenDay')}</p>}
              {t.open_days.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center gap-2 justify-between">
                  <p className="text-xs text-gray-300">{d.opened_at ? t$('dayOpenSince', { date: d.business_date, when: dateTime(d.opened_at) }) : t$('dayOpen', { date: d.business_date })}</p>
                  <div className="flex flex-wrap gap-2">
                    {ov?.may.close_day && !t.retired && !t.pending.some((w) => w.cloud_closed && w.business_date === d.business_date) && (
                      <button className={`${btn} border-amber-500/50 text-amber-300`} data-testid={`td-close-day-${t.device_id}`} onClick={() => open({ kind: 'close_day', till: t, date: d.business_date })}>{t$('closeDay')}</button>
                    )}
                    {ov?.may.close_day && t.may_abandon && (
                      <button className={`${btn} border-red-500/50 text-red-400`} data-testid={`td-abandon-${t.device_id}`} onClick={() => open({ kind: 'abandon', till: t, date: d.business_date })}>{t$('closeAbandoned')}</button>
                    )}
                  </div>
                </div>
              ))}

              {t.open_drawers.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-2 justify-between border-t border-gray-800 pt-2">
                  <p className="text-xs text-gray-300">
                    {t$('drawerOpen', { name: s.cashier_name, when: dateTime(s.opened_at), float: money(s.opening_float, currency) })}
                    {ov?.sees_figures && s.expected_cash !== null ? t$('expectedSoFar', { amount: money(s.expected_cash, currency) }) : null}
                  </p>
                  {ov?.may.force_close && (
                    <div className="flex flex-wrap gap-2">
                      <button className={`${btn} border-gray-600 text-gray-200`} data-testid={`td-count-${s.id}`} onClick={() => open({ kind: 'drawer', till: t, drawer: s, counted: true })}>{t$('closeWithCount')}</button>
                      <button className={`${btn} border-red-500/50 text-red-400`} data-testid={`td-force-${s.id}`} onClick={() => open({ kind: 'drawer', till: t, drawer: s, counted: false })}>{t$('forceClose')}</button>
                    </div>
                  )}
                </div>
              ))}

              {t.awaiting.length > 0 && (
                <p className="text-xs text-amber-300 border-t border-gray-800 pt-2">
                  {t$('awaitingConfirm', { list: t.awaiting.map((a) => (a.closed_at ? t$('closedWhen', { name: a.cashier_name, when: dateTime(a.closed_at) }) : a.cashier_name)).join(', ') })}
                </p>
              )}

              {t.pending.map((w) => (
                <div key={w.id} className="flex flex-wrap items-center gap-2 justify-between border-t border-gray-800 pt-2">
                  <p className={`text-xs ${w.waiting ? 'text-amber-300' : 'text-gray-400'}`}>{waitingLine(w)}{w.reason ? t$('reasonLine', { reason: w.reason }) : ''}</p>
                  {ov?.may.close_day && !w.cloud_closed && (
                    <button className={`${btn} border-gray-600 text-gray-300`} data-testid={`td-cancel-${w.id}`} onClick={() => open({ kind: 'cancel', till: t, waiting: w })}>{t$('withdraw')}</button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}

      {act && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto space-y-3" data-testid="td-dialog">
            <h4 className="text-base font-semibold text-gray-100">
              {act.kind === 'close_day' && t$('titleCloseDay', { pos: act.till.label, date: act.date })}
              {act.kind === 'drawer' && t$(act.counted ? 'titleCount' : 'titleForce', { name: act.drawer.cashier_name, pos: act.till.label })}
              {act.kind === 'cancel' && t$('titleCancel', { date: act.waiting.business_date, pos: act.till.label })}
              {act.kind === 'abandon' && t$('titleAbandon', { pos: act.till.label, date: act.date })}
            </h4>
            <p className="text-xs text-gray-400">
              {act.kind === 'close_day' && t$('helpCloseDay')}
              {act.kind === 'drawer' && t$(act.counted ? 'helpCount' : 'helpForce')}
              {act.kind === 'cancel' && t$('helpCancel')}
              {act.kind === 'abandon' && t$('helpAbandon', { hours: ov?.abandon_after_hours ?? 24 })}
            </p>
            {act.kind === 'drawer' && ov?.sees_figures && act.drawer.expected_cash !== null && (
              <p className="text-xs text-gray-300">{(() => { const [a, b] = t$('expectedInDrawer', { amount: '\u0000' }).split('\u0000'); return <>{a}<b dir="ltr">{money(act.drawer.expected_cash, currency)}</b>{b}</>; })()}</p>
            )}
            {(act.kind === 'close_day' || (act.kind === 'drawer' && act.counted)) && (
              <>
                <label className="block text-xs text-gray-400">{t$(act.kind === 'close_day' ? 'cashCountedOptional' : 'cashCounted', { currency })}</label>
                <input className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100" type="number" min="0" step="any" inputMode="decimal"
                  placeholder={act.kind === 'close_day' ? t$('countPh') : ''} value={count} onChange={(e) => setCount(e.target.value)} data-testid="td-count" />
              </>
            )}
            <label className="block text-xs text-gray-400">{t$('reasonRequired')}</label>
            <textarea className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100" rows={2} maxLength={300}
              value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t$('reasonPh')} data-testid="td-reason" />
            {act.till.silent && act.kind !== 'cancel' && act.kind !== 'abandon' && (
              <label className="flex gap-2 items-start text-xs text-amber-300" data-testid="td-silent">
                <input type="checkbox" checked={silentOk} onChange={(e) => setSilentOk(e.target.checked)} className="mt-0.5" />
                <span>{t$('silentTick', { pos: act.till.label, ago: sync.ago(act.till.last_sync_at) })}</span>
              </label>
            )}
            {act.kind === 'close_day' && askForce && (
              <label className="flex gap-2 items-start text-xs text-red-300" data-testid="td-force-drawers">
                <input type="checkbox" checked={forceOk} onChange={(e) => setForceOk(e.target.checked)} className="mt-0.5" />
                <span>{t$(act.till.open_drawers.length === 1 ? 'forceDrawerOne' : 'forceDrawersMany', { names: act.till.open_drawers.map((d) => d.cashier_name).join(', ') || t$('onThePos') })}</span>
              </label>
            )}
            {act.kind === 'abandon' && (
              <label className="flex gap-2 items-start text-xs text-amber-300">
                <input type="checkbox" checked={abandonOk} onChange={(e) => setAbandonOk(e.target.checked)} className="mt-0.5" />
                <span>{t$('abandonTick')}</span>
              </label>
            )}
            {msg && <p className="text-xs text-red-400">{msg}</p>}
            <div className="flex gap-3">
              <button className="flex-1 px-3 py-2 rounded-lg text-sm bg-gray-800 text-gray-300" onClick={() => setAct(null)} disabled={busy}>{c('cancel')}</button>
              <button className="flex-1 px-3 py-2 rounded-lg text-sm font-semibold bg-amber-500 text-black disabled:opacity-40" data-testid="td-submit"
                onClick={() => void submit()} disabled={busy || !reason.trim()}>
                {busy ? t$('working') : act.kind === 'close_day' ? t$('closeTheDay') : act.kind === 'drawer' ? t$(act.counted ? 'closeWithThisCount' : 'forceUncounted') : act.kind === 'cancel' ? t$('withdraw') : t$('closeAbandoned')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
