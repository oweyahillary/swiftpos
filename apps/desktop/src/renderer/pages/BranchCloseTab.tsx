/**
 * BranchCloseTab — close the branch from the branch server (Phase 4; A452 rebuilt it around the shifts).
 *
 * Owner, 2026-10-12: "I thought it would show running shifts per till like the shift report, and when a cashier closes a
 * shift the manager gets a confirm shift just like on the till; the manager can click on a till and get its sales; when
 * all shifts are closed and confirmed they get a Close branch; when a branch is closed all tills reset to a new day and
 * the server time is the final time." And: "while confirming a shift let the manager see what the system holds … so he
 * can get the variance before confirming."
 *
 * WHAT THE MANAGER SEES
 *   One card per till, with its shifts of the day as that till reports them (every 15 s — its own books, never the
 *   server's replicated copies): who, when, sales and orders; open a shift for its sales by method and what the till
 *   expects. A closed shift waiting for a manager is confirmed here: what the system expects beside each count, the
 *   variance as it is typed. The till records the confirmation itself (an instruction it collects within ~15 s).
 *   Close branch is offered once every till has reported, no drawer is open and nothing waits for a manager — each
 *   till then closes its day with its confirmed counts (no second count), a till still on yesterday's day included.
 *
 * IT NEVER PRETENDS. A till not heard from, on an older version, refusing, or still answering is shown as such.
 *
 * A465 (owner, 2026-10-13): every drawer open at the branch is listed with Cash in / out and Expense — a manager here
 * records money on ANY running shift. The till that holds the drawer records it on its own books (~15 s); until then it
 * shows as waiting for the till (and can be withdrawn), then recorded, or refused with the till's reason.
 */

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { posApi, type BranchPeerShift, type ShiftMoneyView } from '../lib/posApi';
import { methodLabel } from '@zaptill/core/paymentCatalogue';   // A465
import { DRAWER_COUNT_CODE } from '@zaptill/core/posFeatures';   // A594 (its texts: the shift words, as the shift panel says them)
import { SHIFT_WORDS } from '@zaptill/core/words/shift';
import { methodName, cashLines, type MethodOption } from '@zaptill/core/shiftConfirm';
import MethodDot from '@zaptill/ui/MethodDot';
import { CreditAwaitingNotice } from '../components/CreditSalesTab';   // A545
import ShiftPanel from './ShiftPanel';   // A520: the server's own drawer closes here, with the shift close everyone knows
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { useServerSay, sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: main's lines and refusals, said
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_BRANCH_CLOSE_WORDS } from '@zaptill/core/words/office/daily/branchClose';
import { DAILY_SHIFTS_WORDS } from '@zaptill/core/words/office/daily/shifts';

interface Props { currency: string; businessName?: string }

type Overview = Extract<Awaited<ReturnType<typeof posApi.branchClose.overview>>, { tills: any }>;
type TillView = Overview['tills'][number];

const STALE_MS = 120_000;
/** The cash lines' words, by core/shiftConfirm cashLines key (an unknown key keeps its own label). */
const CASH_WORD = { float: 'cash_float', sold: 'cash_sold', float_sold: 'cash_float_sold', other: 'cash_other', expected: 'cash_expected', cashier: 'cash_cashier' } as const;

type LabelTill = { is_self: boolean; device_id: string; state?: { terminal?: { code?: string | null; name?: string | null } } | null };

