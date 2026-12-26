import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import {
  defaultReversalRules, MIN_VOID_WINDOW_MINUTES, MAX_VOID_WINDOW_MINUTES, MAX_FREE_DELIVERY_OVER, type ReversalRules,
} from '@zaptill/core/reversalRules';
import { useWords } from '@zaptill/ui/i18n';   // multilingual: the desktop Settings sub-panels
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_VOID_REFUND_WORDS } from '@zaptill/core/words/office/setup/voidRefundRules';
import { SETUP_DESKTOP_REVERSAL_WORDS } from '@zaptill/core/words/office/setup/desktopReversal';

// 0.6.30 (A336 stage 3) — Manager → Settings → Voids & refunds: the owner's rules (shared/reversalRules.ts).
// Owner, 2026-10-01: "we will let the owner decide the refund method in the managers setting which methods are allow".
// Everyone on the manager screen sees them; only the owner changes them (the cloud refuses anyone else). The same three
// are on the web (Settings › Business › Voids & refunds). 0.6.33: and the owner's free-delivery switch.
// The built-in methods' names are said from office.setup.voidRefund (method_<code>; M-Pesa is a brand); the business's own
// methods keep the names they were given.
const BUILT_IN = [
  { code: 'cash', name: 'Cash' },
  { code: 'mpesa', name: 'M-Pesa' },
  { code: 'card', name: 'Card' },
  { code: 'credit', name: 'Credit (customer account)' },
];
const METHOD_KEY = { cash: 'method_cash', card: 'method_card', credit: 'method_credit' } as const;

