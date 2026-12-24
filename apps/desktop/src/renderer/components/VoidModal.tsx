/**
 * VoidModal — reversing a sale, in either of the two ways that exist.
 *
 *   VOID    "this should not have happened" — within the owner's void window (default 30 minutes), the order
 *           leaves the sales figures entirely.
 *   REFUND  "it happened, the money is going back" — any time, the sale stands
 *           and the reversal is recorded against it (audit M3).
 *
 * One modal because it is one decision from the cashier's side, and because the
 * real workflow is discovering the void window has closed. A sale older than 30
 * minutes opens straight into refund mode rather than offering a button that
 * will certainly fail — the previous behaviour was to let them fill in a reason,
 * enter a PIN, and only then be told no.
 *
 * Both require a reason. Both require a manager's authorisation (A355: their own PIN) once money has
 * changed hands. The server enforces all of it; this collects it.
 *
 * 0.6.30 (A336 stage 3): the window is the owner's (Settings; `windowMin`). When the till cannot reach the cloud it
 * does the void or refund itself by the owner's offline rules and sends it to the cloud later — this says so.
 */

import { useState } from 'react';
import { posApi } from '../lib/posApi';
import { ageMinutes, VOID_WINDOW_MIN, reverseErrorMessage, isWindowClosed, type ReverseRights } from '../lib/voidRefund';
import { useWords } from '@zaptill/ui/i18n';
import { ORDER_WORDS } from '@zaptill/core/words/orders';

interface Order {
  id: string;
  order_number: string;
  total: number;
  created_at: string;
  payments?: { method: string; amount: number }[];
}

interface Props {
  order: Order;
  currency: string;
  /** 0.6.30: the owner's void window in minutes (default 30). */
  windowMin?: number;
  /** A490: what this person may do (sales.void / sales.refund). Absent: both, as before. */
  rights?: ReverseRights;
  onSuccess: () => void;
  onClose: () => void;
}

const VOID_REASONS = [
  'Customer changed mind',
  'Wrong items ordered',
  'Duplicate order',
  'Test order',
  'Other',
];

// Deliberately different from the void list. A refund happens after the customer
// has had the food, so the reasons are about what went wrong with it — and the
// reason lands in the audit trail, where "customer changed mind" an hour later
// tells nobody anything.
const REFUND_REASONS = [
  'Item returned',
  'Wrong order given',
  'Quality complaint',
  'Charged twice',
  'Order not delivered',
  'Other',
];

/** The reasons are recorded in English (the audit trail and the reports read them); the screen says them in its own words. */
const REASON_KEY: Record<string, keyof typeof ORDER_WORDS.en> = {
  'Customer changed mind': 'vr_changedMind', 'Wrong items ordered': 'vr_wrongItems', 'Duplicate order': 'vr_duplicate', 'Test order': 'vr_test',
  'Item returned': 'rr_returned', 'Wrong order given': 'rr_wrongOrder', 'Quality complaint': 'rr_quality', 'Charged twice': 'rr_twice',
  'Order not delivered': 'rr_notDelivered', Other: 'other',
};

