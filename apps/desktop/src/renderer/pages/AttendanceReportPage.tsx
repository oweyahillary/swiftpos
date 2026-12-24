/**
 * AttendanceReportPage — the branch attendance report on the desktop POS (owner, 2026-12-16).
 *
 * Owner: "a simple report for the branch attendance, not all stores, gated to partners and owners or anyone with the access
 * rights; on the desktop app it is gated with the licence." The report is built on the cloud from the device's punches
 * (routes/attendance.ts /report); the manager's own PIN sign-in reads it (attendance.view), for THIS POS's branch alone —
 * main/ipc/attendanceReport.ts forces the branch. The nav shows this screen only with the online licence + the attendance
 * flag + the right (managerNav / ManagerPage). It is a summary (who came in, hours, late, missed punch-outs) — the full
 * report with charts and Excel is on the web dashboard.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { posApi } from '../lib/posApi';
import type { AttendanceReport } from '../lib/posApi';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_ATTENDANCE_WORDS } from '@zaptill/core/words/office/people/attendance';
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

type PresetKey = 'this_week' | 'last_week' | 'this_month' | 'last_month';
// The English labels stay for the printout (printables stay English); the screen says them in the page language.
const PRESET_WORD = { this_week: 'thisWeek', last_week: 'lastWeek', this_month: 'thisMonth', last_month: 'lastMonth' } as const;
const PRESETS: Array<{ key: PresetKey; label: string }> = [
  { key: 'this_week', label: 'This week' }, { key: 'last_week', label: 'Last week' },
  { key: 'this_month', label: 'This month' }, { key: 'last_month', label: 'Last month' },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function mondayOf(d: Date): Date { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function rangeOf(key: PresetKey): { from: string; to: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === 'this_week') return { from: ymd(mondayOf(today)), to: ymd(today) };
  if (key === 'last_week') { const lastMon = mondayOf(today); lastMon.setDate(lastMon.getDate() - 7); const lastSun = new Date(lastMon); lastSun.setDate(lastMon.getDate() + 6); return { from: ymd(lastMon), to: ymd(lastSun) }; }
  if (key === 'this_month') return { from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: ymd(today) };
  const firstPrev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastPrev = new Date(today.getFullYear(), today.getMonth(), 0);
  return { from: ymd(firstPrev), to: ymd(lastPrev) };
}

const hhmm = (hours: number): string => {
  const mins = Math.max(0, Math.round(hours * 60));
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
};
const money = (currency: string, n: number) => `${currency} ${Math.round(n).toLocaleString()}`;

const card = 'rounded-xl border border-[#1e293b] bg-[#0b1220] p-3';

export default function AttendanceReportPage({ currency }: { currency: string }) {
  const [preset, setPreset] = useState<PresetKey>('this_week');
  const range = useMemo(() => rangeOf(preset), [preset]);
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(true);
  usePageLanguage();
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const hm = (hours: number): string => {
    const mins = Math.max(0, Math.round(hours * 60));
    return w('hm', { h: Math.floor(mins / 60), m: String(mins % 60).padStart(2, '0') });
  };

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const r = await posApi.attendance.report(range.from, range.to).catch(() => null);
    if (!r) { setReport(null); setError(w('couldNotRead')); }
    else if (r.ok) { setReport(r.data); }
    else { setReport(null); setError(sayText(r.error)); }
    setLoading(false);
  }, [range.from, range.to, w]);
  useEffect(() => { void load(); }, [load]);

  const branchName = report ? (report.branches.find((b) => b.id === report.branch_id)?.name ?? null) : null;
  const periodLabel = PRESETS.find((p) => p.key === preset)?.label ?? '';

  const print = () => {
    if (!report) return;
    const rows = report.people.map((p) => `<tr><td>${esc(p.name)}</td><td class="n">${p.totals.daysWorked}</td><td class="n">${hhmm(p.totals.hours)}</td><td class="n">${p.totals.lateDays || ''}</td><td class="n">${p.totals.missedOuts || ''}</td>${report.payVisible ? `<td class="n">${p.pay ? money(currency, p.pay) : ''}</td>` : ''}</tr>`).join('');
    const html = `<!doctype html><meta charset="utf-8"><title>Attendance — ${esc(branchName ?? '')}</title>
      <style>body{font:13px system-ui,Arial;margin:24px;color:#111}h1{font-size:18px;margin:0 0 2px}p{margin:0 0 14px;color:#555}
      table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}td.n,th.n{text-align:right}
      .tot{margin:0 0 14px;color:#111}</style>
      <h1>Attendance — ${esc(branchName ?? 'this branch')}</h1>
      <p>${esc(periodLabel)} · ${report.from} to ${report.to}</p>
      <p class="tot">${report.team.people} in · ${hhmm(report.team.hours)} worked · ${report.team.lateDays} late day(s) · ${report.team.missedOuts} missed punch-out(s)${report.payVisible && report.team.pay ? ` · ${money(currency, report.team.pay)}` : ''}</p>
      <table><thead><tr><th>Name</th><th class="n">Days</th><th class="n">Hours</th><th class="n">Late</th><th class="n">Missed out</th>${report.payVisible ? '<th class="n">Pay</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`;
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed'; frame.style.right = '0'; frame.style.bottom = '0'; frame.style.width = '0'; frame.style.height = '0'; frame.style.border = '0';
    document.body.appendChild(frame);
    const doc = frame.contentWindow?.document;
    if (!doc) { document.body.removeChild(frame); return; }
    doc.open(); doc.write(html); doc.close();
    const w = frame.contentWindow!;
    const done = () => { try { w.focus(); w.print(); } finally { setTimeout(() => frame.remove(), 500); } };
    if (doc.readyState === 'complete') done(); else w.onload = done;
  };

  return (
    <div className="text-gray-200" data-testid="attendance-report">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-lg font-semibold">{w('title')}</h2>
          <p className="text-xs text-gray-400">{branchName ? `${branchName} · ` : ''}{c(PRESET_WORD[preset])} (<span dir="ltr">{w('rangeTo', { from: range.from, to: range.to })}</span>)</p>
        </div>
        <div className="flex items-center gap-1">
          {PRESETS.map((p) => (
            <button key={p.key} onClick={() => setPreset(p.key)} data-testid={`att-preset-${p.key}`}
              className={`px-2 py-1 rounded text-xs ${preset === p.key ? 'bg-action-600 text-white' : 'bg-[#1e293b] text-gray-200'}`}>{c(PRESET_WORD[p.key])}</button>
          ))}
          <button onClick={print} disabled={!report || !report.people.length} data-testid="att-print"
            className="px-2 py-1 rounded text-xs bg-[#1e293b] text-gray-200 disabled:opacity-50">{c('print')}</button>
        </div>
      </div>

      {loading && <p className="text-gray-400 text-sm">{c('loading')}</p>}
      {!loading && error && <p className="text-amber-300 text-sm" data-testid="att-error">{error}</p>}

      {!loading && !error && report && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            <div className={card}><div className="text-xs text-gray-400">{w('peopleIn')}</div><div className="text-xl font-semibold">{report.team.people}</div></div>
            <div className={card}><div className="text-xs text-gray-400">{w('hoursWorked')}</div><div className="text-xl font-semibold" dir="ltr">{hm(report.team.hours)}</div></div>
            <div className={card}><div className="text-xs text-gray-400">{w('lateDays')}</div><div className="text-xl font-semibold">{report.team.lateDays}</div></div>
            <div className={card}><div className="text-xs text-gray-400">{w('missedOuts')}</div><div className="text-xl font-semibold">{report.team.missedOuts}</div></div>
            {report.payVisible && <div className={card}><div className="text-xs text-gray-400">{w('payEstimate')}</div><div className="text-xl font-semibold" dir="ltr">{money(currency, report.team.pay ?? 0)}</div></div>}
          </div>

          {report.people.length === 0 ? (
            <p className="text-gray-400 text-sm" data-testid="att-empty">{w('noAttendance')}</p>
          ) : (
            <div className={`${card} overflow-x-auto`}>
              <table className="w-full text-sm">
                <thead><tr className="text-gray-400 text-xs text-start">
                  <th className="py-1 pe-2">{c('name')}</th><th className="py-1 px-2 text-end">{w('days')}</th><th className="py-1 px-2 text-end">{w('hours')}</th>
                  <th className="py-1 px-2 text-end">{w('late')}</th><th className="py-1 px-2 text-end">{w('missedOut')}</th>
                  {report.payVisible && <th className="py-1 ps-2 text-end">{w('pay')}</th>}
                </tr></thead>
                <tbody>
                  {report.people.map((p) => (
                    <tr key={p.key} className="border-t border-[#1e293b]">
                      <td className="py-1 pe-2">{p.name}{!p.active && <span className="text-gray-500">{w('leftTag')}</span>}</td>
                      <td className="py-1 px-2 text-end">{p.totals.daysWorked}</td>
                      <td className="py-1 px-2 text-end" dir="ltr">{hm(p.totals.hours)}</td>
                      <td className="py-1 px-2 text-end">{p.totals.lateDays ? <span className="text-amber-300">{p.totals.lateDays}</span> : '—'}</td>
                      <td className="py-1 px-2 text-end">{p.totals.missedOuts ? <span className="text-amber-300">{p.totals.missedOuts}</span> : '—'}</td>
                      {report.payVisible && <td className="py-1 ps-2 text-end" dir="ltr">{p.pay ? money(currency, p.pay) : '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-gray-500 mt-2">{w('summaryNote')}</p>
        </>
      )}
    </div>
  );
}

function esc(s: string): string { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string)); }
