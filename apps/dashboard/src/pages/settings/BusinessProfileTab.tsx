import { mpesaFromSettings, mpesaDescribe } from '@zaptill/core/mpesaReceive';   // A492
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { cleanCutoff, cutoffLabel, MAX_CUTOFF_MINUTES } from '@zaptill/core/businessDay';   // 0.6.34
import LanguagesSection from './LanguagesSection';   // multilingual
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import type { WordOf } from '@zaptill/core/words/define';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_PROFILE_WORDS } from '@zaptill/core/words/office/settings/profile';
import { SETTINGS_SECTIONS_WORDS } from '@zaptill/core/words/office/settings/sections';
import { SETTINGS_PERMISSIONS_WORDS } from '@zaptill/core/words/office/settings/permissions';

type ProfileWord = WordOf<typeof SETTINGS_PROFILE_WORDS>;

// Settings › Business › Profile (A134). The one vertical-neutral home for
// company-level settings: editable identity (via PATCH /api/business) plus the
// business-wide receipt header/footer and 24-hour toggle (business_settings).
// Per-branch overrides for franchises are a separate cross-stack feature (A139).

interface BusinessRecord {
  id: string;
  name: string; currency: string; address: string | null;
  phone: string | null; email: string | null;
  tax_pin: string | null; vat_rate: number | null; ctl_rate: number | null; logo_url: string | null;
}

const IDENTITY_FIELDS: Array<{ key: keyof BusinessRecord; label: ProfileWord | 'phone'; type?: string; help?: ProfileWord }> = [
  { key: 'name',     label: 'businessName' },
  { key: 'address',  label: 'address' },
  { key: 'phone',    label: 'phone' },
  { key: 'email',    label: 'contactEmail', type: 'email', help: 'contactEmailHelp' },
  { key: 'tax_pin',  label: 'taxPin' },
  { key: 'vat_rate', label: 'vatRate', type: 'number' },
  { key: 'ctl_rate', label: 'ctlRate', type: 'number', help: 'ctlHelp' },
  { key: 'logo_url', label: 'logoUrl', help: 'logoHelp' },
];