export default function VoidModal({ order, currency, windowMin = VOID_WINDOW_MIN, rights = { void: true, refund: true }, onSuccess, onClose }: Props) {
  const w = useWords(ORDER_WORDS);
  const isPaid    = (order.payments ?? []).length > 0;
  const ageMin    = ageMinutes(order);
  // A490: without sales.void the void side is closed as if the window had (and without sales.refund, the refund side).
  const isExpired = ageMin > windowMin || !rights.void;
  const wh = Math.floor(windowMin / 60), wm = windowMin % 60;
  const windowText = [wh ? w('hours', { count: wh }) : '', wm || !wh ? w('minutes', { count: wm }) : ''].filter(Boolean).join(' ');

  // Past the window, void is not an option the server will honour — open in the
  // mode that can actually succeed.
  const [mode, setMode] = useState<'void' | 'refund'>(isExpired ? 'refund' : 'void');
  const isRefund = mode === 'refund';

  const [reason,      setReason]      = useState('');
  const [customReason,setCustomReason]= useState('');
  const [pin,         setPin]         = useState('');
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState('');
  // 0.6.30: done on the till while offline — say so before closing (it reaches the cloud when the till reconnects).
  const [offlineDone, setOfflineDone] = useState<string | null>(null);

  const finalReason = reason === 'Other' ? customReason : reason;

  const fmt = (n: number) =>
    `${currency} ${Number(n).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleVoid = async () => {
    if (!finalReason.trim()) { setError(w('reasonRequired')); return; }
    // A refund always moves money, so it always needs authorising — unlike a
    // void, which can be free on an unpaid order.
    if ((isPaid || isRefund) && !pin.trim()) {
      setError(isRefund ? w('pinToRefund') : w('pinForPaid'));
      return;
    }
    setLoading(true); setError('');
    try {
      const r = isRefund
        ? await posApi.order.refund(order.id, finalReason.trim(), pin.trim())
        : await posApi.order.void(order.id, finalReason.trim(), isPaid ? pin.trim() : undefined);
      if (r?.offline) {
        setOfflineDone(r.approvedBy
          ? w(isRefund ? 'refundedOfflineBy' : 'voidedOfflineBy', { name: r.approvedBy })
          : w(isRefund ? 'refundedOffline' : 'voidedOffline'));
        return;
      }
      onSuccess();
    } catch (e: any) {
      const msg = e?.message ?? (isRefund ? w('refundFailed') : w('voidFailed'));
      const english = e?.english ?? msg;   // phase 5: `message` is in the screen's language, the English decides
      if (!isRefund && isWindowClosed(english) && rights.refund) {
        // Don't leave them stuck — switch to the thing that will work.
        setMode('refund');
        setError(w('pastWindow', { age: ageMin, window: windowText }));
      } else {
        // A355: the cloud's own words (a wrong PIN, a missing permission, an already-refunded sale) — this used to
        // turn anything mentioning "PIN" into "Invalid supervisor PIN", hiding the real reason.
        const shown = reverseErrorMessage(msg, isRefund ? w('refundFailed') : w('voidFailed'), english);
        setError(shown.message);
        if (shown.clearPin) setPin('');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-4 animate-fade-in"
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-md shadow-2xl max-h-[92vh] overflow-y-auto animate-pop-in">

        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-gray-800">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-white font-semibold text-lg">{isRefund ? w('refundOrder') : w('voidOrder')}</h2>
              <p className="text-gray-400 text-sm mt-0.5">
                {order.order_number} · <span dir="ltr">{fmt(order.total)}</span>
              </p>
            </div>
            <button onClick={onClose} className="text-gray-300 hover:text-white transition-colors text-lg leading-none">✕</button>
          </div>

          {/* Status badges */}
          <div className="flex gap-2 mt-3">
            {isPaid && (
              <span className="text-xs px-2.5 py-1 bg-amber-500/15 text-amber-400 rounded-full font-medium border border-amber-500/20">
                {w('paidNeedsPin')}
              </span>
            )}
            {isExpired && (
              <span className="text-xs px-2.5 py-1 bg-red-500/15 text-red-400 rounded-full font-medium border border-red-500/20">
                {w('pastWindowBadge', { age: ageMin, window: windowText })}
              </span>
            )}
            {!isPaid && !isExpired && (
              <span className="text-xs px-2.5 py-1 bg-green-500/10 text-green-400 rounded-full font-medium border border-green-500/20">
                {w('unpaidAgo', { age: ageMin })}
              </span>
            )}
          </div>

          {/* Void or refund. Void is disabled once the window has closed rather
              than hidden, so the cashier can see WHY it is not available. */}
          <div className="flex gap-2 mt-3">
            <button
              onClick={() => !isExpired && setMode('void')}
              disabled={isExpired}
              title={isExpired ? w('tooOldToVoid', { age: ageMin }) : undefined}
              className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                !isRefund ? 'bg-red-500/15 border-red-500/40 text-red-300'
                          : 'border-gray-700 text-gray-300 hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent'
              }`}>
              {w('voidCancels')}
            </button>
            <button
              onClick={() => rights.refund && setMode('refund')}
              disabled={!rights.refund}
              title={!rights.refund ? w('roleNoRefund') : undefined}
              className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                isRefund ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                         : 'border-gray-700 text-gray-300 hover:bg-gray-800'
              }`}>
              {w('refundMoneyBack')}
            </button>
          </div>

          {isRefund && (
            <p className="text-xs text-gray-300 mt-2">
              {w('refundNote', { amount: fmt(order.total) })}
            </p>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">

          {/* Reason selector */}
          <div>
            <label className="block text-sm text-gray-400 mb-2 font-medium">
              {isRefund ? w('reasonForRefund') : w('reasonForVoid')}
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {(isRefund ? REFUND_REASONS : VOID_REASONS).map(r => (
                <button key={r} onClick={() => setReason(r)}
                  className={`text-start px-3 py-2 rounded-lg text-sm transition-colors border ${
                    reason === r
                      ? (isRefund ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                  : 'bg-red-500/15 border-red-500/40 text-red-300')
                      : 'border-gray-700 text-gray-300 hover:bg-gray-800 hover:border-gray-600'
                  }`}>
                  {w(REASON_KEY[r] ?? 'other')}
                </button>
              ))}
            </div>
          </div>

          {/* Custom reason */}
          {reason === 'Other' && (
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('describeReason')}</label>
              <input
                value={customReason}
                onChange={e => setCustomReason(e.target.value)}
                placeholder={w('enterReason')}
                autoFocus
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-gray-400 focus:outline-none focus:border-red-500/50"
              />
            </div>
          )}

          {/* Manager PIN (A355) — for any paid void, and for every refund. A manager's (or the owner's) own sign-in
              PIN; an override PIN set up before 0.6.18 still works. */}
          {(isPaid || isRefund) && (
            <div>
              <label className="block text-sm text-gray-400 mb-1.5 font-medium">{w('managerPin')}</label>
              <input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={w('managerOrOwnerPin')}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-gray-400 focus:outline-none focus:border-amber-500/50 tracking-widest"
              />
              <p className="text-xs text-gray-400 mt-1">{w('pinRecorded')}</p>
            </div>
          )}

          {offlineDone && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3" data-testid="reverse-offline-done">
              <p className="text-amber-300 text-sm">{offlineDone}</p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        {offlineDone ? (
        <div className="px-6 pb-6 flex gap-3">
          <button onClick={onSuccess}
            className="flex-1 py-2.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-sm font-semibold transition-colors">
            {w('done')}
          </button>
        </div>
        ) : (
        <div className="px-6 pb-6 flex gap-3">
          <button onClick={onClose} disabled={loading}
            className="flex-1 py-2.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-sm font-medium transition-colors disabled:opacity-50">
            {w('cancel')}
          </button>
          <button
            onClick={handleVoid}
            disabled={loading || !finalReason.trim() || ((isPaid || isRefund) && !pin.trim())}
            className={`flex-1 py-2.5 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors ${
              isRefund ? 'bg-amber-600 hover:bg-amber-500' : 'bg-red-600 hover:bg-red-500'
            }`}
          >
            {loading && <span className="btn-spinner" aria-hidden="true" />}{loading
              ? (isRefund ? w('refunding') : w('voiding'))
              : (isRefund ? w('refundAmount', { amount: fmt(order.total) }) : w('confirmVoid'))}
          </button>
        </div>
        )}
      </div>
    </div>
  );
}
