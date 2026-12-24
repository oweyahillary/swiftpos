import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import type { PosApi } from '../../context/POSAuthContext';   // A502
import {
  parseReversalRules, defaultReversalRules, type ReversalRules,
  MIN_VOID_WINDOW_MINUTES, MAX_VOID_WINDOW_MINUTES, MAX_FREE_DELIVERY_OVER,
} from '@zaptill/core/reversalRules';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_VOID_REFUND_WORDS } from '@zaptill/core/words/office/setup/voidRefundRules';

// Settings › Business › Voids & refunds — 0.6.30 (A336 stage 3). The owner's rules (lib/reversalRules.ts):
//   • the void window — how long after a sale a manager may still void it (default 30 minutes; the owner always may);
//   • which payment methods a till may refund while it cannot reach the cloud (default cash);
//   • whether, offline, a till may also reverse the web sales on its drawer (default: its own sales only).
//   • 0.6.33: whether the cashier may mark a delivery FREE (the shop pays the rider; the customer pays no fee).
// The same are on the till (Manager → Settings, signed in as the owner). Only the owner can change them — the
// cloud refuses anyone else (routes/business.ts).

interface PaymentMethod { code: string; name: string; is_active?: boolean }

const BUILT_IN: Array<{ code: string; name: string }> = [
  { code: 'cash', name: 'Cash' },
  { code: 'mpesa', name: 'M-Pesa' },
  { code: 'card', name: 'Card' },
  { code: 'credit', name: 'Credit (customer account)' },
];

