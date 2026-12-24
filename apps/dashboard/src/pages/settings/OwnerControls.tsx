/**
 * OwnerControls — A491: business options that were the admin portal's, now the owner's (Settings › Business).
 *
 *   POS options   (settings.pos)      — delivery fee and rider, eat now pay later, pay before kitchen, sign-in codes;
 *                                       loyalty on / off and its earn rate.
 *   (Till updates are NOT here — A493: ZapTill approves a client's till version in the admin portal, never the client.)
 *   Payments      (settings.payments) — the business-wide list of payment methods (BusinessPaymentMethods, shown on
 *                                       the Payments tab above the business's own methods; branches override it).
 *
 * API (cloud, routes/controls.ts): GET /api/controls → { pos?, loyalty?, payments? } — each section only with
 * its key; PUT /api/controls/pos/:key {enabled}; PUT /api/controls/loyalty {enabled?, earn_rate?}.
 * The business-wide payment methods save through POST /api/business/settings
 * (payment_methods_enabled). The owner holds every key; a section the cloud does not send is not shown.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { usePermissions } from '../../context/PermissionsContext';   // A550
import { POS_FEATURES } from '@zaptill/core/posFeatures';
import { PAYMENT_METHODS_ENABLED_KEY, enabledSettingValue } from '@zaptill/core/paymentCatalogue';
import { OUT_OF_STOCK_MODES, type OutOfStockMode } from '@zaptill/core/stockGate';   // A563
import { dateShort } from '../../lib/format';
import { foodAreas } from '@zaptill/core/businessTerms';   // A573
import BranchPaymentMethods from './BranchPaymentMethods';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import type { WordOf } from '@zaptill/core/words/define';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_POS_OPTIONS_WORDS } from '@zaptill/core/words/office/settings/posOptions';

type OptionWord = WordOf<typeof SETTINGS_POS_OPTIONS_WORDS>;
/** Multilingual phase 4: each switch's words on this screen, by key (posOptionWords stays the English, shared with the
 *  admin portal). */
const OPTION_WORD: Record<PosOptionKey, [OptionWord, OptionWord]> = {
  web_pos: ['webPos', 'webPosNote'], delivery_fee: ['deliveryFee', 'deliveryFeeNote'], pay_later_tabs: ['payLaterTabs', 'payLaterTabsNote'],
  pay_before_kitchen: ['payBeforeKitchen', 'payBeforeKitchenNote'], login_codes: ['loginCodes', 'loginCodesNote'],
  approval_pin: ['approvalPin', 'approvalPinNote'], rooms: ['rooms', 'roomsNote'],
};
const MODE_WORD: Record<OutOfStockMode, [OptionWord, OptionWord]> = {
  sell: ['modeSell', 'modeSellNote'], sold_out: ['modeSoldOut', 'modeSoldOutNote'], hide: ['modeHide', 'modeHideNote'],
};

/** The switches the owner sets here (the admin portal shows them read-only). A594: + approval_pin (was the admin portal's). */
// Owner, 2026-11-04: + rooms (Charge to room only for a business with rooms; any business type — a lodge's shop too).
// Owner, 2026-11-22: web_pos first — the headline online-POS switch (turns the web POS off for the whole business; the
// desktop POS is separate and never affected). web_pos is not a shared POS_FEATURE, so its words are set below.
export const POS_OPTION_KEYS = ['web_pos', 'delivery_fee', 'pay_later_tabs', 'pay_before_kitchen', 'login_codes', 'approval_pin', 'rooms'] as const;
/** A594: only the owner changes these (the cloud refuses anyone else, OWNER_ONLY). Owner, 2026-11-22: + web_pos. */
export const OWNER_ONLY_POS_OPTION_KEYS: readonly PosOptionKey[] = ['login_codes', 'approval_pin', 'web_pos'];
export type PosOptionKey = (typeof POS_OPTION_KEYS)[number];

export interface Controls {
  pos?: Record<PosOptionKey, boolean>;
  loyalty?: { enabled: boolean; earn_rate: number };
  payments?: { enabled: string[] };
  stock?: { when_zero: OutOfStockMode };   // A563
}