export default function BranchCloseTab({ currency, businessName }: Props) {
  usePageLanguage();
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const w = useWords(DAILY_SHIFTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const say = useServerSay();
  // A465: a POS that reports its name / code is named by it; an older one keeps "Terminal xxxxxxxx" (the same names as
  // main/branchClose.ts tillLabel, which writes the blockers in English — A520).
  const tillLabel = (t: LabelTill) => {
    if (t.is_self) return b('thisTerminal');
    const n = t.state?.terminal?.name?.trim(); const code = t.state?.terminal?.code?.trim();
    return n && code ? `${n} (${code})` : n || (code ? b('posCode', { code }) : b('terminalId', { id: t.device_id.slice(0, 8) }));
  };
  const varianceText = (v: number) => (Math.abs(v) < 0.005 ? w('balanced') : w(v > 0 ? 'overBy' : 'shortBy', { amount: money(Math.abs(v)) }));
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [options, setOptions] = useState<MethodOption[]>([]);
  const [open, setOpen] = useState<string | null>(null);          // the shift whose details are shown
  const [confirming, setConfirming] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeMsg, setCloseMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showTills, setShowTills] = useState(false);   // A458: the per-till detail, on request
  const [totalsOk, setTotalsOk] = useState(false);     // A458: the manager ticked the day's totals
  const [moneyFor, setMoneyFor] = useState<{ t: TillView; s: BranchPeerShift; mode: 'float' | 'expense' } | null>(null);   // A465
  const [moneyMsg, setMoneyMsg] = useState('');   // A465
  const [ownShift, setOwnShift] = useState(false);   // A520: this terminal's own shift, closed here first
  const [withoutOk, setWithoutOk] = useState<Set<string>>(new Set());   // A521: tills with money the manager closes without
  const alive = useRef(true);

  const load = useCallback(async () => {
    const r = await posApi.branchClose.overview().catch(() => ({ error: b('couldNotRead') }));
    if (!alive.current) return;
    if ('error' in r) { setErr(sayText(r.error)); return; }
    setErr('');
    setOv(r);
  }, [b]);

  useEffect(() => {
    alive.current = true;
    posApi.config.get().then(c => { if (alive.current) setRole(c?.device_role ?? 'till'); }).catch(() => setRole('till'));
    posApi.pos.paymentMethods().then(o => { if (alive.current) setOptions(o); }).catch(() => {});
    void load();
    // 5 s while this screen is open: the tills report every 15 s, and the manager is standing here watching.
    const t = setInterval(() => { void load(); }, 5_000);
    return () => { alive.current = false; clearInterval(t); };
  }, [load]);

  const money = (v: number) => `${currency} ${Number(v || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : '');
  const ageOf = (iso: string | null): { label: string; stale: boolean } => {
    if (!iso) return { label: b('ageNever'), stale: true };
    const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 45) return { label: b('ageSec', { n: s }), stale: false };
    if (s < 3600) return { label: b('ageMin', { n: Math.floor(s / 60) }), stale: s * 1000 > STALE_MS };
    return { label: b('ageHour', { n: Math.floor(s / 3600) }), stale: true };
  };

  if (role !== null && role !== 'node' && role !== 'office') {
    return (
      <div className="p-6 text-sm text-gray-400">
        <p className="text-gray-300 font-medium">{b('notServerTitle')}</p>
        <p className="mt-1">{b('notServerBody')}</p>
      </div>
    );
  }
  if (err) return <div className="p-6 text-sm text-red-300">{err}</div>;
  if (!ov) return <div className="p-6 text-sm text-gray-400">{c('loading')}</div>;

  // What stands between the branch and its close. A520: computed by the branch server itself (branchClose.ts
  // assessBranchClose), the very rule Close branch applies, so the screen and the button never disagree. A till not
  // heard from holds the close only when its last report shows a drawer open or a shift to confirm; otherwise it is
  // "not connected" and its day closes when it next connects.
  const allBlockers: string[] = ov.close?.blockers ?? [];
  const held = ov.close?.held ?? [];
  const heldIds = new Set(held.map(h => h.device_id));
  const selfDrawer = ov.close?.self_drawer ?? null;
  // A521 (#1): another till's money no longer stops the whole branch — the manager ticks its warning and closes without
  // it (the server applies the same rule: unresolvedBlockers). This terminal's own lines can never be ticked.
  const without = ov.close?.without ?? [];
  const ticked = without.filter(w => withoutOk.has(w.device_id));
  const tickedLines = new Set(ticked.flatMap(w => w.lines));
  const blockers = allBlockers.filter(b => !tickedLines.has(b));
  // main writes each line in English and, beside it, the same line as a phrase (main/branchClose.ts out.say)
  const line = (s: string) => say(s, ov.close?.say?.[s]);
  // A close left for a till that is off waits for it (no 24-h expiry) — it never holds tonight's close either.
  // A521: nor one left for a till the branch closed without (its money waits there): pending, wait_for_till.
  const waitsForTill = (t: TillView) => t.instruction?.status === 'pending' && t.instruction.payload?.wait_for_till === true
    && (ageOf(t.last_seen).stale || t.instruction.ack?.wait === true);
  // Days still to close: a till that is off and already holds a close waiting for it is not one of them.
  const dayOpen = ov.tills.filter(t => t.state?.day_open && !waitsForTill(t));
  const closedTills = ov.tills.filter(t => !t.state?.day_open || (t.instruction?.status === 'acked' && t.instruction.ack?.ok));
  // A521 (#2): shown, never a reason to hold the button — a till that answers late is asked again by the next close.
  const waitingClose = ov.tills.filter(t => t.instruction?.status === 'pending' && !waitsForTill(t));
  const waitingConnect = ov.tills.filter(t => waitsForTill(t) && !heldIds.has(t.device_id));
  const refusedClose = ov.tills.filter(t => t.instruction?.status === 'failed');
  const allShifts = ov.tills.flatMap(t => t.state?.shifts ?? []);
  const branchSales = allShifts.reduce((a, s) => a + s.sales, 0);
  const branchOrders = allShifts.reduce((a, s) => a + s.orders, 0);

  const closeBranch = async () => {
    setClosing(true); setCloseMsg(null);
    try {
      const r = await posApi.branchClose.closeBranch(undefined, totalsOk, ticked.map(w => w.device_id));   // A458, A521
      if (!r.ok) setCloseMsg({ ok: false, text: r.blockers?.length
        ? say(String(r.error), { k: 'server.screen.desktop.cannotCloseYet',
            v: { blockers: r.blockers.map(line).join(say('; ', { k: 'server.screen.desktop.blockerSep' })) } })
        : r.error ? sayText(r.error, r.code)
        : (r.results ?? []).filter(x => !x.ok).map(x => `${x.device_id.slice(0, 8)}: ${sayText(x.error)}`).join('; ') || b('couldNotClose') });
      else {
        const later = (r.results ?? []).filter(x => x.held && !x.without).length;   // A520
        const wo = (r.results ?? []).filter(x => x.without).length;                  // A521
        const live = (r.results ?? []).some(x => x.sent && !x.held);
        setCloseMsg({ ok: true, text: [live ? b('closingLive') : b('branchClosed'),
          later ? b('laterN', { count: later }) : '',
          wo ? b(wo === 1 ? 'withoutOne' : 'withoutMany', { names: ticked.map(x => x.label).join(', ') }) : ''].filter(Boolean).join(' ') });
        setWithoutOk(new Set());
      }
      await load();
    } finally { setClosing(false); }
  };

  // A465: every drawer open at the branch — a manager here records cash in / out or an expense on it (server only).
  const isServer = role === 'node' || role === 'office';
  const openDrawers = ov.tills.flatMap(t => (t.state?.shifts ?? []).filter(s => s.state === 'open').map(s => ({ t, s })));
  // A521 (#3): two ways off this list. "Hide from Close Branch" — a till only off for a while: it keeps its key and comes
  // back the moment it reports. "Revoke this till" (F4's "Forget") — a till gone for good: its key goes, and it is
  // refused until it joins this server again (Find my server on the till, allowed here).
  const hide = async (t: TillView) => {
    const r = await posApi.branchClose.hideTill(t.device_id).catch(() => ({ ok: false, error: b('couldNotHide') }));
    setCloseMsg(r.ok ? { ok: true, text: b('hidden', { name: tillLabel(t) }) } : { ok: false, text: sayText(r.error) || b('couldNotHide') });
    await load();
  };
  const revoke = async (t: TillView) => {
    if (!window.confirm(b('revokeConfirm', { name: tillLabel(t) }))) return;
    const r = await posApi.branchClose.forgetTill(t.device_id).catch(() => ({ ok: false, error: b('couldNotRevoke') }));
    setCloseMsg(r.ok ? { ok: true, text: b('revoked', { name: tillLabel(t) }) } : { ok: false, text: sayText(r.error) || b('couldNotRevoke') });
    await load();
  };
  const cancelMoney = async (id: number) => {
    const r = await posApi.branchClose.cancelShiftMoney(id).catch(() => ({ ok: false, error: b('couldNotWithdraw') }));
    setMoneyMsg(r.ok ? b('withdrawn') : (sayText(r.error) || b('couldNotWithdraw')));
    await load();
  };

  // A458: every shift waiting for a manager, across the tills — confirmed here one by one (the till records it).
  const toConfirm = ov.tills.flatMap(t => (t.state?.shifts ?? []).filter(s => s.state === 'awaiting').map(s => ({ t, s })));
  // A520: confirmed shifts opened at a float of 0 whose cash counted over — the likeliest reason for an "over" equal to a float.
  const floatOver = ov.tills.flatMap(t => (t.state?.shifts ?? [])
    .filter(s => s.state === 'confirmed' && Number(s.cash?.opening_float ?? 0) === 0 && !!s.confirmed?.counted)
    .map(s => ({ t, s, over: Math.round((Number(s.confirmed?.counted?.cash ?? 0) - Number(s.expected.cash ?? 0)) * 100) / 100 }))
    .filter(x => x.over > 0));
  const T = ov.totals;

  return (
    <div className="p-6 space-y-4 max-w-4xl" data-testid="branch-close">
      <div>
        <h2 className="text-lg font-semibold text-gray-100">{b('title')}</h2>
        <p className="text-sm text-gray-400">
          {(() => { const [x, y] = b('intro', { date: '\u0000' }).split('\u0000'); return <>{x}<span className="text-gray-200 font-medium">{ov.business_date}</span>{y}</>; })()}
        </p>
      </div>
      {/* A545: credit sales still waiting for a manager — said, never a block on the close (the owner: no deadlocks). */}
      <CreditAwaitingNotice />

      {/* A458: the day's totals for the whole branch, by payment method */}
      <div className="bg-gray-800/60 border border-gray-700 rounded-lg p-4 space-y-2" data-testid="branch-totals">
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-gray-100 font-medium">{b('totalsHead')}</span>
          <span className="text-xs text-gray-400">{b('totalsCounts', { orders: b('ordersN', { count: T.orders }), shifts: b('shiftsN', { count: T.shifts.all }), confirmed: T.shifts.confirmed })}</span>
        </div>
        {T.methods.length === 0 ? (
          <p className="text-xs text-gray-400">{b('noSales')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-500 text-start">
                <th className="font-normal pb-1">{w('colMethod')}</th><th className="font-normal pb-1 text-end">{w('colSales')}</th>
                <th className="font-normal pb-1 text-end">{w('colExpected')}</th><th className="font-normal pb-1 text-end">{w('colConfirmed')}</th>
                <th className="font-normal pb-1 text-end">{w('colVariance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/60">
              {T.methods.map(l => (
                <tr key={l.method} data-testid={`total-${l.method}`}>
                  <td className="py-1.5 text-gray-100 whitespace-nowrap"><MethodDot method={l.method} />{methodName(l.method, options)}</td>
                  <td dir="ltr" className="py-1.5 text-end text-gray-300 tabular-nums">{money(l.sales)}</td>
                  <td dir="ltr" className="py-1.5 text-end text-gray-300 tabular-nums">{money(l.expected)}</td>
                  <td dir="ltr" className="py-1.5 text-end text-gray-100 font-medium tabular-nums">{money(l.confirmed)}</td>
                  <td className={`py-1.5 text-end tabular-nums ${Math.abs(l.variance) < 0.005 ? 'text-gray-300' : l.variance > 0 ? 'text-amber-300' : 'text-red-300'}`}>
                    {varianceText(l.variance)}
                  </td>
                </tr>
              ))}
              <tr className="font-semibold" data-testid="total-all">
                <td className="py-1.5 text-gray-100">{b('total')}</td>
                <td dir="ltr" className="py-1.5 text-end text-gray-100 tabular-nums">{money(T.total.sales)}</td>
                <td dir="ltr" className="py-1.5 text-end text-gray-100 tabular-nums">{money(T.total.expected)}</td>
                <td dir="ltr" className="py-1.5 text-end text-gray-100 tabular-nums">{money(T.total.confirmed)}</td>
                <td className={`py-1.5 text-end tabular-nums ${Math.abs(T.total.variance) < 0.005 ? 'text-gray-300' : T.total.variance > 0 ? 'text-amber-300' : 'text-red-300'}`}>
                  {varianceText(T.total.variance)}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="text-xs text-gray-500">{b('expectedNote')}</p>
        {(T.shifts.open > 0 || T.shifts.awaiting > 0) && (
          <p className="text-xs text-amber-300">{b('notFinal', { parts: [T.shifts.open ? b('stillOpenN', { count: T.shifts.open }) : '', T.shifts.awaiting ? b('toConfirmN', { count: T.shifts.awaiting }) : ''].filter(Boolean).join(', ') })}</p>
        )}
        {/* A520 (KRUNCH: cash "over" by exactly 3 x the 2,500 float): Expected adds each shift's OWN opening float, once;
            Confirmed is what was counted. A shift opened at a float of 0 while the last shift's float stayed in the drawer
            counts over by that float — named here so nobody hunts for a double count that is not there. */}
        {floatOver.length > 0 && (
          <p className="text-xs text-amber-300" data-testid="float-over">
            {b('floatOverAsk', { lines: floatOver.map(({ t, s, over }) => b('floatOverLine', { name: s.cashier_name, pos: tillLabel(t), amount: money(over) })).join('; ') })}
          </p>
        )}
        {T.shifts.uncounted > 0 && (
          <p className="text-xs text-gray-400">{b('uncountedN', { count: T.shifts.uncounted })}</p>
        )}
      </div>

      {/* A520: the branch server used as a till — its own drawer closes first (the shift close every cashier knows), then
          its shift is confirmed like any till's, and Close branch closes the server's day with the branch. */}
      {selfDrawer && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-lg p-4 space-y-2" data-testid="self-drawer">
          <p className="text-gray-100 font-medium">{b('selfFirst')}</p>
          <p className="text-xs text-gray-300">
            {selfDrawer.cashier_name ? b('selfDrawerName', { name: selfDrawer.cashier_name }) : b('selfDrawer')} {b('selfHow')}
          </p>
          <button data-testid="close-own-shift" onClick={() => setOwnShift(true)}
            className="px-3 py-1.5 rounded-md bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold">
            {b('closeOwnShift')}
          </button>
        </div>
      )}
      {ownShift && (
        <ShiftPanel business={{ name: businessName ?? '', currency }} onClose={() => { setOwnShift(false); void load(); }}
          onShiftChange={() => { void load(); }} />
      )}

      {/* A465: the drawers open now — cash in / out and expenses on any of them, recorded by the till that holds it */}
      {isServer && openDrawers.length > 0 && (
        <div className="bg-gray-800/60 border border-gray-700 rounded-lg p-4 space-y-2" data-testid="open-drawers">
          <p className="text-gray-100 font-medium">{b('drawersOpen', { count: openDrawers.length })}</p>
          <p className="text-xs text-gray-400">{b('drawersHelp')}</p>
          {moneyMsg && <p className="text-xs text-gray-300">{moneyMsg}</p>}
          {openDrawers.map(({ t, s }) => {
            const age = ageOf(t.is_self ? new Date().toISOString() : t.last_seen);
            const items = (t.money ?? []).filter(m => m.shift_id === s.id);
            return (
              <div key={s.id} className="border-t border-gray-700/60 pt-2 space-y-1" data-testid={`drawer-${s.id}`}>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-gray-100">{s.cashier_name}</span>
                  <span className="text-xs text-gray-400">{b('openedAt', { pos: tillLabel(t), time: time(s.opened_at) })}</span>
                  {!t.is_self && age.stale && <span className="text-xs text-amber-400">{b('lastSeen', { age: age.label })}</span>}
                  <span className="ms-auto text-xs text-gray-400">{(() => { const [x, y] = b('cashExpected', { amount: '\u0000' }).split('\u0000'); return <>{x}<span dir="ltr" className="text-gray-100 font-medium tabular-nums">{money(s.expected.cash ?? 0)}</span>{y}</>; })()}</span>
                </div>
                <div className="flex gap-2">
                  <button data-testid={`drawer-float-${s.id}`} onClick={() => { setMoneyMsg(''); setMoneyFor({ t, s, mode: 'float' }); }}
                    className="px-3 py-1.5 rounded-md border border-gray-600 text-gray-200 hover:bg-gray-700/40 text-sm">{b('cashInOut')}</button>
                  <button data-testid={`drawer-expense-${s.id}`} onClick={() => { setMoneyMsg(''); setMoneyFor({ t, s, mode: 'expense' }); }}
                    className="px-3 py-1.5 rounded-md border border-gray-600 text-gray-200 hover:bg-gray-700/40 text-sm">{w('expense')}</button>
                </div>
                {items.map(m => <MoneyLine key={m.id} m={m} money={money} onCancel={() => void cancelMoney(m.id)} />)}
              </div>
            );
          })}
        </div>
      )}
      {moneyFor && (
        <ShiftMoneyModal till={moneyFor.t} s={moneyFor.s} mode={moneyFor.mode} label={tillLabel(moneyFor.t)} money={money} currency={currency}
          options={options} time={time} onCancel={() => setMoneyFor(null)}
          onDone={(msg) => { setMoneyFor(null); setMoneyMsg(msg); void load(); }} />
      )}

      {/* A458: the shifts waiting for a manager — confirmed one by one, as before */}
      {toConfirm.length > 0 && (
        <div className="bg-gray-800/60 border border-amber-600/40 rounded-lg p-4 space-y-2" data-testid="to-confirm">
          <p className="text-gray-100 font-medium">{b('shiftsToConfirm', { count: toConfirm.length })}</p>
          {toConfirm.map(({ t, s }) => {
            const cf = t.confirms?.[s.id];
            return (
              <div key={s.id} className="border-t border-gray-700/60 pt-2">
                <div className="flex flex-wrap items-center gap-3 text-sm cursor-pointer" onClick={() => setOpen(open === s.id ? null : s.id)} data-testid={`shift-${s.id}`}>
                  <span className="text-gray-100">{s.cashier_name}</span>
                  <span className="text-xs text-gray-400">{tillLabel(t)} · {time(s.opened_at)} – {s.closed_at ? time(s.closed_at) : w('now')}</span>
                  <ShiftBadge s={s} pending={cf?.status === 'pending'} />
                  <span dir="ltr" className="ms-auto text-gray-100 font-medium tabular-nums">{money(s.sales)}</span>
                  <span className="text-xs text-gray-400">{open === s.id ? b('hide') : b('details')}</span>
                </div>
                {cf?.status === 'failed' && cf.error && <p className="text-xs text-red-300">{b('notTaken', { error: sayText(cf.error) })}</p>}
                {open === s.id && (
                  <div className="pt-2">
                    <ShiftDetails s={s} money={money} options={options} />
                    {cf?.status !== 'pending' && (
                      confirming === s.id
                        ? <ConfirmHere till={t} s={s} money={money} options={options} currency={currency}
                            onDone={(msg) => { setConfirming(null); if (msg) setCloseMsg({ ok: true, text: msg }); void load(); }} onCancel={() => setConfirming(null)} />
                        : <button data-testid={`confirm-${s.id}`} onClick={() => setConfirming(s.id)}
                            className="mt-2 px-3 py-1.5 rounded-md bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold">
                            {w('confirmThisShift')}
                          </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* A458: the per-till detail, hidden unless asked for */}
      <button data-testid="show-tills" onClick={() => setShowTills(!showTills)} className="text-sm text-action-300 hover:text-action-200">
        {showTills ? b('hidePos') : b('showPos', { count: ov.tills.length })}
      </button>
      {showTills && (<>
        {ov.tills.map(t => {
          const age = ageOf(t.is_self ? new Date().toISOString() : t.last_seen);
          const st = t.state;
          const ins = t.instruction;
          const closedNow = ins?.status === 'acked' && ins.ack?.ok;
          const behindDay = st?.day_open && st.business_date && st.business_date !== ov.business_date;
          const skewMin = st?.clock && t.last_seen ? Math.round((new Date(st.clock).getTime() - new Date(t.last_seen).getTime()) / 60_000) : 0;
          return (
            <div key={t.device_id} className="bg-gray-800/60 border border-gray-700 rounded-lg p-4 space-y-3" data-testid={`till-${t.device_id}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-gray-100 font-medium">{tillLabel(t)}</span>
                {!t.is_self && (
                  <span className={`text-xs ${age.stale ? 'text-amber-400' : 'text-gray-500'}`}>
                    {b('lastSeen', { age: age.label })}{age.stale ? b('figuresStale') : ''}
                  </span>
                )}
                {!t.is_self && age.stale && isServer && (<>
                  <button data-testid={`hide-${t.device_id}`} onClick={() => void hide(t)}
                    className="text-xs px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:bg-gray-700/40">{b('hideFromClose')}</button>
                  <button data-testid={`revoke-${t.device_id}`} onClick={() => void revoke(t)}
                    className="text-xs px-2 py-0.5 rounded border border-red-700/60 text-red-300 hover:bg-red-900/30">{b('revokePos')}</button>
                </>)}
                {st && !st.day_open && <span className="text-xs px-2 py-0.5 rounded bg-gray-600/30 text-gray-300 border border-gray-600/50">{b('dayClosedTag')}</span>}
                {closedNow && <span className="text-xs px-2 py-0.5 rounded bg-action-600/20 text-action-300 border border-action-600/40">{b('closedWithBranch')}</span>}
                {ins?.status === 'pending' && (ins.ack?.wait === true
                  ? <span className="text-xs px-2 py-0.5 rounded bg-gray-600/30 text-gray-200 border border-gray-500/50" data-testid="closes-after-money">{b('closesAfterMoney')}</span>
                  : waitsForTill(t)
                  ? <span className="text-xs px-2 py-0.5 rounded bg-gray-600/30 text-gray-200 border border-gray-500/50" data-testid="closes-on-connect">{b('closesOnConnect')}</span>
                  : <span className="text-xs px-2 py-0.5 rounded bg-amber-600/20 text-amber-300 border border-amber-600/40">{b('closingWaiting')}</span>)}
                {ins?.status === 'failed' && <span className="text-xs px-2 py-0.5 rounded bg-red-600/20 text-red-300 border border-red-600/40">{b('refused')}</span>}
              </div>

              {!st && <p className="text-xs text-amber-400/80">{b('neverReported')}</p>}
              {behindDay && (
                <p className="text-xs text-amber-300" data-testid="behind-day">
                  {b('behindDay', { old: st!.business_date ?? '', date: ov.business_date })}
                </p>
              )}
              {Math.abs(skewMin) >= 5 && (
                <p className="text-xs text-amber-300">{b(skewMin > 0 ? 'clockAhead' : 'clockBehind', { min: Math.abs(skewMin) })}</p>
              )}
              {st && !st.shifts && (
                <p className="text-xs text-amber-300">{b('olderVersion')}</p>
              )}
              {ins?.status === 'failed' && ins.ack?.error && <p className="text-xs text-red-300">{sayText(ins.ack.error)}</p>}

              {st?.shifts && st.shifts.length === 0 && st.day_open && <p className="text-xs text-gray-400">{b('noShiftsToday')}</p>}
              {st?.shifts && st.shifts.length > 0 && (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-gray-500 text-start">
                      <th className="font-normal pb-1">{w('colCashier')}</th><th className="font-normal pb-1">{w('colShift')}</th>
                      <th className="font-normal pb-1">{c('status')}</th><th className="font-normal pb-1 text-end">{c('orders')}</th>
                      <th className="font-normal pb-1 text-end">{w('colSales')}</th><th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-700/60">
                    {st.shifts.map(s => {
                      const cf = t.confirms?.[s.id];
                      return (
                        <Fragment key={s.id}>
                          <tr className="cursor-pointer hover:bg-gray-700/30" onClick={() => setOpen(open === s.id ? null : s.id)} data-testid={`shift-${s.id}`}>
                            <td className="py-2 text-gray-100">{s.cashier_name}</td>
                            <td className="py-2 text-gray-400 text-xs">{time(s.opened_at)} – {s.closed_at ? time(s.closed_at) : w('now')}</td>
                            <td className="py-2"><ShiftBadge s={s} pending={cf?.status === 'pending'} /></td>
                            <td className="py-2 text-end text-gray-300 tabular-nums">{s.orders}</td>
                            <td dir="ltr" className="py-2 text-end text-gray-100 font-medium tabular-nums">{money(s.sales)}</td>
                            <td className="py-2 text-end text-xs text-gray-400 ps-2">{open === s.id ? b('hide') : b('details')}</td>
                          </tr>
                          {cf?.status === 'failed' && cf.error && (
                            <tr><td colSpan={6} className="pb-2 text-xs text-red-300">{b('notTaken', { error: sayText(cf.error) })}</td></tr>
                          )}
                          {open === s.id && (
                            <tr><td colSpan={6} className="pb-3">
                              <ShiftDetails s={s} money={money} options={options} />
                              {s.state === 'awaiting' && cf?.status !== 'pending' && (
                                confirming === s.id
                                  ? <ConfirmHere till={t} s={s} money={money} options={options} currency={currency}
                                      onDone={(msg) => { setConfirming(null); if (msg) setCloseMsg({ ok: true, text: msg }); void load(); }} onCancel={() => setConfirming(null)} />
                                  : <button data-testid={`confirm-${s.id}`} onClick={() => setConfirming(s.id)}
                                      className="mt-2 px-3 py-1.5 rounded-md bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold">
                                      {w('confirmThisShift')}
                                    </button>
                              )}
                            </td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {closedNow && ins?.ack?.summary && (
                <p className="text-xs text-gray-400">
                  {b('dayClosedSummary', { date: ins.ack.summary.closedDate ?? '', counted: money(ins.ack.summary.countedCash ?? 0), expected: money(ins.ack.summary.expectedCash ?? 0) })}
                  <span className={Math.abs(ins.ack.summary.variance ?? 0) < 0.005 ? 'text-gray-200' : 'text-amber-300'}>{b('varianceIs', { amount: money(ins.ack.summary.variance ?? 0) })}</span>
                </p>
              )}
            </div>
          );
        })}

      </>)}

      <div className="bg-gray-800/60 border border-gray-700 rounded-lg p-4 space-y-2 text-sm" data-testid="close-branch">
        <div className="flex justify-between text-gray-300">
          <span>{b('posWithDayClosed')}</span>
          <span>{b('nOfM', { n: closedTills.length, m: ov.tills.length })}</span>
        </div>
        {blockers.length > 0 ? (
          <div className="text-xs text-amber-300 space-y-0.5" data-testid="close-blockers">
            <p className="text-gray-300">{b('beforeClose')}</p>
            {blockers.map(b => <p key={b}>· {line(b)}</p>)}
          </div>
        ) : dayOpen.length === 0 ? (
          <p className="text-xs text-gray-400">{b(ov.business_date === '' ? 'allClosedNext' : 'allClosedNextTrading')}</p>
        ) : (
          <p className="text-xs text-gray-300">{b('readyToClose')}</p>
        )}
        {/* A521 (#1): another till's money — the manager may close the branch without it, with the warning ticked */}
        {without.length > 0 && (
          <div className="text-xs space-y-1.5 pt-1" data-testid="close-without">
            <p className="text-gray-300">{b('orWithout')}</p>
            {without.map(x => (
              <label key={x.device_id} className="flex items-start gap-2 text-amber-200" data-testid={`without-${x.device_id}`}>
                <input type="checkbox" className="mt-0.5" checked={withoutOk.has(x.device_id)}
                  onChange={(e) => setWithoutOk(prev => { const n = new Set(prev); if (e.target.checked) n.add(x.device_id); else n.delete(x.device_id); return n; })} />
                <span>{line(x.warning)}.</span>
              </label>
            ))}
          </div>
        )}
        {/* A520: tills that are off and need nobody — they no longer hold the close */}
        {(held.length > 0 || waitingConnect.length > 0) && (
          <div className="text-xs text-gray-300 space-y-0.5" data-testid="held-tills">
            {held.map(h => <p key={h.device_id}>· {line(h.label)} — {h.note ? line(h.note) : (h.business_date ? b('heldNoteDate', { date: h.business_date }) : b('heldNote'))}</p>)}
            {waitingConnect.map(t => <p key={t.device_id}>· {tillLabel(t)} — {b(t.instruction?.ack?.wait ? 'waitNoteMoney' : 'heldNote')}</p>)}
          </div>
        )}
        {waitingClose.length > 0 && <p className="text-xs text-amber-300">{b('waitingOn', { count: waitingClose.length })}</p>}
        {refusedClose.length > 0 && <p className="text-xs text-red-300">{b('refusedN', { count: refusedClose.length })}</p>}
        {/* A458: the manager confirms the day's totals (the confirmed shifts added up, per payment method) */}
        {blockers.length === 0 && dayOpen.length > 0 && (
          <label className="flex items-start gap-2 text-sm text-gray-200 pt-1" data-testid="totals-confirm">
            <input type="checkbox" className="mt-0.5" checked={totalsOk} onChange={(e) => setTotalsOk(e.target.checked)} />
            <span>{b('totalsTick', { amount: money(ov.totals.total.confirmed) })}</span>
          </label>
        )}
        {closeMsg && <p className={`text-xs ${closeMsg.ok ? 'text-gray-200' : 'text-red-300'}`}>{closeMsg.text}</p>}
        <button data-testid="close-branch-btn" onClick={() => void closeBranch()}
          disabled={closing || !totalsOk || blockers.length > 0 || dayOpen.length === 0}
          className="w-full mt-1 px-4 py-2.5 rounded-lg bg-action-500 hover:bg-action-400 text-gray-950 font-bold disabled:opacity-40">
          {closing ? w('closing') : b('closeBranch')}
        </button>
      </div>
    </div>
  );
}

function ShiftBadge({ s, pending }: { s: BranchPeerShift; pending: boolean }) {
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const [cls, word] = pending ? ['bg-amber-600/20 text-amber-300 border-amber-600/40', 'badgeConfirming'] as const
    : s.state === 'open' ? ['bg-action-600/20 text-action-300 border-action-600/40', 'badgeOpen'] as const
    : s.state === 'awaiting' ? ['bg-amber-600/20 text-amber-300 border-amber-600/40', 'badgeToConfirm'] as const
    : s.state === 'confirmed' ? ['bg-gray-600/30 text-gray-200 border-gray-500/50', 'badgeConfirmed'] as const
    : ['bg-gray-600/30 text-gray-300 border-gray-600/50', 'badgeClosed'] as const;
  return <span className={`text-xs px-2 py-0.5 rounded border ${cls}`}>{b(word)}</span>;
}

/** A shift's sales by method and what its till expects — the shift report, compact. */
function ShiftDetails({ s, money, options }: { s: BranchPeerShift; money: (n: number) => string; options: MethodOption[] }) {
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const w = useWords(DAILY_SHIFTS_WORDS);
  const methods = [...new Set([...Object.keys(s.by_method), ...Object.keys(s.expected)])].sort((a, b) => (a === 'cash' ? -1 : b === 'cash' ? 1 : a.localeCompare(b)));
  return (
    <div className="bg-gray-900/60 border border-gray-700 rounded-md p-3 space-y-2" data-testid={`details-${s.id}`}>
      <table className="w-full text-xs">
        <thead><tr className="text-gray-500"><th className="text-start font-normal">{w('colMethod')}</th><th className="text-end font-normal">{w('colSales')}</th><th className="text-end font-normal">{w('colExpected')}</th>
          {s.confirmed?.counted && <th className="text-end font-normal">{w('colConfirmed')}</th>}</tr></thead>
        <tbody>
          {methods.map(m => (
            <tr key={m} className="text-gray-200">
              <td className="py-0.5"><MethodDot method={m} />{methodName(m, options)}</td>
              <td dir="ltr" className="py-0.5 text-end tabular-nums">{money(s.by_method[m] ?? 0)}</td>
              <td dir="ltr" className="py-0.5 text-end tabular-nums">{money(s.expected[m] ?? 0)}</td>
              {s.confirmed?.counted && <td dir="ltr" className="py-0.5 text-end tabular-nums">{money(s.confirmed.counted[m] ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-gray-400">
        {b('cashExpectedEq', { expected: money(s.expected.cash ?? 0), float: money(s.cash.opening_float), sales: money(s.cash.cash_sales) })}
        {s.cash.float_in ? b('floatIn', { amount: money(s.cash.float_in) }) : ''}{s.cash.float_out ? b('paidOut', { amount: money(s.cash.float_out) }) : ''}
        {s.cash.expenses ? b('expensesMinus', { amount: money(s.cash.expenses) }) : ''}
      </p>
      {s.confirmed && <p className="text-xs text-gray-300">{b('confirmedByAt', { name: s.confirmed.by_name ?? w('aManager'), time: new Date(s.confirmed.at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) })}</p>}
    </div>
  );
}

/** Confirm a closed shift from the server: the till's expected figure beside each count, the variance as typed. */
function ConfirmHere({ till, s, money, options, currency, onDone, onCancel }: {
  till: TillView; s: BranchPeerShift; money: (n: number) => string; options: MethodOption[]; currency: string;
  onDone: (msg?: string) => void; onCancel: () => void;   // A521: msg — "the till is not connected — this applies when it reconnects"
}) {
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const w = useWords(DAILY_SHIFTS_WORDS);
  const cm = useWords(OFFICE_COMMON_WORDS);
  const cashWord = (l: { key: string; label: string }) => { const k = CASH_WORD[l.key as keyof typeof CASH_WORD]; return k ? w(k) : l.label; };
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const codes = s.methods.length ? s.methods : ['cash'];
  const inputCls = 'w-full bg-gray-800 border border-gray-700 rounded-md px-2 py-1 text-white text-sm focus:outline-none focus:border-action-500';

  const submit = async () => {
    const counts: Record<string, number> = {};
    const missing: string[] = [];
    for (const c of codes) {
      const v = (inputs[c] ?? '').trim();
      if (v === '' || !Number.isFinite(Number(v)) || Number(v) < 0) missing.push(methodName(c, options)); else counts[c] = Number(v);
    }
    if (missing.length) { setError(w('enterWhatCounted', { list: missing.join(', ') })); return; }
    if (s.declared) {
      const need = codes.filter(c => Math.round((counts[c] - (s.declared?.[c] ?? 0)) * 100) !== 0 && !(reasons[c] ?? '').trim());
      if (need.length) { setError(w('giveReason', { list: need.map(c => methodName(c, options)).join(', ') })); return; }
    }
    setBusy(true); setError('');
    try {
      const clean = Object.fromEntries(Object.entries(reasons).filter(([, v]) => v.trim()));
      const r = await posApi.branchClose.confirmShift(till.device_id, s.id, counts, Object.keys(clean).length ? clean : undefined);
      if (!r.ok) { setError(sayText(r.error) || w('couldNotConfirm')); return; }
      onDone(r.queued_offline ? b('confirmationSaved', { message: r.message ?? '' }).trim() : undefined);
    } finally { setBusy(false); }
  };

  return (
    <div className="mt-2 bg-gray-900/80 border border-action-600/40 rounded-md p-3 space-y-2" data-testid={`confirm-form-${s.id}`}>
      <p className="text-xs text-gray-300">{b('confirmHelp')}</p>
      {error && <p className="text-xs text-red-300">{error}</p>}
      {/* A527 (owner, 2026-10-17): the cash in four lines — the float, cash sold, the two together and what the cashier
          keyed in. A till before 1.0.19 does not send the cashier's figure (nor the declaration, unless the owner shows
          it): that line is left out rather than read as "not keyed in". */}
      {(() => {
        const keyed = s.cash.cashier !== undefined ? s.cash.cashier : s.declared ? (s.declared.cash ?? null) : undefined;
        const other = Math.round((s.cash.float_in - s.cash.float_out - s.cash.expenses) * 100) / 100;
        const fl = s.cash.opening_float, sold = s.cash.cash_sales;
        const lines = cashLines({ opening_float: fl, cash_sales: sold, float_plus_sales: Math.round((fl + sold) * 100) / 100, other,
          expected: Number(s.expected.cash ?? 0), cashier: keyed ?? null }).filter((l) => l.key !== 'cashier' || keyed !== undefined);
        return (
          <div className="bg-gray-800/60 rounded-md px-3 py-2 text-sm" data-testid={`confirm-cash-${s.id}`}>
            {lines.map((l) => (
              <div key={l.key} data-testid={`confirm-cash-${l.key}`}
                className={`flex justify-between gap-3 py-0.5 ${l.key === 'cashier' ? 'border-t border-gray-700 mt-1 pt-1.5' : ''}`}>
                <span className={l.strong ? 'text-white font-medium' : 'text-gray-300'}>{cashWord(l)}</span>
                <span dir="ltr" className={`tabular-nums ${l.strong ? 'text-white font-semibold' : 'text-gray-100'}`}>{l.amount == null ? w('notKeyedIn') : money(l.amount)}</span>
              </div>
            ))}
          </div>
        );
      })()}
      <table className="w-full text-sm">
        <thead><tr className="text-xs text-gray-500 text-start">
          <th className="font-normal">{w('colMethod')}</th><th className="font-normal text-end pe-2">{w('colExpected')}</th>
          {s.declared && <th className="font-normal text-end pe-2">{w('colCashier')}</th>}
          <th className="font-normal">{w('colCountedCur', { currency })}</th><th className="font-normal text-end">{w('colVariance')}</th>
        </tr></thead>
        <tbody>
          {codes.map(c => {
            const exp = Number(s.expected[c] ?? 0);
            const typed = inputs[c] ?? '';
            const v = typed.trim() !== '' && Number.isFinite(Number(typed)) ? Math.round((Number(typed) - exp) * 100) / 100 : null;
            const differsFromCashier = !!s.declared && typed.trim() !== '' && Math.round((Number(typed) - (s.declared[c] ?? 0)) * 100) !== 0;
            return (
              <Fragment key={c}>
                <tr>
                  <td className="py-1 text-gray-200 whitespace-nowrap"><MethodDot method={c} />{methodName(c, options)}</td>
                  <td dir="ltr" className="py-1 pe-2 text-end text-gray-200 tabular-nums" data-testid={`expected-${c}`}>{money(exp)}</td>
                  {s.declared && <td dir="ltr" className="py-1 pe-2 text-end text-gray-300 tabular-nums">{money(s.declared[c] ?? 0)}</td>}
                  <td className="py-1 w-36"><input type="number" inputMode="decimal" value={typed} placeholder="0.00" className={inputCls}
                    data-testid={`count-${c}`} onWheel={(e) => (e.target as HTMLInputElement).blur()} onChange={(e) => setInputs({ ...inputs, [c]: e.target.value })} /></td>
                  <td data-testid={`variance-${c}`} className={`py-1 ps-2 text-end tabular-nums whitespace-nowrap ${v === null ? 'text-gray-500' : v === 0 ? 'text-gray-300' : v > 0 ? 'text-amber-300' : 'text-red-300'}`}>
                    {v === null ? '—' : v === 0 ? w('balanced') : w(v > 0 ? 'overBy' : 'shortBy', { amount: money(Math.abs(v)) })}
                  </td>
                </tr>
                {(differsFromCashier || (v !== null && v !== 0)) && (
                  <tr><td colSpan={s.declared ? 5 : 4} className="pb-1">
                    <input type="text" maxLength={200} value={reasons[c] ?? ''} placeholder={b(differsFromCashier ? 'reasonDiffers' : 'noteOnDiff')}
                      className={inputCls + ' border-amber-500/50'} onChange={(e) => setReasons({ ...reasons, [c]: e.target.value })} />
                  </td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <div className="flex gap-2">
        <button onClick={() => void submit()} disabled={busy} data-testid={`confirm-send-${s.id}`}
          className="px-3 py-1.5 rounded-md bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold disabled:opacity-40">
          {busy ? w('confirming') : w('confirmShift')}
        </button>
        <button onClick={onCancel} className="px-3 py-1.5 rounded-md border border-gray-600 text-gray-200 text-sm">{cm('cancel')}</button>
      </div>
    </div>
  );
}

/** A465: one cash in / out or expense sent to a till — waiting, recorded, or refused with the till's reason. */
function MoneyLine({ m, money, onCancel }: { m: ShiftMoneyView; money: (n: number) => string; onCancel: () => void }) {
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const cm = useWords(OFFICE_COMMON_WORDS);
  const what = b(m.kind === 'expense' ? 'k_expense' : m.kind === 'float_in' ? 'k_float_in' : 'k_float_out');
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid={`money-${m.id}`}>
      <span className="text-gray-200 tabular-nums">{money(m.amount)} {what}{m.note ? ` — ${m.note}` : ''}</span>
      {m.status === 'pending' && <>
        <span className="text-amber-300">{m.delivered_at ? b('posHasIt') : b('waitingForPos')}</span>
        {!m.delivered_at && <button onClick={onCancel} className="text-gray-400 hover:text-gray-200 underline">{cm('cancel')}</button>}
      </>}
      {m.status === 'acked' && <span className="text-gray-400">{b('recorded')}</span>}
      {m.status === 'failed' && <span className="text-red-300">{b('refusedWhy', { error: m.error ? sayText(m.error) : b('noReason') })}</span>}
    </div>
  );
}

/** A465: cash in / out or an expense on one open drawer — the till that holds it records it. */
function ShiftMoneyModal({ till, s, mode, label, money, currency, options, time, onCancel, onDone }: {
  till: TillView; s: BranchPeerShift; mode: 'float' | 'expense'; label: string; money: (n: number) => string; currency: string;
  options: MethodOption[]; time: (iso: string | null) => string; onCancel: () => void; onDone: (msg: string) => void;
}) {
  const b = useWords(DAILY_BRANCH_CLOSE_WORDS);
  const w = useWords(DAILY_SHIFTS_WORDS);
  const cm = useWords(OFFICE_COMMON_WORDS);
  const sh = useWords(SHIFT_WORDS);
  const [type, setType] = useState<'float_in' | 'float_out'>('float_in');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [desc, setDesc] = useState('');
  const [catId, setCatId] = useState('');
  const [method, setMethod] = useState('cash');
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const methods = [...new Set(['cash', 'mpesa', 'card', ...options.map(o => String(o.code).toLowerCase())])];
  const inputCls = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-400 focus:outline-none focus:border-action-500';

  useEffect(() => {
    if (mode === 'expense') posApi.expense.categories().then(setCategories).catch(() => {});
  }, [mode]);

  // A594: a cash in is confirmed ("This ADDS …"), and again when the till's figures say it looks like a drawer count.
  const [step, setStep] = useState<'form' | 'adds' | 'count'>('form');
  const save = async (countAck = false) => {
    if (!(Number(amount) > 0)) { setError(b('enterAmount')); return; }
    if (mode === 'expense' && !desc.trim()) { setError(b('descRequired')); return; }
    if (mode === 'float' && !reason.trim()) { setError(sh('reasonNeeded')); return; }
    if (mode === 'float' && type === 'float_in' && step === 'form') { setError(''); setStep('adds'); return; }
    setBusy(true); setError('');
    try {
      const r = await posApi.branchClose.shiftMoney(mode === 'float'
        ? { device_id: till.device_id, shift_id: s.id, kind: type, amount: Number(amount), reason: reason.trim(), ...(countAck ? { count_ack: true } : {}) }
        : { device_id: till.device_id, shift_id: s.id, kind: 'expense', amount: Number(amount), description: desc.trim(),
            expense_category_id: catId || undefined, category_name: categories.find(c => c.id === catId)?.name, payment_method: method });
      if (!r.ok && r.code === DRAWER_COUNT_CODE) { setStep('count'); return; }   // A594: nothing sent to the till yet
      if (!r.ok) { setStep('form'); setError(sayText(r.error) || b('couldNotRecord')); return; }
      // A521: to a till that is off it waits for it — said so (r.message: "the till is not connected — this applies when it reconnects").
      onDone(r.direct ? b('recordedHere') : r.queued_offline ? b('saved', { message: r.message ?? '' }).trim() : b('sent'));
    } catch (e: any) { setError(e?.message ?? b('couldNotRecord')); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center px-4 z-[60] animate-fade-in" data-testid="shift-money-modal">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col animate-pop-in">
        <div className="flex items-start justify-between px-6 py-4 border-b border-gray-800">
          <div>
            <h2 className="text-white font-bold">{mode === 'float' ? b('cashInOut') : w('expense')}</h2>
            <p className="text-xs text-gray-400" data-testid="shift-money-drawer">
              {b('drawerLine', { pos: label, name: s.cashier_name, time: time(s.opened_at), amount: money(s.expected.cash ?? 0) })}
            </p>
          </div>
          <button onClick={onCancel} className="text-gray-300 hover:text-white">✕</button>
        </div>
        <div className="p-6 space-y-3 overflow-y-auto">
          {error && <p className="text-red-300 text-sm bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">{error}</p>}
          {mode === 'float' ? (<>
            <div className="flex gap-2">
              {(['float_in', 'float_out'] as const).map(k => (
                <button key={k} onClick={() => { setType(k); setStep('form'); }} data-testid={`shift-money-${k}`}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm border ${type === k ? 'bg-action-500 border-action-500 text-gray-950 font-semibold' : 'border-gray-600 text-gray-200'}`}>
                  {w(k === 'float_in' ? 'cashIn' : 'cashOut')}
                </button>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">{b('amountCur', { currency })}</span>
              <input className={inputCls} type="number" min="0" inputMode="decimal" value={amount} disabled={step !== 'form'} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">{b('reasonRequired')}</span>
              <input className={inputCls} value={reason} maxLength={200} disabled={step !== 'form'} onChange={(e) => setReason(e.target.value)} placeholder={b(type === 'float_in' ? 'changeTopUp' : 'banked')} />
            </label>
            {/* A594: the cash in confirmations — Save below sends it once confirmed. */}
            {step === 'adds' && (
              <p className="text-sm text-amber-100 border border-amber-500/40 bg-amber-500/10 rounded-lg px-3 py-2" data-testid="shift-money-adds">
                {sh('cashInAdds', { amount: money(Number(amount)) })} {b('pressSave')}
              </p>
            )}
            {step === 'count' && (
              <p className="text-sm text-red-100 border border-red-500/40 bg-red-500/10 rounded-lg px-3 py-2" data-testid="shift-money-count">
                {sh('looksLikeCount')} {b('pressSaveCount')}
              </p>
            )}
          </>) : (<>
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">{cm('type')}</span>
              <select className={inputCls} value={catId} onChange={(e) => setCatId(e.target.value)}>
                <option value="">{b('noType')}</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">{b('description')}</span>
              <input className={inputCls} value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} placeholder={b('gasRefill')} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">{b('amountCur', { currency })}</span>
                <input className={inputCls} type="number" min="0" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">{b('paidWith')}</span>
                <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
                  {methods.map(m => <option key={m} value={m}>{methodLabel(m)}</option>)}
                </select>
              </label>
            </div>
            <p className="text-xs text-gray-400">{b(method === 'cash' ? 'cashComesOut' : 'notCash')}</p>
          </>)}
          <div className="flex gap-2 pt-1">
            <button data-testid="shift-money-save" onClick={() => void save(step === 'count')} disabled={busy}
              className="px-4 py-2 rounded-lg bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold disabled:opacity-50">
              {busy ? b('saving') : cm('save')}
            </button>
            <button onClick={onCancel} disabled={busy} className="px-4 py-2 rounded-lg border border-gray-600 text-gray-200 text-sm">{cm('cancel')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
