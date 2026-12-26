import { useEffect, useState, useCallback } from 'react';
import { posApi } from '../lib/posApi';
import { useWords } from '@zaptill/ui/i18n';   // multilingual: the desktop Settings sub-panels
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_DESKTOP_PAYMENTS_WORDS } from '@zaptill/core/words/office/setup/desktopPayments';

// Manage custom payment methods from the till (A97) — the same list the dashboard
// edits, per business. Cash / M-Pesa / Card are always available and not shown
// here. Requires a connection (writes go to the server); once saved, the method
// is cached locally and appears as a tender on this till right away. Multilingual: the words are
// office.setup.desktopPayments; the business's own methods keep the names they were given, and main's refusals show as sent.
interface PaymentMethod { id: string; name: string; code: string; is_active: boolean; sort_order: number }

export default function PaymentMethodsPanel({ canEdit = true }: { canEdit?: boolean }) {
  const w = useWords(SETUP_DESKTOP_PAYMENTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      setMethods(await posApi.manage.listPaymentMethods());
      setOffline(false); setError('');
    } catch (e: any) {
      // The server couldn't be reached (or the manage token is offline). Don't
      // dead-end on a useless error — show the methods CACHED on this till so the
      // manager can at least see what's active. Management needs a connection.
      try {
        const local = await posApi.pos.paymentMethods();
        setMethods(local.map((m, i) => ({ id: '', name: m.name, code: m.code, is_active: true, sort_order: i })));
        setOffline(true);
        // A345: an offline sign-in says so in its own words (it is not a connection fault the manager can fix by waiting).
        setError(/signed in while offline/i.test(String(e?.message ?? ''))
          ? `${e.message} ${w('showingActive')}`
          : w('cantReach'));
      } catch {
        setError(e?.message ?? w('couldNotLoad'));
      }
    } finally { setLoading(false); }
  }, [w]);
  useEffect(() => { void load(); }, [load]);

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy('new'); setError('');
    try { await posApi.manage.createPaymentMethod({ name: trimmed, sort_order: methods.length }); setName(''); await load(); }
    catch (e: any) { setError(e?.message ?? w('couldNotAdd')); }
    finally { setBusy(''); }
  };

  const toggle = async (m: PaymentMethod) => {
    setMethods(prev => prev.map(x => x.id === m.id ? { ...x, is_active: !x.is_active } : x));
    try { await posApi.manage.updatePaymentMethod(m.id, { is_active: !m.is_active }); }
    catch (e: any) { setError(e?.message ?? w('couldNotUpdate')); await load(); }
  };

  const remove = async (m: PaymentMethod) => {
    setBusy(m.id);
    try { await posApi.manage.deletePaymentMethod(m.id); await load(); }
    catch (e: any) { setError(e?.message ?? w('couldNotDelete')); }
    finally { setBusy(''); }
  };

  return (
    <div className="max-w-xl">
      <h2 className="text-lg font-semibold text-white">{w('title')}</h2>
      <p className="text-sm text-gray-400 mt-1">{w('intro')}</p>
      {error && <p className={`text-sm mt-3 ${offline ? "text-amber-400" : "text-red-400"}`}>{error}</p>}

      {canEdit && !offline && (
        <div className="mt-5 flex gap-2">
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void add(); }}
            placeholder={w('example')}
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-action-500"
          />
          <button
            onClick={add}
            disabled={busy === 'new' || !name.trim()}
            className="bg-action-500 hover:bg-action-400 disabled:opacity-40 text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm"
          >
            {busy === 'new' ? w('adding') : c('add')}
          </button>
        </div>
      )}

      <div className="mt-5 space-y-2">
        {loading ? (
          <p className="text-sm text-gray-500">{c('loading')}</p>
        ) : methods.length === 0 ? (
          <div className="border border-gray-800 rounded-lg p-6 text-center text-sm text-gray-500">
            {w('noCustom')}
          </div>
        ) : methods.map(m => (
          <div key={m.id || m.code} className="flex items-center gap-3 border border-gray-800 rounded-lg px-4 py-3">
            <span className={`flex-1 text-sm ${m.is_active ? 'text-white' : 'text-gray-500 line-through'}`}>{m.name}</span>
            <span className="text-xs text-gray-600 font-mono" dir="ltr">{m.code}</span>
            {canEdit && !offline && (
              <>
                <button
                  onClick={() => toggle(m)}
                  className={`text-xs rounded-lg px-2.5 py-1 border transition-colors ${
                    m.is_active ? 'text-action-400 border-action-500/30 hover:border-action-500/60'
                                : 'text-gray-400 border-gray-600 hover:border-gray-400'}`}
                >
                  {m.is_active ? c('active') : c('inactive')}
                </button>
                <button
                  onClick={() => remove(m)}
                  disabled={busy === m.id}
                  className="text-xs text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-500/60 rounded-lg px-2.5 py-1 disabled:opacity-40"
                >
                  {c('delete')}
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