/** A573: the switches about orders sent to a kitchen — a restaurant's or café's (lib/businessTerms.ts). */
export const KITCHEN_POS_OPTION_KEYS: readonly PosOptionKey[] = ['pay_later_tabs', 'pay_before_kitchen'];

/**
 * A573: is this switch listed for this business? A kitchen switch only at a restaurant or café — or anywhere it is already
 * ON (a shop that had it turned on keeps the way to turn it off).
 */
export function posOptionShown(key: PosOptionKey, businessType: string | null | undefined, on: boolean): boolean {
  return on || !KITCHEN_POS_OPTION_KEYS.includes(key) || foodAreas(businessType).kitchenOptions;
}

/** The words for a switch — shared/posFeatures.ts (the same the admin portal shows). web_pos is dashboard-only (not a
 *  shared POS_FEATURE, to avoid a core rebuild), so its words live here. */
export function posOptionWords(key: PosOptionKey): { label: string; description: string } {
  if (key === 'web_pos') return {
    label: 'Online (web) POS',
    description: 'Lets staff open and sell on the online POS — the “Open POS” link on this dashboard and in the owner / manager phone app. Turn it off to run on the desktop POS only; the desktop POS is a separate app and is never affected.',
  };
  const f = POS_FEATURES.find((x) => x.key === key);
  return { label: f?.label ?? key, description: f?.description ?? '' };
}

export function useControls() {
  const w = useWords(SETTINGS_POS_OPTIONS_WORDS);
  const [data, setData] = useState<Controls | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await api.get<Controls>('/api/controls')); setError(''); }
    catch (e: any) { setError(e?.message ?? w('couldNotLoad')); }
  }, [w]);
  useEffect(() => { void load(); }, [load]);
  return { data, setData, error, setError, reload: load };
}

