/**
 * TableTurnoverPage — live dwell-time flags for occupied dine-in tables, plus an
 * average-turnover report. Live tab polls /api/orders/turnover; report tab reads
 * /api/orders/turnover/report for a date range.
 */

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';
import { useBranch } from '../../context/BranchContext';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { inEnglish, type Say } from '@zaptill/core/words/define';
import { REPORTS_TURNOVER_WORDS } from '@zaptill/core/words/office/reports/turnover';

interface LiveRow {
  order_id: string; table_number: string | null; covers: number;
  seated_at: string | null; minutes_seated: number; over: boolean;
}
interface ReportRow { table_number: string; covers_served: number; avg_minutes: number; }

function hm(mins: number, tr: Say<typeof REPORTS_TURNOVER_WORDS.en> = inEnglish(REPORTS_TURNOVER_WORDS)) {
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? tr('hm', { h, m }) : tr('m', { m });
}

export default function TableTurnoverPage() {
  usePageLanguage();
  const w = useWords(REPORTS_TURNOVER_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { activeBranchId } = useBranch();
  const [tab, setTab] = useState<'live' | 'report'>('live');
  const [threshold, setThreshold] = useState(90);
  const [live, setLive] = useState<LiveRow[]>([]);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  // A518: a refused or failed load is said (it read as "No occupied tables" or an empty report).
  const [error, setError] = useState('');

  const loadLive = useCallback(async () => {
    if (!activeBranchId) { setLive([]); setLoading(false); return; }
    try {
      const data = await api.get<{ threshold_minutes: number; tables: LiveRow[] }>(`/api/orders/turnover?branch_id=${activeBranchId}`);
      setThreshold(data.threshold_minutes);
      setLive(data.tables ?? []);
      setError('');
    } catch (e) { setError((e as Error)?.message || w('couldNotLoadTables')); } finally { setLoading(false); }
  }, [activeBranchId, w]);

  const loadReport = useCallback(async () => {
    if (!activeBranchId) return;
    try {
      const data = await api.get<{ tables: ReportRow[] }>(`/api/orders/turnover/report?branch_id=${activeBranchId}`);
      setReport(data.tables ?? []);
      setError('');
    } catch (e) { setError((e as Error)?.message || w('couldNotLoadReport')); }
  }, [activeBranchId, w]);

  // Live tab polls every 30s.
  useEffect(() => {
    if (tab !== 'live') return;
    loadLive();
    const t = setInterval(loadLive, 30000);
    return () => clearInterval(t);
  }, [tab, loadLive]);

  useEffect(() => { if (tab === 'report') loadReport(); }, [tab, loadReport]);

  if (!activeBranchId) {
    return <div className="p-6 text-gray-400">{w('pickBranch')}</div>;
  }

  return (
    <div className="p-6">
      <h1 className="text-xl font-bold text-white mb-1">{w('title')}</h1>
      <p className="text-sm text-gray-400 mb-5">{w('intro')}</p>
      {error && <p className="mb-4 text-sm text-red-400" role="alert" data-testid="turnover-error">{error}</p>}

      <div className="flex gap-2 mb-5">
        <button onClick={() => setTab('live')}
          className={`px-3 py-1.5 rounded-lg text-sm ${tab === 'live' ? 'bg-action-600 text-white' : 'bg-gray-800 text-gray-400'}`}>
          {w('liveTables')}
        </button>
        <button onClick={() => setTab('report')}
          className={`px-3 py-1.5 rounded-lg text-sm ${tab === 'report' ? 'bg-action-600 text-white' : 'bg-gray-800 text-gray-400'}`}>
          {w('turnoverReport')}
        </button>
      </div>

      {tab === 'live' ? (
        loading ? <p className="text-gray-500"><span className="spin-dot" aria-hidden />{c('loading')}</p> : live.length === 0 ? (
          <p className="text-gray-500">{w('noOccupied')}</p>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-3">{w('flagged', { minutes: threshold })}</p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {live.map(t => (
                <div key={t.order_id}
                  className={`rounded-xl p-4 border ${t.over ? 'bg-red-500/10 border-red-500/40' : 'bg-gray-900 border-gray-800'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-white font-semibold">{t.table_number ? w('tableN', { table: t.table_number }) : w('order')}</span>
                    {t.over && <span className="text-red-400 text-xs font-medium">{w('over')}</span>}
                  </div>
                  <p className={`text-2xl font-bold mt-1 ${t.over ? 'text-red-400' : 'text-white'}`} dir="ltr">{hm(t.minutes_seated, w)}</p>
                  <p className="text-xs text-gray-500 mt-1">{w('covers', { count: t.covers })}</p>
                </div>
              ))}
            </div>
          </>
        )
      ) : (
        report.length === 0 ? <p className="text-gray-500">{w('noCompleted')}</p> : (
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead>
                <tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                  <th className="p-3">{w('table')}</th><th className="p-3 text-end">{w('coversServed')}</th><th className="p-3 text-end">{w('avgTurnover')}</th>
                </tr>
              </thead>
              <tbody>
                {report.map(r => (
                  <tr key={r.table_number} className="border-b border-gray-800">
                    <td className="p-3 text-white">{w('tableN', { table: r.table_number })}</td>
                    <td className="p-3 text-end text-gray-300">{r.covers_served}</td>
                    <td className="p-3 text-end text-gray-300">{hm(r.avg_minutes, w)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        )
      )}
    </div>
  );
}
