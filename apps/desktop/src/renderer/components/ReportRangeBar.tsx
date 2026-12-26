/**
 * ReportRangeBar — date range + CSV export, shared by every report tab.
 *
 * ONE COMPONENT ON PURPOSE
 *   The printer settings existed twice and drifted, so the calibration ticket sat
 *   on a screen nobody used while the screen managers actually open never got it.
 *   Range selection and export are going on several tabs; sharing the control is
 *   what stops the same thing happening again.
 *
 * IT ALWAYS SHOWS WHAT THE FIGURES COVER
 *   A till holds only its own orders — only the aggregation node holds the whole
 *   branch. A manager reading a week's total off till 2 and treating it as the
 *   shop's takings would be wrong by whatever tills 1 and 3 sold, with nothing on
 *   screen to suggest anything was missing. So the scope line is not optional
 *   chrome; it is the thing that makes a partial report safe to use.
 */

import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import type { ReportRangeArg } from '../lib/posApi';
import { useWords } from '@zaptill/ui/i18n';
import { useServerSay } from '@zaptill/ui/serverWords';
import type { Phrase } from '@zaptill/core/words/server/screen/phrase';
import { DAILY_DAY_CLOSE_WORDS } from '@zaptill/core/words/office/daily/dayClose';

type Preset = NonNullable<ReportRangeArg['preset']>;

const PRESETS = [
  { key: 'today', word: 'r_today' },
  { key: 'yesterday', word: 'r_yesterday' },
  { key: 'last7', word: 'r_last7' },
  { key: 'last30', word: 'r_last30' },
  { key: 'month', word: 'r_month' },
  { key: 'custom', word: 'r_custom' },
] as const satisfies readonly { key: Preset; word: string }[];

interface Props {
  value: ReportRangeArg;
  onChange: (range: ReportRangeArg) => void;
  /** Omit to hide the CSV button (e.g. on a live Z-report). */
  exportKind?: 'sales' | 'orders' | 'products';
  /** Show the Daily Sales Report (.xlsx) button — the incumbent's layout. */
  showDailyReport?: boolean;
  /** Cross-sync stage 1: the caller is showing the whole branch from the cloud — say so instead of this till's scope. */
  scopeOverride?: string | null;
}

export default function ReportRangeBar({ value, onChange, exportKind, showDailyReport, scopeOverride }: Props) {
  const w = useWords(DAILY_DAY_CLOSE_WORDS);
  const say = useServerSay();   // the scope, in the screen's language (its phrase from main)
  const [scope, setScope] = useState<{ scopeLabel: string; scopeSay?: Phrase; coversBranch: boolean; earliestOrder: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    posApi.manager.reportScope()
      .then(s => setScope(s))
      .catch(() => setScope(null));   // scope is informational; never block the report
  }, []);

  const preset = value.preset ?? 'today';
  const today = new Date().toISOString().slice(0, 10);

  const download = async () => {
    if (!exportKind) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await posApi.manager.exportCsv({ kind: exportKind, ...value });
      // Cancelling the save dialog returns ok:false with no error. That is a
      // normal outcome and must stay silent — an error toast for "I changed my
      // mind" teaches people to ignore error toasts.
      if (res.ok && res.path) setMsg(w('savedTo', { path: res.path }));
      else if (res.error) setMsg(res.error);
    } catch (err: any) {
      setMsg(err?.message ?? w('couldNotExport'));
    } finally {
      setBusy(false);
    }
  };

  const dailyReport = async () => {
    setBusy(true);
    setMsg('');
    try {
      const res = await posApi.manager.dailyReport(value);
      if (res.ok && res.path) setMsg(w('savedTo', { path: res.path }));
      else if (res.error) setMsg(res.error);
    } catch (err: any) {
      setMsg(err?.message ?? w('couldNotExport'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-gray-800/40 border border-gray-700 rounded-xl px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg overflow-hidden border border-gray-700">
          {PRESETS.map(p => (
            <button
              key={p.key}
              onClick={() => onChange({ ...value, preset: p.key })}
              className={`px-2.5 py-1.5 text-xs transition-colors ${
                preset === p.key ? 'bg-action-500/10 text-action-400' : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
            >
              {w(p.word)}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date" max={today}
              value={value.from ?? today}
              onChange={e => onChange({ ...value, preset: 'custom', from: e.target.value })}
              className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-white"
            />
            <span className="text-xs text-gray-500">{w('to')}</span>
            <input
              type="date" max={today}
              value={value.to ?? today}
              onChange={e => onChange({ ...value, preset: 'custom', to: e.target.value })}
              className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-white"
            />
          </div>
        )}

        <div className="ms-auto flex items-center gap-2">
          {showDailyReport && (
            <button
              onClick={dailyReport}
              disabled={busy}
              className="flex items-center gap-1.5 text-xs text-white bg-action-600/80
                         hover:bg-action-600 rounded-lg px-3 py-1.5 disabled:opacity-50
                         transition-colors"
            >
              {busy ? w('saving') : w('dailyReport')}
            </button>
          )}
          {exportKind && (
            <button
              onClick={download}
              disabled={busy}
              className="flex items-center gap-1.5 text-xs text-gray-200 hover:text-white
                         border border-gray-600 hover:border-gray-500 rounded-lg px-3 py-1.5
                         disabled:opacity-50 transition-colors"
            >
              {busy ? w('saving') : w('csv')}
            </button>
          )}
        </div>
      </div>

      {/* Scope. Amber when this is one till's data, because that is the case a
          manager can misread as the whole shop. */}
      {scopeOverride ? (
        <p data-testid="scope-cloud" className="text-[11px] text-gray-500">✓ {scopeOverride}</p>
      ) : scope && (
        <p className={`text-[11px] ${scope.coversBranch ? 'text-gray-500' : 'text-amber-400/80'}`}>
          {scope.coversBranch ? '✓ ' : '⚠ '}{say(scope.scopeLabel, scope.scopeSay)}
          {scope.earliestOrder && (
            <span className="text-gray-600">
              {w('localFrom', { date: scope.earliestOrder.slice(0, 10) })}
            </span>
          )}
        </p>
      )}

      {msg && <p className="text-[11px] text-gray-300 break-all">{msg}</p>}
    </div>
  );
}
