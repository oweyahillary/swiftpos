/**
 * ShiftModal
 * Handles three POS shift operations in one component:
 *   1. Open Shift  — cashier enters opening float before trading starts
 *   2. Close Shift — cashier counts cash drawer; shows variance vs expected
 *   3. Float In/Out — mid-shift cash drawer movements with a reason
 *
 * Usage:
 *   <ShiftModal
 *     mode="open" | "close" | "float"
 *     shiftId={string | null}          // required for close + float
 *     onShiftOpened={(shift) => void}
 *     onShiftClosed={(shift) => void}
 *     onFloatRecorded={() => void}
 *     onClose={() => void}
 *     currency="KES"
 *   />
 */

import { useState, useEffect } from 'react';
import { usePOSAuth } from '../../context/POSAuthContext';
import { useWords } from '@zaptill/ui/i18n';   // multilingual (phase 2b)
import { useMethodWords } from '@zaptill/ui/methodWords';
import { SHIFT_WORDS } from '@zaptill/core/words/shift';
import { methodName, methodsToDeclare, methodsToCount, maySignedInConfirm, readAmounts, type MethodOption } from '@zaptill/core/shiftConfirm';
import { getCoveredTerminal, setCoveredTerminal, tillName, openShiftLine, loadOpenDrawers, withOpenShifts, loadWebTill, WEB_TILL_VALUE, currentShiftPath, ownTerminal, type CoveredTerminal, type WebTill } from '../../lib/posTerminal';
import { reasonsNeeded, missingReasons, REASON_MAX } from '@zaptill/core/confirmReasons';
import { DRAWER_COUNT_CODE, cashMovementNeedsApprover } from '@zaptill/core/posFeatures';   // A594

// ── Types ─────────────────────────────────────────────────────────────────────

