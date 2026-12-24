import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import ConfirmModal, { useConfirm } from '../components/ConfirmModal';
import { BusinessPaymentMethods } from './settings/OwnerControls';   // A490: the business-wide list
import { BusinessPlatformPrices } from './settings/PlatformPrices';   // A619
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_PAYMENT_METHODS_WORDS } from '@zaptill/core/words/office/setup/paymentMethods';

// Custom payment methods, per business (register A95 / #4). The built-in tenders
// (Cash, M-Pesa, Card) are always available at the POS and are not listed here —
// this screen manages the EXTRA ones a business accepts (Coop Card, Airtel Money,
// a house account). All are non-cash for shift reconciliation.
interface PaymentMethod {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
  sort_order: number;
}

export default function PaymentMethodsPage() {
  usePageLanguage();
  const w = useWords(SETUP_PAYMENT_METHODS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const fetchMethods = useCallback(async () => {
    try {
      setMethods(await api.get<PaymentMethod[]>('/api/payment-methods'));
    } catch (e: any) {
      setError(e?.message ?? w('couldNotLoad'));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void fetchMethods(); }, [fetchMethods]);

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true); setError('');
    try {
      await api.post('/api/payment-methods', { name: trimmed, sort_order: methods.length });
      setName('');
      await fetchMethods();
    } catch (e: any) {
      setError(e?.message ?? w('couldNotAdd'));
    } finally { setSaving(false); }
  };

  const saveEdit = async (m: PaymentMethod) => {
    const trimmed = editName.trim();
    if (!trimmed || trimmed === m.name) { setEditId(null); return; }
    try {
      await api.patch(`/api/payment-methods/${m.id}`, { name: trimmed });
      setEditId(null);
      await fetchMethods();
    } catch (e: any) { setError(e?.message ?? w('couldNotRename')); }
  };

  const toggle = async (m: PaymentMethod) => {
    setMethods(prev => prev.map(x => x.id === m.id ? { ...x, is_active: !x.is_active } : x));
    try {
      await api.patch(`/api/payment-methods/${m.id}`, { is_active: !m.is_active });
    } catch (e: any) {
      setError(e?.message ?? w('couldNotUpdate')); await fetchMethods();
    }
  };

  const remove = (m: PaymentMethod) => {
    showConfirm({
      title: w('deleteTitle', { name: m.name }),
      message: w('deleteMessage'),
      intent: 'destructive',
      confirmLabel: c('delete'),
      onConfirm: async () => {
        await api.delete(`/api/payment-methods/${m.id}`);
        await fetchMethods();
      },
    });
  };

  return (
    <div className="max-w-3xl p-4 sm:p-6 space-y-8">
      {/* A620 (owner, 2026-11-01: "under payment method this is confusing, arrangement is also off"): three sections in
          the order a business sets them — the ways it takes money, its own extra methods, then the delivery platforms'
          prices. The M-Pesa prompt's details moved to Integrations › M-Pesa. */}
      <section>
        <SectionTitle n={1} title={w('waysToPay')} sub={w('waysToPayHint')} />
        <BusinessPaymentMethods />
      </section>

      <section>
        <SectionTitle n={2} title={w('ownMethods')}
          sub={w('ownMethodsHint')} />
      {error && <p className="text-red-400 text-sm mt-3">{error}</p>}

      <div className="flex gap-2">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void add(); }}
          placeholder={w('example')}
          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
        />
        <button
          onClick={add}
          disabled={saving || !name.trim()}
          className="bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm"
        >
          {saving ? w('adding') : c('add')}
        </button>
      </div>

      <div className="mt-6 space-y-2">
        {loading ? (
          <p className="text-sm text-gray-500">{c('loading')}</p>
        ) : methods.length === 0 ? (
          <div className="border border-gray-800 rounded-lg p-6 text-center text-sm text-gray-500">
            {w('noCustom')}
          </div>
        ) : methods.map(m => (
          <div key={m.id} className="flex items-center gap-3 border border-gray-800 rounded-lg px-4 py-3">
            {editId === m.id ? (
              <input
                autoFocus
                value={editName}
                onChange={e => setEditName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void saveEdit(m); if (e.key === 'Escape') setEditId(null); }}
                onBlur={() => void saveEdit(m)}
                className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-white text-sm focus:outline-none focus:border-swift"
              />
            ) : (
              <button
                onClick={() => { setEditId(m.id); setEditName(m.name); }}
                className={`flex-1 text-start text-sm ${m.is_active ? 'text-white' : 'text-gray-500 line-through'}`}
                title={w('rename')}
              >
                {m.name}
              </button>
            )}
            <span className="text-xs text-gray-600 font-mono">{m.code}</span>
            <button
              onClick={() => toggle(m)}
              className={`text-xs rounded-lg px-2.5 py-1 border transition-colors ${
                m.is_active
                  ? 'text-green-400 border-green-500/30 hover:border-green-500/60'
                  : 'text-gray-400 border-gray-600 hover:border-gray-400'
              }`}
            >
              {m.is_active ? c('active') : c('inactive')}
            </button>
            <button
              onClick={() => remove(m)}
              className="text-xs text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-500/60 rounded-lg px-2.5 py-1"
            >
              {c('delete')}
            </button>
          </div>
        ))}
      </div>

      </section>

      <section>
        <SectionTitle n={3} title={w('platforms')} sub={w('platformsHint')} />
        <BusinessPlatformPrices />
      </section>

      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}

/** A620: a numbered section heading on the Payments page. */
function SectionTitle({ n, title, sub }: { n: number; title: string; sub: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold text-white"><span className="text-gray-500 me-2">{n}.</span>{title}</h2>
      <p className="text-sm text-gray-400 mt-1">{sub}</p>
    </div>
  );
}
