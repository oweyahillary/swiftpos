import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4 (a part of Reports — the page turns the page)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_REPORT_SCHEDULER_WORDS } from '@zaptill/core/words/office/setup/reportScheduler';

// Report Scheduler — nightly DSR email. Extracted verbatim from SettingsPage
// (register A133) so the new Integrations page and the legacy Staff page can
// share ONE copy rather than two that drift (rule 17).
//
// A476 (owner, 2026-10-14): "tills not confirmed or closed by manager, and any other important email but the owner can
// turn them off. Branch manager should always get an email about tills which are not closed." — what the daily email
// includes, alerts as they happen (with their amounts), the weekly summary. Stored in the same report_schedule; a key
// that is missing is its default (the server cleans what is saved: jobs/ownerAlertsDecision.ts).

interface Schedule {
  id?: string;
  enabled: boolean;
  send_time: string;       // HH:MM
  recipients: string[];    // email addresses
  include_low_stock: boolean;
  include_top_products: boolean;
  /** A455: last month's pack (one Excel per branch) by email on the 1st — to the owner, branch managers and the recipients. */
  monthly_pack?: boolean;
  // A476: what the daily email includes (on unless switched off) …
  open_tills?: boolean;
  variances?: boolean;
  voids_refunds?: boolean;
  tills_not_syncing?: boolean;
  expenses?: boolean;
  low_stock?: boolean;
  // … alerts as they happen (on unless switched off), with their amounts …
  alert_not_syncing?: boolean;
  not_syncing_hours?: number;
  alert_big_void?: boolean;
  big_void_amount?: number;
  alert_variance?: boolean;
  variance_amount?: number;
  // … and the weekly summary (off unless switched on).
  weekly_summary?: boolean;
}

/** A476: the defaults the server applies to a key that is missing (jobs/ownerAlertsDecision.ts ALERT_DEFAULTS). */
const A476_DEFAULTS = {
  open_tills: true, variances: true, voids_refunds: true, tills_not_syncing: true, expenses: true, low_stock: true,
  alert_not_syncing: true, not_syncing_hours: 4, alert_big_void: true, big_void_amount: 5000,
  alert_variance: true, variance_amount: 1000, weekly_summary: false,
} as const;

type BoolKey = 'open_tills' | 'variances' | 'voids_refunds' | 'tills_not_syncing' | 'expenses' | 'low_stock'
  | 'include_top_products' | 'alert_not_syncing' | 'alert_big_void' | 'alert_variance' | 'weekly_summary';
type AmountKey = 'not_syncing_hours' | 'big_void_amount' | 'variance_amount';

/** The daily email's sections; each one's words are 'sec_<key>' (and 'sec_<key>_hint') in the word list. */
type SectionKey = 'open_tills' | 'variances' | 'voids_refunds' | 'tills_not_syncing' | 'expenses' | 'low_stock' | 'include_top_products';
const SECTIONS: { key: SectionKey; hint: boolean }[] = [
  { key: 'open_tills', hint: true },
  { key: 'variances', hint: true },
  { key: 'voids_refunds', hint: true },
  { key: 'tills_not_syncing', hint: true },
  { key: 'expenses', hint: true },
  { key: 'low_stock', hint: true },
  { key: 'include_top_products', hint: false },
];