function Switch({ on, onClick, label, disabled, testid }: { on: boolean; onClick: () => void; label: string; disabled?: boolean; testid?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} disabled={disabled} data-testid={testid}
      className={`relative w-10 h-6 rounded-full flex-shrink-0 transition-colors disabled:opacity-50 ${on ? 'bg-swift-strong' : 'bg-gray-700'}`}>
      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? 'start-5' : 'start-1'}`} />
    </button>
  );
}

const card = 'rounded-xl border border-gray-800 bg-gray-900';

// ── Open POS on the phone app (per role) ───────────────────────────────────────
// Owner, 2026-11-22: "on the mobile app remove pos on the menu on the owner and other senior management, only the hotel
// manager and cashier should have that option" → a per-role switch. Owner-only. Presentational: it hides the "Open POS"
// shortcut in the Android owner / manager phone app for the roles the owner turns off. It does NOT touch the web browser
// dashboard or the desktop POS, and the POS still checks the Sell permission (GET/PUT /api/controls/phone-pos).

interface PhonePosRole { id: string; name: string; is_owner_role: boolean; sells: boolean; enabled: boolean; }

export function PhonePosRolesCard() {
  const w = useWords(SETTINGS_POS_OPTIONS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [roles, setRoles] = useState<PhonePosRole[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    let live = true;
    api.get<{ roles: PhonePosRole[] }>('/api/controls/phone-pos')
      .then((d) => { if (live) setRoles(d?.roles ?? []); })
      .catch((e: any) => { if (live) setErr(e?.message ?? w('couldNotLoadRoles')); });
    return () => { live = false; };
  }, []);

  const flip = async (id: string) => {
    if (!roles) return;
    const prev = roles;
    const next = roles.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    setRoles(next); setErr(''); setSaved(''); setBusy(true);
    const map = Object.fromEntries(next.map((r) => [r.id, r.enabled]));
    try { await api.put('/api/controls/phone-pos', { map }); setSaved(w('phoneSaved')); }
    catch (e: any) { setErr(e?.message ?? w('couldNotSave')); setRoles(prev); }
    finally { setBusy(false); }
  };

  return (
    <div className={`${card} px-4 py-3`} data-testid="phone-pos-roles">
      <div className="text-sm font-medium text-white">{w('phoneTitle')}</div>
      <div className="mt-0.5 text-xs leading-relaxed text-gray-400">
        {w('phoneNote')}
      </div>
      {!roles && !err && <p className="mt-3 text-sm text-gray-500">{c('loading')}</p>}
      {roles && (
        <div className="mt-3 divide-y divide-gray-800 rounded-lg border border-gray-800">
          {roles.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-4 px-3 py-2.5">
              <div className="min-w-0">
                <span className="text-sm text-white capitalize">{r.name || w('role')}</span>
                {r.is_owner_role && <span className="ms-2 text-[10px] uppercase tracking-wide rounded border border-gray-600 px-1.5 py-px text-gray-400">{w('owner')}</span>}
                {!r.sells && !r.is_owner_role && <span className="ms-2 text-[11px] text-gray-500">{w('doesNotSell')}</span>}
              </div>
              <Switch on={r.enabled} onClick={() => void flip(r.id)} label={w('phoneFor', { name: r.name })}
                disabled={busy} testid={`phone-pos-${r.id}`} />
            </div>
          ))}
        </div>
      )}
      {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
      {saved && <p className="mt-2 text-xs text-gray-400">{saved}</p>}
    </div>
  );
}

// ── POS options ───────────────────────────────────────────────────────────────

export function PosOptionsTab() {
  usePageLanguage();
  const ow = useWords(SETTINGS_POS_OPTIONS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { business } = useBusiness();
  const { isOwner } = usePermissions();   // A550: sign-in codes are the owner's alone (the cloud refuses anyone else)
  const currency = (business as { currency?: string } | null)?.currency || 'KES';
  const { data, setData, error, setError, reload } = useControls();
  const [busy, setBusy] = useState<string | null>(null);
  const [rate, setRate] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { if (data?.loyalty) setRate(String(data.loyalty.earn_rate ?? 1)); }, [data?.loyalty?.earn_rate]);   // eslint-disable-line react-hooks/exhaustive-deps

  const flip = async (key: PosOptionKey) => {
    if (!data?.pos) return;
    const next = !data.pos[key];
    setBusy(key); setError(''); setMsg('');
    setData({ ...data, pos: { ...data.pos, [key]: next } });
    try { await api.put(`/api/controls/pos/${key}`, { enabled: next }); }
    catch (e: any) { setError(e?.message ?? ow('couldNotSave')); await reload(); }
    finally { setBusy(null); }
  };

  // A563: "When an item's stock reaches zero" — one choice of three (PUT /api/controls/stock-zero).
  const saveStockZero = async (mode: OutOfStockMode) => {
    if (!data?.stock || data.stock.when_zero === mode) return;
    setBusy('stock'); setError(''); setMsg('');
    setData({ ...data, stock: { when_zero: mode } });
    try { await api.put('/api/controls/stock-zero', { mode }); }
    catch (e: any) { setError(e?.message ?? ow('couldNotSave')); await reload(); }
    finally { setBusy(null); }
  };

  const saveLoyalty = async (patch: { enabled?: boolean; earn_rate?: number }) => {
    if (!data?.loyalty) return;
    if (patch.earn_rate !== undefined && !(patch.earn_rate > 0 && patch.earn_rate <= 1000)) { setError(ow('earnRateInvalid')); return; }
    setBusy('loyalty'); setError(''); setMsg('');
    setData({ ...data, loyalty: { ...data.loyalty, ...patch } });
    try { await api.put('/api/controls/loyalty', patch); if (patch.earn_rate !== undefined) setMsg(ow('earnRateSaved')); }
    catch (e: any) { setError(e?.message ?? ow('couldNotSave')); await reload(); }
    finally { setBusy(null); }
  };

  return (
    <div className="p-4 sm:p-6 max-w-2xl space-y-4" data-testid="pos-options">
      <div>
        <h2 className="text-lg font-semibold text-white">{ow('title')}</h2>
        <p className="text-sm text-gray-400">{ow('intro')}</p>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!data && !error && <p className="text-sm text-gray-500">{c('loading')}</p>}

      {data?.pos && (
        <div className={`${card} divide-y divide-gray-800`}>
          {POS_OPTION_KEYS.filter((key) => posOptionShown(key, business?.type, !!data.pos![key])).map((key) => {
            const [labelWord, noteWord] = OPTION_WORD[key];
            return (
              <div key={key} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white">{ow(labelWord)}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-gray-400">{ow(noteWord)}</div>
                </div>
                <Switch on={!!data.pos![key]} onClick={() => void flip(key)} label={ow(labelWord)}
                  disabled={busy === key || (OWNER_ONLY_POS_OPTION_KEYS.includes(key) && !isOwner)} testid={`pos-option-${key}`} />
              </div>
            );
          })}
        </div>
      )}

      {/* Owner, 2026-11-22: who sees "Open POS" in the phone app — the owner's alone to set (per role). */}
      {isOwner && <PhonePosRolesCard />}

      {data?.stock && (
        <fieldset className={`${card} px-4 py-3`} data-testid="stock-zero-options" disabled={busy === 'stock'}>
          <legend className="sr-only">{ow('stockZero')}</legend>
          <div className="text-sm font-medium text-white">{ow('stockZero')}</div>
          <div className="mt-0.5 text-xs leading-relaxed text-gray-400">{ow('stockZeroNote')}</div>
          <div className="mt-3 space-y-2">
            {OUT_OF_STOCK_MODES.map((m) => (
              <label key={m.mode} className={`flex items-start gap-3 rounded-lg border px-3 py-2 cursor-pointer ${data.stock!.when_zero === m.mode ? 'border-swift-strong bg-gray-800/60' : 'border-gray-800 hover:border-gray-700'}`}>
                <input type="radio" name="stock-zero" value={m.mode} checked={data.stock!.when_zero === m.mode}
                  onChange={() => void saveStockZero(m.mode)} className="mt-1 accent-current" data-testid={`stock-zero-${m.mode}`} />
                <span className="min-w-0">
                  <span className="block text-sm text-white">{ow(MODE_WORD[m.mode][0])}</span>
                  <span className="block text-xs leading-relaxed text-gray-400">{ow(MODE_WORD[m.mode][1])}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {data?.loyalty && (
        <div className={`${card} px-4 py-3 space-y-3`} data-testid="loyalty-options">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white">{ow('loyalty')}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-gray-400">{ow('loyaltyNote')}</div>
            </div>
            <Switch on={data.loyalty.enabled} onClick={() => void saveLoyalty({ enabled: !data.loyalty!.enabled })} label={ow('loyalty')}
              disabled={busy === 'loyalty'} testid="loyalty-enabled" />
          </div>
          {data.loyalty.enabled && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-gray-400">{ow('earnRate', { currency })}
                <input type="number" min={0} step="0.1" inputMode="decimal" dir="ltr" value={rate} onChange={(e) => setRate(e.target.value)}
                  className="mt-1 block w-28 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-swift focus:outline-none" />
              </label>
              <button type="button" onClick={() => void saveLoyalty({ earn_rate: Number(rate) })}
                disabled={busy === 'loyalty' || Number(rate) === data.loyalty.earn_rate}
                className="rounded-lg bg-swift px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-swift-light disabled:opacity-40">{c('save')}</button>
              {msg && <span className="text-xs text-gray-400">{msg}</span>}
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-gray-500">{ow('rolesNote')}</p>
    </div>
  );
}

// ── Payments: the business-wide list ─────────────────────────────────────────

export function BusinessPaymentMethods() {
  const w = useWords(SETTINGS_POS_OPTIONS_WORDS);
  const { data, setData, error, setError } = useControls();
  const [saved, setSaved] = useState('');
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data?.payments) return null;   // the cloud sends it only with settings.payments
  const save = async (value: string | null) => {
    const v = enabledSettingValue(value);
    if (!v) return;
    setError(''); setSaved('');
    const before = data;
    setData({ ...data, payments: { enabled: JSON.parse(v) } });
    try { await api.post('/api/business/settings', { key: PAYMENT_METHODS_ENABLED_KEY, value: v }); setSaved(w('paymentsSaved')); }
    catch (e: any) { setData(before); setError(e?.message ?? w('couldNotSave')); }
  };
  return (
    <div className={`${card} p-4`}>
      <BranchPaymentMethods scope="business" override={JSON.stringify(data.payments.enabled)} businessDefault={undefined} onSave={(v) => void save(v)} />
      {saved && <p className="mt-2 text-xs text-gray-400">{saved}</p>}
    </div>
  );
}