export default function BusinessProfileTab() {
  usePageLanguage();
  const w = useWords(SETTINGS_PROFILE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const sections = useWords(SETTINGS_SECTIONS_WORDS);
  const perms = useWords(SETTINGS_PERMISSIONS_WORDS);
  const { refresh } = useBusiness();
  const [record, setRecord]   = useState<BusinessRecord | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(false);
  const [toast, setToast]     = useState('');

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3500); }

  useEffect(() => {
    let live = true;
    Promise.all([
      api.get<BusinessRecord>('/api/business/'),
      api.get<Array<{ key: string; value: string }>>('/api/business/settings'),
    ]).then(([biz, kv]) => {
      if (!live) return;
      setRecord(biz);
      const map: Record<string, string> = {};
      for (const row of kv ?? []) map[row.key] = row.value;
      setSettings(map);
    }).catch(() => { if (live) showToast(w('couldNotLoad')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  function setField<K extends keyof BusinessRecord>(key: K, value: BusinessRecord[K]) {
    setRecord(r => (r ? { ...r, [key]: value } : r));
  }

  async function saveIdentity() {
    if (!record) return;
    if (!record.name?.trim()) { showToast(w('nameRequired')); return; }
    setSavingId(true);
    try {
      const payload = {
        name: record.name, address: record.address, phone: record.phone,
        email: record.email, tax_pin: record.tax_pin, vat_rate: record.vat_rate,
        ctl_rate: record.ctl_rate,
        currency: record.currency, logo_url: record.logo_url,
      };
      const updated = await api.patch<BusinessRecord>('/api/business/', payload);
      setRecord(updated);
      refresh();                       // keep the cached business (nav, header) in sync
      showToast(w('profileSaved'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotSaveProfile'));
    } finally { setSavingId(false); }
  }

  // Each receipt/hours setting saves on its own so a slow field can't block others.
  async function saveSetting(key: string, value: string) {
    setSettings(prev => ({ ...prev, [key]: value }));
    try {
      await api.post('/api/business/settings', { key, value });
      showToast(c('saved'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotSave'));
    }
  }

  if (loading) return <div className="p-4 sm:p-6 text-gray-500 text-sm">{c('loading')}</div>;
  if (!record) return <div className="p-4 sm:p-6 text-gray-500 text-sm">{w('couldNotLoadDot')}</div>;

  const continuous = settings.continuous_operation === 'true';
  // A627: the two "cashiers see sales" switches (A416 close-shift sales, A418 History total) are retired — they are RIGHTS
  // now, set per person on Roles and permissions. The note below replaces the toggles.
  // 0.6.34: every half hour from midnight to 06:00 (lib/businessDay.ts).
  const CUTOFF_CHOICES = Array.from({ length: MAX_CUTOFF_MINUTES / 30 + 1 }, (_, i) => cutoffLabel(i * 30));

  return (
    <div className="p-4 sm:p-6 max-w-2xl space-y-8">
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-green-500 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">{toast}</div>
      )}

      {/* ── Identity ── */}
      <section>
        <h3 className="text-white font-semibold">{w('detailsTitle')}</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">{w('detailsNote')}</p>
        <div className="grid gap-4">
          {IDENTITY_FIELDS.map(f => (
            <div key={f.key}>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{f.label === 'phone' ? c('phone') : w(f.label)}</label>
              <input
                type={f.type ?? 'text'}
                value={(record[f.key] ?? '') as string | number}
                onChange={e => setField(f.key, (f.type === 'number' ? Number(e.target.value) : e.target.value) as never)}
                className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift"
              />
              {f.help && <p className="text-xs text-gray-600 mt-1">{w(f.help)}</p>}
            </div>
          ))}
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('currency')}</label>
            <input
              value={record.currency ?? ''}
              onChange={e => setField('currency', e.target.value)}
              className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift"
            />
            <p className="text-xs text-gray-600 mt-1">{w('currencyNote')}</p>
          </div>
        </div>
        <button
          onClick={saveIdentity} disabled={savingId}
          className="mt-4 px-5 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-40 text-white text-sm font-bold rounded-lg transition-colors"
        >
          {savingId ? c('saving') : w('saveDetails')}
        </button>
      </section>

      <div className="border-t border-gray-800" />

      {/* ── Receipt text ── */}
      <section>
        <h3 className="text-white font-semibold">{w('receiptTitle')}</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">{w('receiptNote')}</p>
        <div className="grid gap-4">
          {[
            { key: 'receipt_header', label: w('header') },
            { key: 'receipt_footer', label: w('footer') },
          ].map(f => (
            <div key={f.key}>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{f.label}</label>
              <textarea
                rows={3}
                value={settings[f.key] ?? ''}
                onChange={e => setSettings(prev => ({ ...prev, [f.key]: e.target.value }))}
                onBlur={e => saveSetting(f.key, e.target.value)}
                className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift resize-y"
              />
            </div>
          ))}
          {/* A492: the M-Pesa number is per branch, set on the branch's till by its manager (owner, 2026-10-15). Shown here
              read-only when an older business-wide one is still printed by branches that have not set their own. */}
          <div data-testid="receipt-pay-readonly">
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('payByMpesa')}</label>
            {(() => {
              const v = mpesaFromSettings(settings.receipt_pay_label, settings.receipt_pay_number, settings.receipt_pay_account);
              return v
                ? <p className="text-sm text-gray-300">{w('businessWide', { mpesa: mpesaDescribe(v) })}</p>
                : null;
            })()}
            <p className="text-gray-500 text-xs mt-1">{w('mpesaNote')}</p>
          </div>
        </div>
      </section>

      <div className="border-t border-gray-800" />

      {/* ── Multilingual: only while ZapTill has switched it on (the section — and its divider — render nothing otherwise) ── */}
      <LanguagesSection settings={settings} onToast={showToast} />

      {/* ── Hours ── */}
      <section>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-white font-semibold">{w('hoursTitle')}</h3>
            <p className="text-gray-500 text-sm mt-0.5">{w('hoursNote')}</p>
          </div>
          <button
            onClick={() => saveSetting('continuous_operation', continuous ? 'false' : 'true')}
            className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${continuous ? 'bg-swift-strong' : 'bg-gray-700'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${continuous ? 'start-5' : 'start-0.5'}`} />
          </button>
        </div>
        {/* 0.6.34: when the business day ends — a bar trading past midnight keeps selling until the day's end. */}
        <div className="flex items-center justify-between mt-6 gap-4">
          <div>
            <h3 className="text-white font-semibold">{w('dayEndsTitle')}</h3>
            <p className="text-gray-500 text-sm mt-0.5">
              {w('dayEndsNote')}
            </p>
          </div>
          <select
            value={cutoffLabel(cleanCutoff(settings.business_day_cutoff) ?? 0)}
            onChange={e => saveSetting('business_day_cutoff', e.target.value)}
            data-testid="business-day-cutoff"
            className="bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm flex-shrink-0"
          >
            {CUTOFF_CHOICES.map(t => <option key={t} value={t}>{t === '00:00' ? w('midnight') : t}</option>)}
          </select>
        </div>
        {/* A627 (owner, 2026-11-26: "remove all sales toggle and add them as user rights for easy management"): the
            "cashiers see sales" switches (close-shift sales, History total) AND the History payment-methods picker (A387)
            are now RIGHTS, set per person on Roles and permissions — easier to manage and lockable per cashier. */}
        <div data-testid="cashier-sales-rights-note" className="mt-6 rounded-lg border border-gray-800 bg-gray-800/50 px-4 py-3">
          <h3 className="text-white font-semibold">{w('salesTitle')}</h3>
          <p className="text-gray-500 text-sm mt-0.5">
            {/* The page and the three rights by their own names (the permission words), each drawn lighter. */}
            {w('salesNote', { roles: '\u0001', right1: '\u0002', right2: '\u0003', right3: '\u0004' }).split(/([\u0001-\u0004])/).map((piece, i) => {
              const named = { '\u0001': sections('rolesPermissions'), '\u0002': w('quoted', { text: perms('shiftsSeeShiftSales') }),
                '\u0003': w('quoted', { text: perms('salesHistoryTotal') }), '\u0004': w('quoted', { text: perms('salesHistoryAllPayments') }) }[piece];
              return named ? <span key={i} className="text-gray-400">{named}</span> : piece;
            })}
          </p>
        </div>
      </section>

      <p className="text-xs text-gray-600 pt-2">
        {w('franchise')}
      </p>
    </div>
  );
}