export default function ReversalRulesPanel({ isOwner }: { isOwner: boolean }) {
  const w = useWords(SETUP_DESKTOP_REVERSAL_WORDS);
  const v = useWords(SETUP_VOID_REFUND_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const methodName = (m: { code: string; name: string }) =>
    (m.code in METHOD_KEY ? v(METHOD_KEY[m.code as keyof typeof METHOD_KEY]) : m.name);
  // The void window in words (core's windowLabel, said): "1 hour 30 minutes".
  const windowWords = (mins: number) => {
    const h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return v('minutes', { count: m });
    if (!m) return v('hours', { count: h });
    return v('hoursMinutes', { hours: v('hours', { count: h }), minutes: v('minutes', { count: m }) });
  };
  const [rules, setRules] = useState<ReversalRules>(defaultReversalRules());
  const [methods, setMethods] = useState(BUILT_IN);
  const [windowText, setWindowText] = useState(String(defaultReversalRules().voidWindowMinutes));
  const [overText, setOverText] = useState('');   // 0.6.33
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    posApi.pos.reversalRules().then((r) => {
      setRules(r); setWindowText(String(r.voidWindowMinutes)); setOverText(r.freeDeliveryOver ? String(r.freeDeliveryOver) : '');
    }).catch(() => {});
    posApi.pos.paymentMethods().then((list) => {
      const extra = (list ?? []).filter((m) => m?.code && !BUILT_IN.some((b) => b.code === m.code))
        .map((m) => ({ code: String(m.code).toLowerCase(), name: m.name }));
      setMethods([...BUILT_IN, ...extra]);
    }).catch(() => {});
  }, []);

  const save = async (key: string, value: unknown, next: ReversalRules) => {
    if (!isOwner) return;
    const before = rules;
    setRules(next); setBusy(true); setError(''); setSaved(false);
    try {
      await posApi.manage.setReversalRule(key, value);
      setSaved(true); setTimeout(() => setSaved(false), 1500);
    } catch (e: any) {
      setRules(before);
      if (key === 'void_window_minutes') setWindowText(String(before.voidWindowMinutes));
      setError(e?.message ?? w('couldNotSave'));
    } finally { setBusy(false); }
  };

  const saveWindow = () => {
    const n = Number(windowText);
    if (!Number.isInteger(n) || n < MIN_VOID_WINDOW_MINUTES || n > MAX_VOID_WINDOW_MINUTES) {
      setError(w('wholeMinutes', { min: MIN_VOID_WINDOW_MINUTES, max: MAX_VOID_WINDOW_MINUTES }));
      setWindowText(String(rules.voidWindowMinutes));
      return;
    }
    if (n !== rules.voidWindowMinutes) void save('void_window_minutes', n, { ...rules, voidWindowMinutes: n });
  };

  const toggleMethod = (code: string) => {
    const list = rules.offlineRefundMethods.includes(code)
      ? rules.offlineRefundMethods.filter((m) => m !== code) : [...rules.offlineRefundMethods, code];
    void save('offline_refund_methods', list, { ...rules, offlineRefundMethods: list });
  };

  const web = rules.offlineReverseWebSales;
  const free = rules.freeDeliveryAllowed;   // 0.6.33
  const saveOver = () => {   // 0.6.33: free delivery from this bill amount; empty = off
    const t = overText.trim();
    const n = t === '' ? 0 : Number(t);
    if (!Number.isFinite(n) || n < 0 || n > MAX_FREE_DELIVERY_OVER) {
      setError(w('amountUpTo', { max: MAX_FREE_DELIVERY_OVER.toLocaleString('en-US') }));
      setOverText(rules.freeDeliveryOver ? String(rules.freeDeliveryOver) : '');
      return;
    }
    if ((n || null) !== rules.freeDeliveryOver) void save('delivery_free_over', n, { ...rules, freeDeliveryOver: n || null });
  };
  const locked = !isOwner || busy;

  return (
    <div className="space-y-5" data-testid="reversal-rules">
      <div>
        <h3 className="text-white text-sm font-semibold">{w('title')}</h3>
        <p className="text-xs text-gray-400 mt-1">
          {w('intro')} {isOwner ? w('yours') : w('ownerOnly')}
        </p>
      </div>

      <div className="border border-gray-800 rounded-xl p-4">
        <p className="text-white text-sm font-medium">{w('voidWindow')}</p>
        <p className="text-xs text-gray-400 mt-1">{w('voidWindowHelp')}</p>
        <div className="flex items-center gap-3 mt-3">
          <input
            type="number" inputMode="numeric" min={MIN_VOID_WINDOW_MINUTES} max={MAX_VOID_WINDOW_MINUTES}
            value={windowText} disabled={locked}
            onChange={(e) => setWindowText(e.target.value.replace(/\D/g, '').slice(0, 4))}
            onBlur={saveWindow}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            dir="ltr" className="w-24 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm disabled:opacity-50"
            data-testid="till-void-window"
          />
          <span className="text-xs text-gray-400">{w('minutesNow', { window: windowWords(rules.voidWindowMinutes) })}</span>
        </div>
      </div>

      <div className="border border-gray-800 rounded-xl p-4">
        <p className="text-white text-sm font-medium">{w('offlineRefunds')}</p>
        <p className="text-xs text-gray-400 mt-1">{w('offlineRefundsHelp')}</p>
        <div className="grid gap-2 mt-3">
          {methods.map((m) => (
            <label key={m.code} className="flex items-center gap-3 text-sm text-gray-200">
              <input type="checkbox" className="w-4 h-4" disabled={locked}
                checked={rules.offlineRefundMethods.includes(m.code)} onChange={() => toggleMethod(m.code)} />
              {methodName(m)}
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 border border-gray-800 rounded-xl p-4">
        <div className="flex-1">
          <p className="text-white text-sm font-medium">{w('offlineWeb')}</p>
          <p className="text-xs text-gray-400 mt-1">{w('offlineWebHelp')}</p>
        </div>
        <button
          onClick={() => void save('offline_reverse_web_sales', !web, { ...rules, offlineReverseWebSales: !web })}
          disabled={locked} role="switch" aria-checked={web}
          className={`shrink-0 w-12 h-7 rounded-full transition-colors relative disabled:opacity-40 ${web ? 'bg-action-500' : 'bg-gray-700'}`}
        >
          <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${web ? 'start-6' : 'start-1'}`} />
        </button>
      </div>

      {/* 0.6.33: free delivery (owner, 2026-10-02) — with the client's delivery-fee switch, the cashier may tick Free
          delivery: the fee is still entered and paid to the rider from the drawer; the customer pays none of it. */}
      <div className="flex items-start justify-between gap-4 border border-gray-800 rounded-xl p-4" data-testid="free-delivery-rule">
        <div className="flex-1">
          <p className="text-white text-sm font-medium">{w('freeDelivery')}</p>
          <p className="text-xs text-gray-400 mt-1">{w('freeDeliveryHelp')}</p>
        </div>
        <button
          onClick={() => void save('delivery_free_allowed', !free, { ...rules, freeDeliveryAllowed: !free })}
          disabled={locked} role="switch" aria-checked={free} data-testid="till-free-delivery"
          className={`shrink-0 w-12 h-7 rounded-full transition-colors relative disabled:opacity-40 ${free ? 'bg-action-500' : 'bg-gray-700'}`}
        >
          <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${free ? 'start-6' : 'start-1'}`} />
        </button>
      </div>

      {/* 0.6.33: free delivery above an amount — automatic, the shop pays the rider. */}
      <div className="border border-gray-800 rounded-xl p-4">
        <p className="text-white text-sm font-medium">{w('freeOver')}</p>
        <p className="text-xs text-gray-400 mt-1">{w('freeOverHelp')}</p>
        <input
          type="number" inputMode="decimal" min={0} value={overText} disabled={locked} placeholder={w('none')} dir="ltr"
          onChange={(e) => setOverText(e.target.value)}
          onBlur={saveOver}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="mt-3 w-32 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm disabled:opacity-50"
          data-testid="till-free-over"
        />
      </div>

      <div className="h-4">
        {error && <span className="text-xs text-red-400">{error}</span>}
        {saved && !error && <span className="text-xs text-gray-300">{c('saved')}</span>}
      </div>
    </div>
  );
}