/** A teal switch, the page's existing look. */
function Toggle({ on, onClick, testId }: { on: boolean; onClick: () => void; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} data-testid={testId}
      className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${on ? 'bg-swift-strong' : 'bg-gray-700'}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'start-5' : 'start-0.5'}`} />
    </button>
  );
}

export default function ReportSchedulerTab() {
  const w = useWords(SETUP_REPORT_SCHEDULER_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [schedule, setSchedule]   = useState<Schedule>({
    enabled: false, send_time: '21:00', recipients: [],
    include_low_stock: true, include_top_products: true, ...A476_DEFAULTS,
  });
  const [newEmail, setNewEmail]   = useState('');
  const [loading, setLoading]     = useState(true);
  const [saving,  setSaving]      = useState(false);
  const [saved,   setSaved]       = useState(false);
  const [error,   setError]       = useState('');
  const [testing, setTesting]     = useState(false);
  const [testMsg, setTestMsg]     = useState('');

  useEffect(() => {
    api.get<Schedule>('/api/business/settings/report-schedule')
      .then(d => { if (d) setSchedule({ ...A476_DEFAULTS, ...d }); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true); setError(''); setSaved(false);
    try {
      await api.post('/api/business/settings', {
        key: 'report_schedule',
        value: JSON.stringify(schedule),
      });
      setSaved(true); setTimeout(() => setSaved(false), 3000);
    } catch (e: any) { setError(e.message ?? w('failedSave')); }
    finally { setSaving(false); }
  };

  // A476: a switch's state — a missing key is its default
  const isOn = (k: BoolKey): boolean => {
    const v = schedule[k as keyof Schedule];
    if (k === 'include_top_products') return v !== false;
    return v === undefined ? (A476_DEFAULTS as Record<string, unknown>)[k] === true : v === true;
  };
  const flip = (k: BoolKey) => setSchedule(s => {
    const next = !isOn(k);
    return { ...s, [k]: next, ...(k === 'low_stock' ? { include_low_stock: next } : {}) };
  });
  const setAmount = (k: AmountKey, raw: string) => {
    const n = Number(raw);
    setSchedule(s => ({ ...s, [k]: raw === '' || !Number.isFinite(n) ? undefined : n }));
  };
  const amountOf = (k: AmountKey) => schedule[k] ?? A476_DEFAULTS[k];

  const addEmail = () => {
    const e = newEmail.trim().toLowerCase();
    if (!e || !e.includes('@')) return;
    if (schedule.recipients.includes(e)) return;
    setSchedule(s => ({ ...s, recipients: [...s.recipients, e] }));
    setNewEmail('');
  };

  const sendTest = async () => {
    setTesting(true); setTestMsg('');
    try {
      await api.post('/api/notifications/test-email', {});
      setTestMsg(w('testSent'));
    } catch (e: any) {
      setTestMsg(e?.message ?? w('testFailed'));
    } finally {
      setTesting(false);
    }
  };

  if (loading) return <div className="py-8 text-gray-500 text-sm">{c('loading')}</div>;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h3 className="text-white font-semibold mb-1">{w('title')}</h3>
        <p className="text-gray-500 text-sm">{w('intro')}</p>
      </div>

      <div className="flex items-center justify-between bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
        <div>
          <p className="text-white text-sm font-medium">{w('testDelivery')}</p>
          <p className="text-gray-500 text-xs">{w('testDeliveryHint')}</p>
          {testMsg && <p className="text-xs mt-1 text-gray-300">{testMsg}</p>}
        </div>
        <button onClick={sendTest} disabled={testing}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded-xl transition-colors disabled:opacity-40 flex-shrink-0">
          {testing ? w('sending') : w('sendTest')}
        </button>
      </div>

      <div className="flex items-center justify-between bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
        <div>
          <p className="text-white text-sm font-medium">{w('enableDaily')}</p>
          <p className="text-gray-500 text-xs">{w('enableDailyHint')}</p>
        </div>
        <button onClick={() => setSchedule(s => ({ ...s, enabled: !s.enabled }))}
          className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${schedule.enabled ? 'bg-swift-strong' : 'bg-gray-700'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${schedule.enabled ? 'start-5' : 'start-0.5'}`} />
        </button>
      </div>

      {/* A455: the monthly pack */}
      <div className="flex items-center justify-between bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3" data-testid="monthly-pack-toggle">
        <div>
          <p className="text-white text-sm font-medium">{w('monthlyPack')}</p>
          <p className="text-gray-500 text-xs">{w('monthlyPackHint')}</p>
        </div>
        <button onClick={() => setSchedule(s => ({ ...s, monthly_pack: !s.monthly_pack }))}
          className={`w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${schedule.monthly_pack ? 'bg-swift-strong' : 'bg-gray-700'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${schedule.monthly_pack ? 'start-5' : 'start-0.5'}`} />
        </button>
      </div>

      <div>
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{w('sendTime')}</label>
        <input type="time" value={schedule.send_time}
          onChange={e => setSchedule(s => ({ ...s, send_time: e.target.value }))}
          className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-swift w-40" />
        <p className="text-gray-600 text-xs mt-1.5">{w('sendTimeHint')}</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{w('recipients')}</label>
        <p className="text-gray-600 text-xs mb-2">{w('recipientsHint')}</p>
        <div className="flex gap-2 mb-2">
          <input value={newEmail} onChange={e => setNewEmail(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addEmail()}
            placeholder="owner@example.com" dir="ltr"
            className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-swift" />
          <button onClick={addEmail}
            className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm rounded-xl transition-colors">{c('add')}</button>
        </div>
        {schedule.recipients.length === 0
          ? <p className="text-gray-600 text-xs">{w('noRecipients')}</p>
          : <div className="flex flex-wrap gap-2">
              {schedule.recipients.map(email => (
                <span key={email} className="flex items-center gap-1.5 text-xs bg-gray-800 border border-gray-700 text-gray-300 px-3 py-1.5 rounded-full" dir="ltr">
                  {email}
                  <button onClick={() => setSchedule(s => ({ ...s, recipients: s.recipients.filter(r => r !== email) }))}
                    className="text-gray-500 hover:text-red-400 transition-colors">✕</button>
                </span>
              ))}
            </div>
        }
      </div>

      {/* A476: the sections of the daily email */}
      <div data-testid="daily-sections">
        <h3 className="text-white font-semibold mb-1">{w('includes')}</h3>
        <p className="text-gray-500 text-xs mb-3">
          {w('includesHint')}{!schedule.enabled && ` ${w('switchOn')}`}
        </p>
        <div className="space-y-2.5">
          {SECTIONS.map(opt => (
            <label key={opt.key} className="flex items-start gap-3 cursor-pointer" data-testid={`section-${opt.key}`}>
              <div onClick={() => flip(opt.key)}
                className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                  isOn(opt.key) ? 'bg-swift-strong border-swift-strong' : 'border-gray-600'
                }`}>
                {isOn(opt.key) && <span className="text-white text-[10px] font-bold">✓</span>}
              </div>
              <span>
                <span className="text-gray-300 text-sm">{w(`sec_${opt.key}`)}</span>
                {opt.hint && <span className="block text-gray-600 text-xs">{w(`sec_${opt.key as 'open_tills'}_hint`)}</span>}
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* A476: alerts as they happen */}
      <div data-testid="alerts-section">
        <h3 className="text-white font-semibold mb-1">{w('alerts')}</h3>
        <p className="text-gray-500 text-xs mb-3">{w('alertsHint')}</p>
        <div className="space-y-3">
          <div className="bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-white text-sm font-medium">{w('notSyncing')}</p>
                <p className="text-gray-500 text-xs">{w('notSyncingHint')}</p>
              </div>
              <Toggle on={isOn('alert_not_syncing')} onClick={() => flip('alert_not_syncing')} testId="alert-not-syncing" />
            </div>
            {isOn('alert_not_syncing') && (
              <label className="flex items-center gap-2 mt-3 text-xs text-gray-400">
                {w('notSyncedFor')}
                <input type="number" min={1} max={72} step={1} value={amountOf('not_syncing_hours')}
                  onChange={e => setAmount('not_syncing_hours', e.target.value)}
                  className="bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:border-swift w-20" />
                {w('hours')}
              </label>
            )}
          </div>

          <div className="bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-white text-sm font-medium">{w('bigVoid')}</p>
                <p className="text-gray-500 text-xs">{w('bigVoidHint')}</p>
              </div>
              <Toggle on={isOn('alert_big_void')} onClick={() => flip('alert_big_void')} testId="alert-big-void" />
            </div>
            {isOn('alert_big_void') && (
              <label className="flex items-center gap-2 mt-3 text-xs text-gray-400">
                {w('amountAtLeast')}
                <input type="number" min={1} step={100} value={amountOf('big_void_amount')}
                  onChange={e => setAmount('big_void_amount', e.target.value)}
                  className="bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:border-swift w-28" />
              </label>
            )}
          </div>

          <div className="bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-white text-sm font-medium">{w('bigVariance')}</p>
                <p className="text-gray-500 text-xs">{w('bigVarianceHint')}</p>
              </div>
              <Toggle on={isOn('alert_variance')} onClick={() => flip('alert_variance')} testId="alert-variance" />
            </div>
            {isOn('alert_variance') && (
              <label className="flex items-center gap-2 mt-3 text-xs text-gray-400">
                {w('overShortAtLeast')}
                <input type="number" min={1} step={100} value={amountOf('variance_amount')}
                  onChange={e => setAmount('variance_amount', e.target.value)}
                  className="bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:border-swift w-28" />
              </label>
            )}
          </div>
        </div>
      </div>

      {/* A476: weekly summary */}
      <div data-testid="weekly-section">
        <h3 className="text-white font-semibold mb-1">{w('weekly')}</h3>
        <div className="flex items-center justify-between gap-3 bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
          <div>
            <p className="text-white text-sm font-medium">{w('weeklyEmail')}</p>
            <p className="text-gray-500 text-xs">{w('weeklyHint')}</p>
          </div>
          <Toggle on={isOn('weekly_summary')} onClick={() => flip('weekly_summary')} testId="weekly-summary-toggle" />
        </div>
      </div>

      <div className="bg-gray-800/30 border border-gray-700 rounded-xl px-4 py-3" data-testid="branch-manager-note">
        <p className="text-gray-300 text-sm font-medium">{w('managersAlways')}</p>
        <p className="text-gray-500 text-xs">{w('managersAlwaysHint')}</p>
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}
      {saved && <p className="text-green-400 text-sm">{w('savedTick')}</p>}

      <button onClick={save} disabled={saving || (schedule.enabled && schedule.recipients.length === 0)}
        className="px-6 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-40 text-white text-sm font-bold rounded-xl transition-colors">
        {saving ? c('saving') : w('saveSchedule')}
      </button>
    </div>
  );
}