/** A502: the manager portal passes the signed-in person's session (posApi) — for someone given settings.reversals. */
export default function VoidRefundRulesTab({ client = api }: { client?: PosApi } = {}) {
  usePageLanguage();
  const w = useWords(SETUP_VOID_REFUND_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A built-in method's name in the page's language (the code is the identity; a business's own method keeps its name).
  const methodName = (m: { code: string; name: string }) =>
    (m.code === 'cash' || m.code === 'card' || m.code === 'credit') ? w(`method_${m.code}`) : m.name;
  // windowLabel (core) in words: "30 minutes", "1 hour", "1 hour 30 minutes".
  const windowWords = (mins: number) => {
    const h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return w('minutes', { count: m });
    if (!m) return w('hours', { count: h });
    return w('hoursMinutes', { hours: w('hours', { count: h }), minutes: w('minutes', { count: m }) });
  };
  const [rules, setRules]     = useState<ReversalRules>(defaultReversalRules());
  const [methods, setMethods] = useState(BUILT_IN);
  const [windowText, setWindowText] = useState(String(defaultReversalRules().voidWindowMinutes));
  const [overText, setOverText] = useState('');   // 0.6.33: free delivery from this bill amount
  const [loading, setLoading] = useState(true);
  const [toast, setToast]     = useState('');

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3500); }

  useEffect(() => {
    let live = true;
    Promise.all([
      client.get<Array<{ key: string; value: unknown }>>('/api/business/settings'),
      client.get<PaymentMethod[]>('/api/payment-methods').catch(() => [] as PaymentMethod[]),
    ]).then(([kv, custom]) => {
      if (!live) return;
      const r = parseReversalRules(kv ?? []);
      setRules(r);
      setWindowText(String(r.voidWindowMinutes));
      setOverText(r.freeDeliveryOver ? String(r.freeDeliveryOver) : '');
      const extra = (custom ?? [])
        .filter((m) => m?.code && m.is_active !== false && !BUILT_IN.some((b) => b.code === m.code))
        .map((m) => ({ code: String(m.code).toLowerCase(), name: m.name }));
      setMethods([...BUILT_IN, ...extra]);
    }).catch(() => { if (live) showToast(w('couldNotLoad')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  async function save(key: string, value: unknown, next: ReversalRules) {
    const before = rules;
    setRules(next);
    try {
      await client.post('/api/business/settings', { key, value });
      showToast(c('saved'));
    } catch (e) {
      setRules(before);
      showToast(e instanceof Error ? e.message : c('couldNotSave'));
    }
  }

  function saveWindow() {
    const n = Number(windowText);
    if (!Number.isInteger(n) || n < MIN_VOID_WINDOW_MINUTES || n > MAX_VOID_WINDOW_MINUTES) {
      showToast(w('wholeMinutes', { min: MIN_VOID_WINDOW_MINUTES, max: MAX_VOID_WINDOW_MINUTES }));
      setWindowText(String(rules.voidWindowMinutes));
      return;
    }
    if (n === rules.voidWindowMinutes) return;
    void save('void_window_minutes', n, { ...rules, voidWindowMinutes: n });
  }

  function toggleMethod(code: string) {
    const on = rules.offlineRefundMethods.includes(code);
    const list = on ? rules.offlineRefundMethods.filter((m) => m !== code) : [...rules.offlineRefundMethods, code];
    void save('offline_refund_methods', list, { ...rules, offlineRefundMethods: list });
  }

  if (loading) return <div className="p-4 sm:p-6 text-gray-500 text-sm">{c('loading')}</div>;

  const web = rules.offlineReverseWebSales;
  const free = rules.freeDeliveryAllowed;   // 0.6.33
  function saveOver() {   // 0.6.33: empty = off
    const t = overText.trim();
    const n = t === '' ? 0 : Number(t);
    if (!Number.isFinite(n) || n < 0 || n > MAX_FREE_DELIVERY_OVER) {
      showToast(w('amountUpTo', { max: MAX_FREE_DELIVERY_OVER.toLocaleString() }));
      setOverText(rules.freeDeliveryOver ? String(rules.freeDeliveryOver) : '');
      return;
    }
    if ((n || null) === rules.freeDeliveryOver) return;
    void save('delivery_free_over', n, { ...rules, freeDeliveryOver: n || null });
  }

  return (
    <div className="p-4 sm:p-6 max-w-2xl space-y-8" data-testid="void-refund-rules">
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-gray-800 border border-gray-700 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">{toast}</div>
      )}

      <p className="text-sm text-gray-400">
        {w('intro')}
      </p>

      {/* ── Void window ── */}
      <section>
        <h3 className="text-white font-semibold">{w('voidWindow')}</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">
          {w('voidWindowHelp')}
        </p>
        <div className="flex items-center gap-3">
          <input
            type="number" inputMode="numeric" min={MIN_VOID_WINDOW_MINUTES} max={MAX_VOID_WINDOW_MINUTES}
            value={windowText}
            onChange={(e) => setWindowText(e.target.value.replace(/\D/g, '').slice(0, 4))}
            onBlur={saveWindow}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className="w-28 bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift"
            data-testid="void-window-minutes"
          />
          <span className="text-sm text-gray-400">{w('minutesNow', { window: windowWords(rules.voidWindowMinutes) })}</span>
        </div>
      </section>

      <div className="border-t border-gray-800" />

      {/* ── Offline refunds ── */}
      <section>
        <h3 className="text-white font-semibold">{w('offlineRefunds')}</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">
          {w('offlineRefundsHelp')}
        </p>
        <div className="grid gap-2">
          {methods.map((m) => {
            const on = rules.offlineRefundMethods.includes(m.code);
            return (
              <label key={m.code} className="flex items-center gap-3 text-sm text-gray-200 cursor-pointer">
                <input type="checkbox" checked={on} onChange={() => toggleMethod(m.code)} className="w-4 h-4"
                  data-testid={`offline-method-${m.code}`} />
                {methodName(m)}
              </label>
            );
          })}
        </div>
        {rules.offlineRefundMethods.length === 0 && (
          <p className="text-xs text-amber-400 mt-2">{w('nothingTicked')}</p>
        )}
      </section>

      <div className="border-t border-gray-800" />

      {/* ── Offline scope ── */}
      <section>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-white font-semibold">{w('offlineWeb')}</h3>
            <p className="text-gray-500 text-sm mt-0.5">
              {w('offlineWebHelp')}
            </p>
          </div>
          <button
            onClick={() => void save('offline_reverse_web_sales', !web, { ...rules, offlineReverseWebSales: !web })}
            className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${web ? 'bg-swift-strong' : 'bg-gray-700'}`}
            aria-pressed={web}
            data-testid="offline-web-sales"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${web ? 'start-5' : 'start-0.5'}`} />
          </button>
        </div>
      </section>

      <div className="border-t border-gray-800" />

      {/* ── 0.6.33: free delivery (owner, 2026-10-02) ── */}
      <section>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-white font-semibold">{w('freeDelivery')}</h3>
            <p className="text-gray-500 text-sm mt-0.5">
              {w('freeDeliveryHelp1')} <b>{w('freeDeliveryName')}</b> {w('freeDeliveryHelp2')}
            </p>
          </div>
          <button
            onClick={() => void save('delivery_free_allowed', !free, { ...rules, freeDeliveryAllowed: !free })}
            className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${free ? 'bg-swift-strong' : 'bg-gray-700'}`}
            aria-pressed={free}
            data-testid="free-delivery"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${free ? 'start-5' : 'start-0.5'}`} />
          </button>
        </div>
        {/* 0.6.33: automatic free delivery from a bill amount. */}
        <div className="mt-5">
          <h3 className="text-white font-semibold">{w('freeOver')}</h3>
          <p className="text-gray-500 text-sm mt-0.5 mb-3">
            {w('freeOverHelp')}
          </p>
          <input
            type="number" inputMode="decimal" min={0} value={overText} placeholder={w('none')}
            onChange={(e) => setOverText(e.target.value)}
            onBlur={saveOver}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className="w-40 bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift"
            data-testid="free-delivery-over"
          />
        </div>
      </section>
    </div>
  );
}
