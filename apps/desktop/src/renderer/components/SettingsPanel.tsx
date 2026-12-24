import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import PaymentMethodsPanel from './PaymentMethodsPanel';
import BranchPaymentMethodsPanel from './BranchPaymentMethodsPanel';   // A429
import ReversalRulesPanel from './ReversalRulesPanel';
import MpesaPanel from './MpesaPanel';   // A492
import CategoryLayoutPanel from './CategoryLayoutPanel';   // 8n
import OnscreenKeyboardPanel from './OnscreenKeyboardPanel';   // owner 2026-11-09
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_DESKTOP_SETTINGS_WORDS } from '@zaptill/core/words/office/setup/desktopSettings';

// The till's Settings screen (A104) — business-wide options plus the payment
// methods manager moved in here. 24-hour operation controls whether an unclosed
// prior day hard-locks the till at rollover or gets a short grace window first.
// A490: each panel by its own key — 24-hour operation and what a cashier's History shows are the business's settings
// (settings.business); the payment methods settings.payments; the void / refund rules stay the owner's. 8n: how the
// branch's POS shows its categories — settings.pos_layout or settings.branches (@zaptill/core/categoryLayout).
export default function SettingsPanel({ canBusiness = false, canPayments = false, canMpesa = false, canPosLayout = false, isOwner = false }:
  { canBusiness?: boolean; canPayments?: boolean; canMpesa?: boolean; canPosLayout?: boolean; isOwner?: boolean }) {
  usePageLanguage();
  const w = useWords(SETUP_DESKTOP_SETTINGS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const canEdit = canBusiness;
  const [continuous, setContinuous] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    posApi.manage.getContinuousOperation()
      .then(r => setContinuous(!!r?.enabled))
      .catch(() => setContinuous(false));
  }, []);

  const toggle = async () => {
    if (!canEdit || continuous === null) return;
    const next = !continuous;
    setContinuous(next); setBusy(true); setError(''); setSaved(false);
    try {
      await posApi.manage.setContinuousOperation(next);
      setSaved(true); setTimeout(() => setSaved(false), 1500);
    } catch (e: any) {
      setContinuous(!next);                       // roll back the optimistic flip
      setError(e?.message ?? w('couldNotSave'));
    } finally { setBusy(false); }
  };

  return (
    <div className="max-w-xl space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('title')}</h2>
        <p className="text-sm text-gray-400 mt-1">{w('intro')}</p>
      </div>

      {/* 24-hour operation */}
      {canBusiness && <section>
        <div className="flex items-start justify-between gap-4 border border-gray-800 rounded-xl p-4">
          <div className="flex-1">
            <p className="text-white text-sm font-medium">{w('continuous')}</p>
            <p className="text-xs text-gray-400 mt-1">{w('continuousHelp')}</p>
          </div>
          <button
            onClick={toggle}
            disabled={!canEdit || busy || continuous === null}
            role="switch"
            aria-checked={continuous === true}
            className={`shrink-0 w-12 h-7 rounded-full transition-colors relative disabled:opacity-40 ${
              continuous ? 'bg-action-500' : 'bg-gray-700'
            }`}
          >
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${
              continuous ? 'start-6' : 'start-1'
            }`} />
          </button>
        </div>
        <div className="h-4 mt-1">
          {error && <span className="text-xs text-red-400">{error}</span>}
          {saved && !error && <span className="text-xs text-emerald-400">{c('saved')}</span>}
        </div>
      </section>}

      {/* 0.6.30: the owner's void window and offline void/refund rules. */}
      <section className="border-t border-gray-800 pt-6">
        <ReversalRulesPanel isOwner={isOwner} />
      </section>

      {/* A627: what cashiers see in History is a per-person right now (sales.history_all_payments), set on Roles and
          permissions in the web dashboard — no till-side picker. */}

      {/* 8n: the categories in the side panel or across the top — this branch's POS (and its web POS). */}
      {canPosLayout && <section className="border-t border-gray-800 pt-6">
        <CategoryLayoutPanel canEdit={canPosLayout} />
      </section>}

      {/* Owner 2026-11-09: ZapTill's own on-screen keyboard on/off for this branch's desktop POS (same keys as the layout). */}
      {canPosLayout && <section className="border-t border-gray-800 pt-6">
        <OnscreenKeyboardPanel canEdit={canPosLayout} />
      </section>}

      {/* A492: the number this branch's customers pay to by M-Pesa — set here by its manager. */}
      {canMpesa && <section className="border-t border-gray-800 pt-6">
        <MpesaPanel />
      </section>}

      {/* A429: the payment methods this branch takes — Kenya's common ones and the delivery apps, each a switch. */}
      {canPayments && <section className="border-t border-gray-800 pt-6">
        <BranchPaymentMethodsPanel canEdit={canPayments} />
      </section>}

      {/* Payment methods, moved here from its own tab. */}
      {canPayments && <section className="border-t border-gray-800 pt-6">
        <PaymentMethodsPanel canEdit={canPayments} />
      </section>}
    </div>
  );
}