/** 0.6.29: "01 Oct, 08:02" for the confirm table's shift line. */
const shortTime = (iso?: string | null) => (iso
  ? new Date(iso).toLocaleString('en-KE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

export interface Shift {
  id: string;
  status: 'open' | 'closed';
  opening_float: number;
  closing_float?: number;
  expected_cash?: number;
  cash_variance?: number;
  opened_at: string;
  closed_at?: string;
  notes?: string;
  /** A365: the cashier's declaration of every payment method; the shift then awaits a manager. */
  declared_methods?: Record<string, number> | null;
  confirmed_at?: string | null;
}

/** A365: one method on a manager's confirmation (the cloud's confirmationLines). */
interface ConfirmLine { method: string; declared: number | null; expected: number | null; confirmed: number | null; variance: number | null; mismatch: boolean; reason?: string | null }

export type ShiftModalMode = 'open' | 'close' | 'float' | 'clockin' | 'expense';

interface Props {
  mode: ShiftModalMode;
  shiftId?: string | null;
  branchId?: string;
  onShiftOpened?: (shift: Shift) => void;
  onShiftClosed?: (shift: Shift) => void;
  onFloatRecorded?: () => void;
  /** A594: may record a cash in with nobody approving it (shifts.cash_movements). Otherwise a manager's PIN for each. */
  mayCashIn?: boolean;
  onClockRecorded?: () => void;
  onClose: () => void;
  currency?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fmt = (n: number, currency: string) =>
  `${currency} ${Number(n).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ── Component ─────────────────────────────────────────────────────────────────


/** A442: one person's part of a shift — their orders and sales kept after refunds. */
type Seller = { name: string; orders: number; sales: number };
export default function ShiftModal({
  mode,
  shiftId,
  branchId,
  onShiftOpened,
  onShiftClosed,
  onFloatRecorded,
  mayCashIn = false,
  onClockRecorded,
  onClose,
  currency = 'KES',
}: Props) {
  const { posApi, session, hasPermission } = usePOSAuth();
  const w = useWords(SHIFT_WORDS);   // multilingual (phase 2b): the desktop's shift panel speaks the same words
  const mw = useMethodWords();
  // 0.6.23: a manager signed in on the web POS confirms as themselves — no PIN.
  const signedInManager = maySignedInConfirm(session);

  // Shared
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  // Open shift
  const [openFloat, setOpenFloat] = useState('');
  // A273 — which till this web POS is covering (Option B). Web has no device_id
  // of its own; the cashier picks a till so its shift folds into that drawer.
  const [terminals, setTerminals]             = useState<CoveredTerminal[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [terminalsLoading, setTerminalsLoading] = useState(false);
  // A343: the branch's web till — where a cashier starts their OWN shift on the web instead of joining a till's.
  const [webTill, setWebTill] = useState<WebTill | null>(null);

  // Close shift
  const [closeFloat, setCloseFloat] = useState('');
  const [notes, setNotes]           = useState('');
  const [closeResult, setCloseResult] = useState<Shift | null>(null);
  // A365: every other payment method declared at close; then a manager confirms (PIN + blind recount), now or later.
  const [methodOptions, setMethodOptions] = useState<MethodOption[]>([]);
  const mName = (m: string) => mw.name(m, methodName(m, methodOptions));   // multilingual: a method's name in the POS's language
  // core's confirmationLabel for a confirmed shift, in the POS's language.
  const confirmedWords = (name: string | null | undefined, at: string | undefined, self: boolean | undefined) => {
    const t = at ? new Date(at) : null;
    const hm = t && !isNaN(t.getTime()) ? ` ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
    return w('confirmedBy', { name: name ?? w('aManager'), time: hm }) + (self ? w('selfConfirmed') : '');
  };
  const [declaredInputs, setDeclaredInputs] = useState<Record<string, string>>({});
  const [confirmStep, setConfirmStep] = useState(false);
  const [confirmPin, setConfirmPin] = useState('');
  const [confirmInputs, setConfirmInputs] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState<{ lines: ConfirmLine[]; confirmer_name: string | null; confirmed_at: string; confirm_self: boolean } | null>(null);
  // 0.6.27: a blind close ('blind_shift_close', a cashier) — no figures; which methods to declare come from the cloud.
  const [blind, setBlind] = useState(false);
  const [blindMethods, setBlindMethods] = useState<string[]>([]);
  // A416: the owner's switch (off by default) — the cashier's own sales; the cloud sends it only when it is on.
  const [cashierSales, setCashierSales] = useState<{ total: number; orders: number } | null>(null);
  // A442: who sold what on this drawer (each person's orders and sales) — shown when more than one person sold.
  const [sellers, setSellers] = useState<Seller[]>([]);
  // 0.6.27 ('confirm_shows_cashier_figures'): the cashier's figures at confirm, and the manager's reasons.
  const [confirmView, setConfirmView] = useState<{ showCashier: boolean; declared: Record<string, number> | null }>({ showCashier: false, declared: null });
  const [confirmReasons, setConfirmReasons] = useState<Record<string, string>>({});

  // Float in/out
  const [floatType, setFloatType]   = useState<'float_in' | 'float_out'>('float_in');
  const [floatAmount, setFloatAmount] = useState('');
  const [floatReason, setFloatReason] = useState('');
  const [floatDone, setFloatDone]   = useState(false);
  // A594: a cash in is confirmed ("This ADDS …"), and again when the cloud says it looks like a drawer count.
  const [floatStep, setFloatStep]   = useState<'form' | 'adds' | 'count'>('form');
  // 0.6.37 (A388): a pay-out and an expense need a manager — signed in (no PIN), or their PIN typed here.
  const [approvePin, setApprovePin] = useState('');

  // A362: petty-cash expense out of this drawer (the till's Shift → Expenses, on the web)
  const [expTypes, setExpTypes]   = useState<{ id: string; name: string }[]>([]);
  const [expTypeId, setExpTypeId] = useState('');
  // 0.6.27 (request 5): how the expense was paid — only cash comes out of the drawer.
  const [expMethod, setExpMethod] = useState('cash');
  const [expDesc, setExpDesc]     = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDone, setExpDone]     = useState<{ description: string; amount: number; approvedBy?: string | null } | null>(null);

  // Clock in/out
  const [clockPin, setClockPin]       = useState('');
  const [clockType, setClockType]     = useState<'in' | 'out'>('in');
  const [clockDone, setClockDone]     = useState(false);
  const [clockTime, setClockTime]     = useState('');

  // ── Handlers ────────────────────────────────────────────────────────────────

  // A273 — load the branch's tills so the cashier can pick which one this web POS
  // is covering. Pre-select the already-covered till, or the only one if there's
  // just one.
  useEffect(() => {
    if (mode !== 'open' || !branchId) return;
    setTerminalsLoading(true);
    // Till stage 1: a Shop POS opens (or joins) its OWN drawer — the only row, chosen, no web till (lib/shopPos.ts).
    const own = ownTerminal();
    if (own) {
      loadOpenDrawers((path) => posApi.get(path), branchId)
        .then((open) => { setWebTill(null); setTerminals(withOpenShifts([own], open)); setSelectedDeviceId(own.device_id); })
        .finally(() => setTerminalsLoading(false));
      return;
    }
    Promise.all([
      posApi.get<CoveredTerminal[]>(`/api/shifts/terminals?branch_id=${encodeURIComponent(branchId)}`),
      loadOpenDrawers((path) => posApi.get(path), branchId),   // A273 follow-up: which drawers are open
      loadWebTill((path) => posApi.get(path), branchId),       // A343: the branch's web till
    ])
      .then(([tills, open, web]) => { setWebTill(web); return withOpenShifts(tills ?? [], open); })
      .then((rows) => {
        const list = rows ?? [];
        setTerminals(list);
        const covered = getCoveredTerminal();
        if (covered && list.some(r => r.device_id === covered.device_id)) setSelectedDeviceId(covered.device_id);
        else if (list.length === 1 && !list[0].open_shift) setSelectedDeviceId(list[0].device_id);
      })
      .catch(() => setTerminals([]))
      .finally(() => setTerminalsLoading(false));
  }, [mode, branchId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A273 follow-up: the chosen till's drawer is ALREADY open (on the desktop or another
  // web tab) — join it. No opening float: the drawer's float was counted when it opened
  // (the 2026-09-15 target finding). Adopt the till's identity, then /current returns
  // that drawer's shift.
  // A343: the web till as a pickable row. device_id '' → covering no till, so setCoveredTerminal() clears the identity and
  // every request keys to the branch's web:<branch> drawer.
  const webTillRow: CoveredTerminal | null = webTill
    ? { device_id: '', terminal_code: null, device_label: webTill.name, open_shift: webTill.open_shift } : null;
  const pick = (id: string) => (id === WEB_TILL_VALUE ? webTillRow : terminals.find(t => t.device_id === id)) ?? undefined;
  // Another cashier's shift is running → spell out the choice (owner, 2026-09-27: join it or create your own).
  const othersOpen = terminals.filter(t => t.open_shift);
  const selectedTill = pick(selectedDeviceId);
  const joining = !!selectedTill?.open_shift;
  const handleJoin = async (till: CoveredTerminal) => {
    setLoading(true);
    setError('');
    setCoveredTerminal(till);
    try {
      const existing = await posApi.get<Shift | null>(currentShiftPath(branchId));
      if (existing) { onShiftOpened?.(existing); return; }
      setCoveredTerminal(null);
      setError(w('drawerJustClosed'));
    } catch (e: any) {
      setCoveredTerminal(null);
      setError(e?.message ?? w('couldNotJoin'));
    } finally {
      setLoading(false);
    }
  };

  const handleOpen = async () => {
    if (!branchId) { setError(w('branchNotFound')); return; }
    const till = pick(selectedDeviceId);
    if (!till) { setError(w('choosePos')); return; }
    if (till.open_shift) { await handleJoin(till); return; }
    const amount = parseFloat(openFloat);
    if (isNaN(amount) || amount < 0) { setError(w('validFloat')); return; }

    setLoading(true);
    setError('');
    // A273: adopt the till's identity BEFORE the call so /open — and every request
    // after it — keys to that till's drawer, not the shared web:<branch> one.
    setCoveredTerminal(till);
    try {
      const shift = await posApi.post<Shift>('/api/shifts/open', {
        branch_id: branchId,
        opening_float: amount,
      });
      onShiftOpened?.(shift);
    } catch (e: any) {
      // The till already has an open drawer (one-open-per-terminal). Fold into it
      // rather than erroring — the web sells into the till's existing session.
      // With the identity now adopted, /current resolves to that till's shift.
      try {
        const existing = await posApi.get<Shift | null>(currentShiftPath(branchId));
        if (existing) { onShiftOpened?.(existing); return; }
      } catch { /* fall through to the error */ }
      setCoveredTerminal(null); // open failed and no existing shift — don't keep a stale identity
      setError(e?.message ?? w('couldNotOpen'));
    } finally {
      setLoading(false);
    }
  };


  // 0.6.23: only the methods this shift recorded money on are asked (owner: a method at 0 does not appear).
  const [taken, setTaken] = useState<{ method: string; amount: number }[]>([]);
  // A366: only the shift's owner or a manager may close it; null = not known yet.
  const [shiftOwner, setShiftOwner] = useState<{ ids: string[]; name: string | null } | null>(null);
  useEffect(() => {
    if (mode !== 'close') return;
    posApi.get<{ code: string; name: string; is_active?: boolean }[]>('/api/payment-methods')
      .then((rows) => setMethodOptions((Array.isArray(rows) ? rows : []).filter((r) => r.is_active !== false)))
      .catch(() => setMethodOptions([]));
    if (shiftId) {
      posApi.get<{ by_method?: { method: string; amount: number }[]; cashier_id?: string | null; opened_by?: string | null; cashier_name?: string | null;
                   blind?: boolean; declare_methods?: string[];
                   cashier_sales?: { total: number; orders: number; by_cashier?: Seller[] };
                   by_cashier?: Seller[] }>(`/api/shifts/${shiftId}`)
        .then((r) => {
          setTaken(Array.isArray(r?.by_method) ? r.by_method : []);
          setBlind(r?.blind === true);
          setBlindMethods(Array.isArray(r?.declare_methods) ? r.declare_methods : []);
          setCashierSales(r?.blind === true && r?.cashier_sales ? r.cashier_sales : null);
          // A442: a blind close gets each person's sales only with the owner's switch on (inside cashier_sales).
          const people = r?.blind === true ? (r?.cashier_sales?.by_cashier ?? []) : (r?.by_cashier ?? []);
          setSellers(Array.isArray(people) ? people : []);
          setShiftOwner({ ids: [r?.cashier_id, r?.opened_by].filter(Boolean) as string[], name: r?.cashier_name ?? null });
        })
        .catch(() => setTaken([]));
    }
  }, [mode, posApi, shiftId]);
  const toDeclare = blind ? blindMethods : methodsToDeclare(taken);
  const mayClose = !shiftOwner || signedInManager || (!!session?.staffId && shiftOwner.ids.includes(session.staffId));

  const handleConfirm = async () => {
    if (!closeResult) return;
    const codes = methodsToCount(closeResult.declared_methods, blind ? blindMethods.map((m) => ({ method: m, amount: 1 })) : taken);
    const r = readAmounts(confirmInputs, codes);
    if (r.ok === false) { setError(w('enterCountedFor', { methods: r.missing.map(mName).join(', ') })); return; }
    if (confirmView.showCashier) {
      const missing = missingReasons(reasonsNeeded(confirmView.declared, r.map), confirmReasons);
      if (missing.length) { setError(w('giveReasons', { methods: missing.map(mName).join(', ') })); return; }
    }
    if (!signedInManager && !confirmPin.trim()) { setError(w('enterManagerPin')); return; }
    setLoading(true); setError('');
    try {
      const reasonsBody = confirmView.showCashier ? { confirm_reasons: confirmReasons } : {};
      const res = await posApi.post<any>(`/api/shifts/${closeResult.id}/confirm`,
        signedInManager ? { confirmed_methods: r.map, ...reasonsBody } : { confirmed_methods: r.map, pin: confirmPin.trim(), ...reasonsBody });
      setConfirmed({ lines: res.lines ?? [], confirmer_name: res.confirmer_name ?? null, confirmed_at: res.confirmed_at, confirm_self: !!res.confirm_self });
      setConfirmPin('');
    } catch (e: any) {
      setError(e?.message ?? w('couldNotConfirm'));
    } finally { setLoading(false); }
  };

  const handleClose = async () => {
    if (!shiftId) return;
    const amount = parseFloat(closeFloat);
    if (isNaN(amount) || amount < 0) { setError(w('enterCountedDrawer')); return; }
    const declared = readAmounts(declaredInputs, toDeclare);
    if (declared.ok === false) {
      setError(w('enterTotals', { methods: declared.missing.map(mName).join(', ') }));
      return;
    }

    setLoading(true);
    setError('');
    try {
      const shift = await posApi.post<Shift>(`/api/shifts/${shiftId}/close`, {
        closing_float: amount,
        notes: notes || null,
        declared_methods: declared.map,   // A365
      });
      setCloseResult(shift);
      // A273: drawer closed — drop the covered-till identity so the next open
      // re-picks. (While a shift is open the identity must persist across reloads
      // so /current keeps resolving to this till.)
      setCoveredTerminal(null);
    } catch (e: any) {
      setError(e?.message ?? w('couldNotClose'));
    } finally {
      setLoading(false);
    }
  };

  // A594: who needs a manager — a cash out always (A388), a cash in unless they hold "Record cash in".
  const floatNeedsPin = cashMovementNeedsApprover(floatType, mayCashIn) && !signedInManager;
  const handleFloat = async (countAck = false) => {
    if (!shiftId) return;
    const amount = parseFloat(floatAmount);
    if (isNaN(amount) || amount <= 0) { setError(w('amountOverZero')); return; }
    if (!floatReason.trim()) { setError(w('reasonNeeded')); return; }
    if (floatNeedsPin && !approvePin.trim()) {
      setError(floatType === 'float_out' ? w('payOutNeedsManager') : w('cashAskManager')); return;
    }
    if (floatType === 'float_in' && floatStep === 'form') { setError(''); setFloatStep('adds'); return; }

    setLoading(true);
    setError('');
    try {
      await posApi.post(`/api/shifts/${shiftId}/float`, {
        type: floatType,
        amount,
        reason: floatReason.trim(),
        ...(floatNeedsPin ? { pin: approvePin.trim() } : {}),   // 0.6.37 (A388); A594: a cash in too
        ...(countAck ? { count_ack: true } : {}),               // A594
      });
      setApprovePin('');
      setFloatStep('form');
      setFloatDone(true);
      onFloatRecorded?.();
    } catch (e: any) {
      if (e?.code === DRAWER_COUNT_CODE) { setFloatStep('count'); return; }   // A594: nothing written yet
      setFloatStep('form');
      setError(e?.message ?? w('couldNotRecordFloat'));
    } finally {
      setLoading(false);
    }
  };


  // A362: the types list is readable by any signed-in account (A360); an empty list still lets the expense through untyped.
  useEffect(() => {
    if (mode !== 'expense') return;
    posApi.get<{ id: string; name: string }[]>('/api/expenses/categories')
      .then((rows) => setExpTypes(Array.isArray(rows) ? rows : []))
      .catch(() => setExpTypes([]));
  }, [mode, posApi]);

  const handleExpense = async () => {
    if (!shiftId) return;
    const description = expDesc.trim();
    const amount = parseFloat(expAmount);
    if (!description) { setError(w('sayWhatFor')); return; }
    if (isNaN(amount) || amount <= 0) { setError(w('amountOverZero')); return; }
    if (!signedInManager && !approvePin.trim()) { setError(w('expenseNeedsManager')); return; }

    setLoading(true);
    setError('');
    try {
      const saved = await posApi.post<{ approved_by_name?: string | null }>(`/api/shifts/${shiftId}/expense`, {
        description,
        amount,
        expense_category_id: expTypeId || undefined,
        payment_method: expMethod,   // 0.6.27
        ...(!signedInManager ? { pin: approvePin.trim() } : {}),   // 0.6.37 (A388)
      });
      setApprovePin('');
      setExpDone({ description, amount, approvedBy: saved?.approved_by_name ?? null });
    } catch (e: any) {
      setError(e?.message ?? w('couldNotRecordExpense'));
    } finally {
      setLoading(false);
    }
  };

  const anotherExpense = () => { setExpDone(null); setExpDesc(''); setExpAmount(''); setExpTypeId(''); setExpMethod('cash'); setApprovePin(''); setError(''); };

  // ── Clock in/out handler ────────────────────────────────────────────────────

  const handleClock = async () => {
    if (clockPin.length < 4) { setError(w('pin4')); return; }
    setLoading(true); setError('');
    try {
      const result = await posApi.post<{ type: string; time: string; staff_name: string }>(
        '/api/staff/clock',
        { pin: clockPin, type: clockType, branch_id: branchId }
      );
      setClockTime(result.time);
      setClockDone(true);
      onClockRecorded?.();
    } catch (e: any) {
      setError(e?.message ?? w('clockFailed'));
    } finally {
      setLoading(false);
    }
  };

    // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="animate-fade-in" style={s.overlay}>
      <div className="animate-pop-in" style={s.modal}>

        {/* ── OPEN SHIFT ─────────────────────────────────────── */}
        {mode === 'open' && (
          <>
            <div style={s.iconRow}>
              <span style={s.icon}>🏦</span>
            </div>
            <h2 style={s.title}>{joining ? w('joinShiftTitle') : w('openShiftTitle')}</h2>
            <p style={s.subtitle}>{joining ? w('drawerAlreadyOpen') : w('countFloatBelow')}</p>

            {/* A273 — pick the till this web POS is covering so the shift folds
                into that till's drawer, not the shared web session. */}
            {othersOpen.length > 0 && webTill && (
              <p style={s.subtitle} data-testid="join-or-own">
                {othersOpen.map(t => w('othersShift', { name: t.open_shift?.opened_by_name ?? w('anotherCashierCap'), pos: tillName(t) })).join(' · ')}.
                {' '}{w('joinOrOwn', { name: webTill.name })}
              </p>
            )}
            {!ownTerminal() && (<>
            <label style={s.label}>{w('whichPos')}</label>
            <select
              style={s.input}
              value={selectedDeviceId}
              onChange={e => setSelectedDeviceId(e.target.value)}
            >
              <option value="">{terminalsLoading ? w('loadingPos') : w('selectPos')}</option>
              {webTill && (
                <option value={WEB_TILL_VALUE}>
                  {webTill.name}{webTill.open_shift ? ` · ${openShiftLine({ device_id: '', terminal_code: null, device_label: webTill.name, open_shift: webTill.open_shift })}` : w('yourOwnShift')}
                </option>
              )}
              {terminals.map(t => (
                <option key={t.device_id} value={t.device_id}>
                  {tillName(t)}{t.open_shift ? ` · ${openShiftLine(t)}` : ''}
                </option>
              ))}
            </select>
            {!terminalsLoading && terminals.length === 0 && (
              <p style={s.subtitle}>{w('noPosEnrolled')}</p>
            )}
            </>)}

            {!joining && (<>
            <label style={s.label}>{w('openingFloat', { currency })}</label>
            <input
              style={s.input}
              type="number"
              min="0"
              step="any"
              placeholder="e.g. 5000"
              value={openFloat}
              onChange={e => setOpenFloat(e.target.value)}
              autoFocus
            />
            </>)}

            {error && <p style={s.error}>{error}</p>}

            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={onClose} disabled={loading}>{w('cancel')}</button>
              <button style={s.primaryBtn} onClick={handleOpen} disabled={loading}>
                {loading && <span className="spin-dot" aria-hidden />}
                {loading ? (joining ? w('joining') : w('opening')) : (joining ? w('joinDrawer') : w('openShiftTitle'))}
              </button>
            </div>
          </>
        )}

        {/* ── CLOSE SHIFT ────────────────────────────────────── */}
        {/* A366: another cashier cannot count out this drawer — its owner or a manager does (the cloud refuses too). */}
        {mode === 'close' && !closeResult && !mayClose && (
          <div data-testid="close-not-yours">
            <div style={s.iconRow}><span style={s.icon}>🔒</span></div>
            <h2 style={s.title}>{w('closeShiftTitle')}</h2>
            <p style={s.subtitle}>
              {w('notYours', { name: shiftOwner?.name ?? w('anotherCashier'), who: shiftOwner?.name ?? w('they') })}
            </p>
            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={onClose}>{w('back')}</button>
            </div>
          </div>
        )}
        {mode === 'close' && !closeResult && mayClose && (
          <>
            <div style={s.iconRow}><span style={s.icon}>🔒</span></div>
            <h2 style={s.title}>{w('closeShiftTitle')}</h2>
            <p style={s.subtitle}>{blind ? w('blindNote') : w('varianceNote')}</p>
            {blind && cashierSales && (
              <p style={s.subtitle} data-testid="cashier-sales">
                <strong>{w('yourSales', { amount: fmt(cashierSales.total, currency) })}</strong> · {w('ordersN', { count: cashierSales.orders })}
              </p>
            )}
            {sellers.length > 1 && (
              <div style={{ ...s.subtitle, marginTop: 4 }} data-testid="sales-by-cashier">
                {sellers.map((c) => (
                  <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <span>{c.name} · {w('ordersN', { count: c.orders })}</span>
                    <strong>{fmt(c.sales, currency)}</strong>
                  </div>
                ))}
              </div>
            )}

            <label style={s.label}>{w('cashCountedLabel', { currency })}</label>
            <input
              style={s.input}
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="e.g. 12500"
              value={closeFloat}
              onChange={e => setCloseFloat(e.target.value)}
              autoFocus
            />

            {/* A365: every other method, from the M-Pesa statement, the card machine's total, the delivery app. */}
            {toDeclare.map((m) => (
              <div key={m}>
                <label style={s.label}>{w('methodTotal', { method: mName(m), currency })}</label>
                <input style={s.input} type="number" min="0" step="any" inputMode="decimal" placeholder="0"
                  data-testid={`declare-${m}`}
                  value={declaredInputs[m] ?? ''} onChange={e => setDeclaredInputs({ ...declaredInputs, [m]: e.target.value })} />
              </div>
            ))}

            <label style={s.label}>{blind ? w('notesOptional') : w('notesIfMismatch')}</label>
            <textarea
              style={s.textarea}
              placeholder={w('notesPh')}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
            />

            {error && <p style={s.error}>{error}</p>}

            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={onClose} disabled={loading}>{w('cancel')}</button>
              <button style={{ ...s.primaryBtn, background: '#ef4444' }} onClick={handleClose} disabled={loading}>
                {loading && <span className="spin-dot" aria-hidden />}
                {loading ? w('closing') : w('closeShiftTitle')}
              </button>
            </div>
          </>
        )}

        {/* ── CLOSE RESULT (reconciliation summary) ──────────── */}
        {mode === 'close' && closeResult && (
          <>
            <div style={s.iconRow}><span style={s.icon}>✅</span></div>
            <h2 style={s.title}>{w('shiftClosedTitle')}</h2>

            {(closeResult as any).blind && (
              <p style={s.subtitle} data-testid="blind-closed">{w('countSaved')}</p>
            )}
            {!(closeResult as any).blind && <>
            <div style={s.summaryBox}>
              <div style={s.summaryRow}>
                <span style={s.summaryLabel}>{w('openingFloatPlain')}</span>
                <span style={s.summaryValue}>{fmt(closeResult.opening_float, currency)}</span>
              </div>
              <div style={s.summaryRow}>
                <span style={s.summaryLabel}>{w('expectedCash')}</span>
                <span style={s.summaryValue}>{fmt(closeResult.expected_cash ?? 0, currency)}</span>
              </div>
              <div style={s.summaryRow}>
                <span style={s.summaryLabel}>{w('cashCounted')}</span>
                <span style={s.summaryValue}>{fmt(closeResult.closing_float ?? 0, currency)}</span>
              </div>
              <div style={{ ...s.summaryDivider }} />
              <div style={s.summaryRow}>
                <span style={{ ...s.summaryLabel, fontWeight: 700 }}>{w('variance')}</span>
                <span
                  style={{
                    ...s.summaryValue,
                    fontWeight: 700,
                    color: (closeResult.cash_variance ?? 0) === 0
                      ? '#22c55e'
                      : (closeResult.cash_variance ?? 0) > 0
                        ? '#22c55e'
                        : '#ef4444',
                  }}
                >
                  {(closeResult.cash_variance ?? 0) >= 0 ? '+' : ''}
                  {fmt(closeResult.cash_variance ?? 0, currency)}
                </span>
              </div>
            </div>

            {(closeResult.cash_variance ?? 0) < 0 && (
              <p style={{ ...s.subtitle, color: '#fca5a5', marginTop: 8 }}>
                {w('cashShort')}
              </p>
            )}
            {(closeResult.cash_variance ?? 0) > 0 && (
              <p style={{ ...s.subtitle, color: '#86efac', marginTop: 8 }}>
                {w('cashOver')}
              </p>
            )}
            </>}

            {/* A365: a manager confirms now (recommended) — or later from the dashboard's Shifts. */}
            {closeResult.declared_methods && !confirmed && !confirmStep && (
              <div data-testid="shift-awaiting" style={{ ...s.subtitle, marginTop: 12 }}>
                {w('awaitingCheckDot')}
                <button style={{ ...s.primaryBtn, width: '100%', marginTop: 8 }} data-testid="confirm-now"
                  onClick={() => {
                    setConfirmStep(true); setError('');
                    posApi.get<{ showCashier: boolean; declared: Record<string, number> | null }>(`/api/shifts/${closeResult.id}/confirm-view`)
                      .then(setConfirmView).catch(() => {});
                  }}>{w('confirmNow')}</button>
              </div>
            )}
            {confirmStep && !confirmed && (
              <div data-testid="confirm-shift" style={{ marginTop: 12 }}>
                <p style={s.subtitle}>
                  {confirmView.showCashier
                    ? w('managerCountSide')
                    : w('managerCountBlind')}
                </p>
                {/* 0.6.29 (owner): one table — who, when, and per method the cashier's figure, the manager's own count
                    (the confirm or the dispute) and the reason where they differ. */}
                <div data-testid="confirm-head" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', fontSize: 12, color: '#cbd5e1', margin: '6px 0 10px' }}>
                  <span style={{ color: '#64748b' }}>{w('cashier')}</span><span style={{ textAlign: 'end' }}>{shiftOwner?.name ?? session?.staffName ?? '—'}</span>
                  <span style={{ color: '#64748b' }}>{w('shift')}</span>
                  <span style={{ textAlign: 'right' }}>{shortTime(closeResult.opened_at)} – {closeResult.closed_at ? shortTime(closeResult.closed_at) : w('now')}</span>
                </div>
                <table data-testid="confirm-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ color: '#64748b', fontSize: 11, textAlign: 'left' }}>
                      <th style={{ fontWeight: 400, paddingBottom: 4 }}>{w('method')}</th>
                      {confirmView.showCashier && <th style={{ fontWeight: 400, paddingBottom: 4, textAlign: 'end', paddingInlineEnd: 8 }}>{w('cashier')}</th>}
                      <th style={{ fontWeight: 400, paddingBottom: 4 }}>{w('managerCol', { currency })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {methodsToCount(closeResult.declared_methods, blind ? blindMethods.map((m) => ({ method: m, amount: 1 })) : taken).map((m) => {
                      const cashierSaid = confirmView.showCashier && confirmView.declared ? (confirmView.declared[m] ?? 0) : null;
                      const typed = confirmInputs[m] ?? '';
                      const differs = cashierSaid !== null && typed.trim() !== '' && Math.round(Number(typed) * 100) !== Math.round(cashierSaid * 100);
                      return [
                        <tr key={m}>
                          <td style={{ padding: '3px 0', color: '#e2e8f0', whiteSpace: 'nowrap' }}>{methodName(m, methodOptions)}</td>
                          {confirmView.showCashier && (
                            <td style={{ padding: '3px 8px 3px 0', textAlign: 'right', color: '#cbd5e1' }} data-testid={`cashier-${m}`}>{fmt(cashierSaid ?? 0, currency)}</td>
                          )}
                          <td style={{ padding: '3px 0' }}>
                            <input style={{ ...s.input, margin: 0, ...(differs ? { borderColor: '#f59e0b' } : {}) }} type="number" min="0" step="any" inputMode="decimal" placeholder="0"
                              data-testid={`confirm-${m}`} onWheel={e => (e.target as HTMLInputElement).blur()}
                              value={typed} onChange={e => setConfirmInputs({ ...confirmInputs, [m]: e.target.value })} />
                          </td>
                        </tr>,
                        differs && (
                          <tr key={`${m}-reason`}>
                            <td colSpan={confirmView.showCashier ? 3 : 2} style={{ paddingBottom: 6 }}>
                              <input style={{ ...s.input, margin: 0, borderColor: '#f59e0b' }} type="text" maxLength={REASON_MAX} data-testid={`reason-${m}`}
                                placeholder={w(Number(typed) > (cashierSaid ?? 0) ? 'reasonMore' : 'reasonLess', { method: mName(m) })}
                                value={confirmReasons[m] ?? ''} onChange={e => setConfirmReasons({ ...confirmReasons, [m]: e.target.value })} />
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                </table>
                {!signedInManager && (
                  <>
                    <label style={s.label}>{w('managerPin')}</label>
                    <input style={s.input} type="password" inputMode="numeric" value={confirmPin} onChange={e => setConfirmPin(e.target.value)} data-testid="confirm-pin" />
                  </>
                )}
                {error && <p style={s.error}>{error}</p>}
                <button style={{ ...s.primaryBtn, width: '100%', marginTop: 8 }} onClick={handleConfirm} disabled={loading}>
                  {loading && <span className="spin-dot" aria-hidden />}
                  {loading ? w('confirming') : w('confirmShift')}
                </button>
              </div>
            )}
            {confirmed && (
              <div data-testid="shift-confirmed" style={{ ...s.summaryBox, marginTop: 12 }}>
                <p style={{ ...s.subtitle, fontWeight: 700 }}>
                  {confirmedWords(confirmed.confirmer_name, confirmed.confirmed_at, confirmed.confirm_self)}
                </p>
                {confirmed.lines.map((l) => (
                  <div key={l.method} style={s.summaryRow}>
                    <span style={{ ...s.summaryLabel, fontWeight: l.mismatch ? 700 : undefined }}>
                      {mName(l.method)}{l.mismatch ? w('cashierFigure', { amount: fmt(l.declared ?? 0, currency) }) : ''}
                    </span>
                    <span style={s.summaryValue}>
                      {fmt(l.confirmed ?? 0, currency)} / {fmt(l.expected ?? 0, currency)}
                      {Math.round((l.variance ?? 0) * 100) !== 0 ? w((l.variance ?? 0) > 0 ? 'overBy' : 'shortBy', { amount: fmt(Math.abs(l.variance ?? 0), currency) }) : ''}
                    </span>
                  </div>
                ))}
                {confirmed.lines.filter((l) => l.reason).map((l) => (
                  <p key={`r-${l.method}`} style={{ ...s.subtitle, margin: '4px 0 0' }}>{w('methodReason', { method: mName(l.method), reason: l.reason ?? '' })}</p>
                ))}
              </div>
            )}

            <button
              style={{ ...s.primaryBtn, width: '100%', marginTop: 16 }}
              onClick={() => onShiftClosed?.(closeResult)}
            >
              {w('done')}
            </button>
          </>
        )}

        {/* ── FLOAT IN / OUT ─────────────────────────────────── */}
        {mode === 'float' && !floatDone && (
          <>
            <div style={s.iconRow}><span style={s.icon}>💵</span></div>
            <h2 style={s.title}>{w('cashDrawerMovement')}</h2>
            <p style={s.subtitle}>{w('cashMovementSub')}</p>

            {/* Float type toggle */}
            <div style={s.toggle}>
              <button
                style={{ ...s.toggleBtn, ...(floatType === 'float_in' ? s.toggleActive : {}) }}
                onClick={() => { setFloatType('float_in'); setFloatStep('form'); }}
              >
                ↓ {w('cashIn')}
              </button>
              <button
                style={{ ...s.toggleBtn, ...(floatType === 'float_out' ? s.toggleActive : {}) }}
                onClick={() => { setFloatType('float_out'); setFloatStep('form'); }}
              >
                ↑ {w('cashOut')}
              </button>
            </div>

            <label style={s.label}>{w('amountIn', { currency })}</label>
            <input
              style={s.input}
              type="number"
              min="1"
              step="any"
              placeholder="e.g. 500"
              value={floatAmount}
              onChange={e => setFloatAmount(e.target.value)}
              autoFocus
            />

            {/* A594: without the right, a manager approves each one here (their PIN). */}
            {!signedInManager && !(floatType === 'float_in' ? mayCashIn : hasPermission('shifts.cash_out')) && <p style={s.subtitle} data-testid="cash-ask-manager">{w('cashAskManager')}</p>}

            <label style={s.label}>{w('reasonRequired')}</label>
            <input
              style={s.input}
              type="text"
              maxLength={200}
              data-testid="float-reason"
              disabled={floatStep !== 'form'}
              placeholder={floatType === 'float_in' ? w('reasonInEg') : w('reasonOutEg')}
              value={floatReason}
              onChange={e => setFloatReason(e.target.value)}
            />

            {/* 0.6.37 (A388): a manager approves a pay out on the spot. A594: and a cash in by anyone without the right. */}
            {floatNeedsPin && (
              <>
                <label style={s.label}>{w('pinApproves', { what: floatType === 'float_out' ? w('cashOutLower') : w('cashInLower') })}</label>
                <input style={s.input} type="password" inputMode="numeric" autoComplete="off" value={approvePin}
                  onChange={e => setApprovePin(e.target.value.replace(/\D/g, '').slice(0, 8))} data-testid="payout-pin" />
              </>
            )}

            {/* A594: the cash in confirmations. */}
            {floatStep === 'adds' && (
              <p style={{ ...s.subtitle, color: '#fcd34d' }} data-testid="cash-in-adds">{w('cashInAdds', { amount: fmt(parseFloat(floatAmount) || 0, currency) })}</p>
            )}
            {floatStep === 'count' && (
              <p style={{ ...s.subtitle, color: '#fca5a5', fontWeight: 600 }} data-testid="cash-in-count-warning">
                {w('looksLikeCount')} {w('countEndShift')}
              </p>
            )}

            {error && <p style={s.error}>{error}</p>}

            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={floatStep === 'form' ? onClose : () => setFloatStep('form')} disabled={loading}>{floatStep === 'form' ? w('cancel') : w('back')}</button>
              <button style={s.primaryBtn} onClick={() => void handleFloat(floatStep === 'count')} disabled={loading} data-testid="float-record">
                {loading && <span className="spin-dot" aria-hidden />}
                {loading ? w('saving') : floatStep === 'adds' ? w('yesAdd') : floatStep === 'count' ? w('yesCashIn') : w('record')}
              </button>
            </div>
          </>
        )}

        {/* ── EXPENSE (A362) ──────────────────────────────────── */}
        {mode === 'expense' && !expDone && (
          <>
            <div style={s.iconRow}><span style={s.icon}>🧾</span></div>
            <h2 style={s.title}>{w('recordAnExpense')}</h2>
            <p style={s.subtitle}>{w('expenseSub')}</p>

            <label style={s.label}>{w('expenseType')}</label>
            <select
              style={s.input}
              value={expTypeId}
              onChange={e => setExpTypeId(e.target.value)}
              data-testid="expense-type"
            >
              <option value="">{expTypes.length ? w('selectType') : w('noTypesYet')}</option>
              {expTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>

            <label style={s.label}>{w('whatFor')}</label>
            <input
              style={s.input}
              type="text"
              maxLength={255}
              placeholder={w('gasEg')}
              value={expDesc}
              onChange={e => setExpDesc(e.target.value)}
              autoFocus
            />

            <label style={s.label}>{w('amountIn', { currency })}</label>
            <input
              style={s.input}
              type="number"
              min="1"
              step="any"
              placeholder="e.g. 500"
              value={expAmount}
              onChange={e => setExpAmount(e.target.value)}
            />

            {/* 0.6.27: paid with */}
            <label style={s.label}>{w('paidWith')}</label>
            <select style={s.input} value={expMethod} onChange={e => setExpMethod(e.target.value)} data-testid="expense-method">
              {[...new Set(['cash', 'mpesa', 'card', ...methodOptions.map(o => String(o.code).toLowerCase())])].map(m => (
                <option key={m} value={m}>{methodName(m, methodOptions)}</option>
              ))}
            </select>

            {/* 0.6.37 (A388): a manager approves every expense on the spot. */}
            {!signedInManager && (
              <>
                {!hasPermission('expenses.record') && <p style={s.subtitle} data-testid="expense-ask-manager">{w('expenseAskManager')}</p>}   {/* A594 */}
                <label style={s.label}>{w('pinApprovesExpense')}</label>
                <input style={s.input} type="password" inputMode="numeric" autoComplete="off" value={approvePin}
                  onChange={e => setApprovePin(e.target.value.replace(/\D/g, '').slice(0, 8))} data-testid="expense-pin" />
              </>
            )}

            {error && <p style={s.error}>{error}</p>}

            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={onClose} disabled={loading}>{w('cancel')}</button>
              <button style={s.primaryBtn} onClick={handleExpense} disabled={loading}>
                {loading && <span className="spin-dot" aria-hidden />}
                {loading ? w('saving') : w('record')}
              </button>
            </div>
          </>
        )}

        {mode === 'expense' && expDone && (
          <>
            <div style={s.iconRow}><span style={s.icon}>✅</span></div>
            <h2 style={s.title}>{w('expenseRecorded')}</h2>
            <p style={s.subtitle}>{expDone.approvedBy ? w('expenseDoneBy', { what: expDone.description, amount: fmt(expDone.amount, currency), name: expDone.approvedBy })
              : w('expenseDone', { what: expDone.description, amount: fmt(expDone.amount, currency) })}</p>
            <div style={s.actions}>
              <button style={s.cancelBtn} onClick={anotherExpense}>{w('recordAnother')}</button>
              <button style={s.primaryBtn} onClick={onClose}>{w('close')}</button>
            </div>
          </>
        )}

        {/* ── FLOAT DONE ─────────────────────────────────────── */}
        {mode === 'float' && floatDone && (
          <>
            <div style={s.iconRow}><span style={s.icon}>✅</span></div>
            <h2 style={s.title}>{w('recorded')}</h2>
            <p style={s.subtitle}>{w('movementSaved')}</p>
            <button style={{ ...s.primaryBtn, width: '100%', marginTop: 8 }} onClick={onClose}>
              {w('close')}
            </button>
          </>
        )}

      </div>
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60,
    padding: 12,
  },
  modal: {
    background: '#1e293b', border: '1px solid #334155', borderRadius: 16,
    padding: '28px 28px 24px', width: 340, maxWidth: '92vw',
    maxHeight: '90dvh', overflowY: 'auto',
    boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
  },
  iconRow: { textAlign: 'center', marginBottom: 10 },
  icon:    { fontSize: 36 },
  title:   { margin: '0 0 6px', fontSize: 20, fontWeight: 700, color: '#f1f5f9', textAlign: 'center' },
  subtitle:{ margin: '0 0 20px', fontSize: 13, color: '#94a3b8', textAlign: 'center', lineHeight: 1.5 },
  label:   { display: 'block', fontSize: 12, fontWeight: 600, color: '#64748b', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.4px' },
  input: {
    width: '100%', padding: '11px 13px', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 8, color: '#f1f5f9', fontSize: 15, marginBottom: 14,
    boxSizing: 'border-box', outline: 'none',
  },
  textarea: {
    width: '100%', padding: '10px 13px', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 8, color: '#f1f5f9', fontSize: 13, marginBottom: 14, resize: 'none',
    boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit',
  },
  error:  { margin: '0 0 12px', fontSize: 13, color: '#fca5a5', textAlign: 'center' },
  actions:{ display: 'flex', gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1, padding: '11px 0', background: '#334155', border: 'none',
    borderRadius: 10, color: '#94a3b8', fontWeight: 600, fontSize: 14, cursor: 'pointer',
  },
  primaryBtn: {
    flex: 1, padding: '11px 0', background: 'rgb(var(--act-strong, 59 130 246))', border: 'none',
    borderRadius: 10, color: 'rgb(var(--act-on, 255 255 255))', fontWeight: 700, fontSize: 14, cursor: 'pointer',
  },
  toggle: { display: 'flex', gap: 8, marginBottom: 16 },
  toggleBtn: {
    flex: 1, padding: '10px 0', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 8, color: '#64748b', fontWeight: 600, fontSize: 13, cursor: 'pointer',
  },
  toggleActive: {
    background: 'rgb(var(--act-fill, 59 130 246) / 0.15)', border: '1px solid rgb(var(--act-fill, 59 130 246))', color: '#93c5fd',
  },
  summaryBox: {
    background: '#0f172a', border: '1px solid #334155', borderRadius: 10,
    padding: '14px 16px', margin: '0 0 4px',
  },
  summaryRow: { display: 'flex', justifyContent: 'space-between', padding: '5px 0' },
  summaryLabel: { fontSize: 13, color: '#94a3b8' },
  summaryValue: { fontSize: 13, color: '#f1f5f9' },
  summaryDivider: { borderTop: '1px solid #334155', margin: '8px 0' },
};
