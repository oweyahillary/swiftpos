/**
 * AttendancePage.tsx — A599 (Attendance, premium): who came in and when, from the ZKTeco attendance devices.
 *
 * Owner, 2026-10-27/28: punches come only from the device, for everyone; the report is colourful — summary cards in
 * different colours, a bar a day for a week, a calendar heat-map for a month, every person ranked, a staff × days grid.
 * Shown only with the business's 'attendance' flag (the menu item is not there without it) and attendance.view (the owner
 * and partners always). The cloud decides every request (routes/attendance.ts) — this page only shows what it answers:
 * pay figures only arrive for the owner or a holder of staff.pay. Lazy-loaded (App.tsx), recharts with it.
 *
 * Pickers: Who (All staff, or one person), Branch (several branches), Period (This week · Last week · This month · Last
 * month · Custom — one preset lit, lib/reportPeriods.ts activePreset). Export to Excel (lib/reportDownload.ts) and Print.
 * Below the report, for the people who hold the rights: "Not matched" punches (attendance.edit), "New on the device",
 * People and device numbers, and the devices (attendance.devices). The pairing rule is the cloud's (lib/attendanceRules.ts):
 * punches grouped into work days (a punch before 06:00 is the night before's, A616), then in / out alternately within the
 * day; an odd last punch is a missing punch-out, flagged and not counted.
 *
 * A616 (owner, 2026-10-31): Shifts per branch (attendance.edit; copy from another branch), a shift pinned to a person in
 * People (else the shift nearest their first punch each day), and late arrivals: a card, a bar under a late day in the
 * grid, the shift and minutes late on a person's days, Late columns in the Excel — all only once the branch has shifts.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, LabelList } from 'recharts';
import { api } from '../../lib/api';
import { useBranch } from '../../context/BranchContext';
import { useBusiness } from '../../context/BusinessContext';
import { useTheme } from '../../context/ThemeContext';
import { useBrandLook } from '../../components/ThemeLayer';
import { brandChartAccent } from '../../lib/themeVars';
import { downloadReport } from '../../lib/reportDownload';
import * as fmt from '../../lib/format';
import {
  attendancePresets, activePreset, attendancePalette, heatColour, heatInk, clockEAT, monthGrid,
  preferredView, attendanceSheets, clockOf, hasShifts, hasRoaming, attBranchName, hoursWords, lateWords, shiftTimes, dayLabel, weekdayWord,
  type AttReport, type AttPerson, type AttDay, type AttendancePalette, type AttWorkShift,
} from '../../lib/attendanceView';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { DAILY_WHEN_WORDS } from '@zaptill/core/words/office/daily/when';   // how long ago, in the page's language
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_ATTENDANCE_WORDS } from '@zaptill/core/words/office/people/attendance';
import type { WordOf } from '@zaptill/core/words/define';

/** A period preset's label (lib/reportPeriods.ts — kept as the picked identity) → its common word. */
const PRESET_WORD: Record<string, WordOf<typeof OFFICE_COMMON_WORDS>> = { 'This week': 'thisWeek', 'Last week': 'lastWeek', 'This month': 'thisMonth', 'Last month': 'lastMonth' };

interface Access { enabled: boolean; view: boolean; edit: boolean; devices: boolean; pay: boolean }
const card = 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-3 sm:p-4 min-w-0';
const inputCls = 'text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200';
const btn = 'text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800';
const btnMain = 'text-xs px-3 py-1.5 rounded-lg bg-swift-strong text-white hover:opacity-90 disabled:opacity-50';
const noAnim = { isAnimationActive: false } as const;

export default function AttendancePage() {
  usePageLanguage();
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { branches, activeBranchId } = useBranch();
  const { business } = useBusiness();
  const { theme } = useTheme();
  const mode = theme === 'dark' ? 'dark' : 'light';
  const pal = attendancePalette(mode, brandChartAccent(useBrandLook(), mode));
  const presets = useMemo(() => attendancePresets(), []);
  const [range, setRange] = useState({ from: presets[0].from, to: presets[0].to });
  const [picked, setPicked] = useState<string | null>(presets[0].label);
  const [custom, setCustom] = useState(false);
  const lit = custom ? null : activePreset(presets, range, picked);
  const [branchId, setBranchId] = useState<string>(activeBranchId ?? '');
  const [who, setWho] = useState<string>('all');
  const [access, setAccess] = useState<Access | null>(null);
  const [report, setReport] = useState<AttReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [fixing, setFixing] = useState<{ person: AttPerson; date: string } | null>(null);

  useEffect(() => { api.get<Access>('/api/attendance/access').then(setAccess).catch((e) => setError(e?.message ?? w('notAvailable'))); }, []);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to });
      // "All branches" is said out loud: with no branch_id the server would read the sidebar's branch (X-Branch-Id) alone
      p.set('branch_id', branchId || 'all');
      if (who !== 'all') p.set('person', who);
      setReport(await api.get<AttReport>(`/api/attendance/report?${p}`));
    } catch (e: any) { setError(e?.message ?? w('couldNotLoad')); }
    finally { setLoading(false); }
  }, [range.from, range.to, branchId, who]);
  useEffect(() => { void load(); }, [load, tick]);

  const person = who !== 'all' ? report?.people.find((p) => p.key === who) ?? null : null;
  const branchName = branches.find((b) => b.id === branchId)?.name ?? null;
  // The export is the whole team's device-style report: fetch every person's per-day times (days=all) and build the sheets.
  const exportXlsx = async () => {
    setExporting(true); setError('');
    try {
      const p = new URLSearchParams({ from: range.from, to: range.to, days: 'all' });
      p.set('branch_id', branchId || 'all');
      const full = await api.get<AttReport>(`/api/attendance/report?${p}`);
      await downloadReport({
        report: 'Attendance', branchName, from: range.from, to: range.to,
        businessName: business?.name ?? null, sheets: attendanceSheets(full),
      });
    } catch (e: any) { setError(e?.message ?? w('couldNotDownload')); }
    finally { setExporting(false); }
  };
  const refresh = () => setTick((t) => t + 1);

  return (
    <div className="p-4 sm:p-6 w-full min-w-0 max-w-7xl mx-auto space-y-4" data-testid="attendance-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{w('title')}</h1>
          <p className="text-sm text-gray-500">{w('intro')}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button className={btn} onClick={exportXlsx} disabled={!report || exporting} data-testid="attendance-export">{exporting ? w('downloading') : w('downloadExcel')}</button>
          <button className={btn} onClick={() => window.print()}>{c('print')}</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden" data-testid="attendance-pickers">
        <select value={who} onChange={(e) => setWho(e.target.value)} className={inputCls} aria-label={w('who')}>
          <option value="all">{w('allStaff')}</option>
          {(report?.people ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
        {branches.length > 1 && (
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={inputCls} aria-label={c('branch')}>
            <option value="">{c('allBranches')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <div className="flex items-center gap-1 max-w-full overflow-x-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1" data-testid="attendance-presets">
          {presets.map((p) => (
            <button key={p.label} onClick={() => { setCustom(false); setPicked(p.label); setRange({ from: p.from, to: p.to }); }}
              className={`flex-shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-md ${lit === p.label ? 'bg-swift-strong text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
              {PRESET_WORD[p.label] ? c(PRESET_WORD[p.label]) : p.label}
            </button>
          ))}
          <button onClick={() => setCustom(true)}
            className={`flex-shrink-0 whitespace-nowrap text-xs px-3 py-1.5 rounded-md ${custom || !lit ? 'bg-swift-strong text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>{c('custom')}</button>
        </div>
        {(custom || !lit) && (
          <>
            <input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputCls} />
            <span className="text-gray-400 text-sm inline-block rtl:rotate-180">→</span>
            <input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputCls} />
          </>
        )}
      </div>

      {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}
      {loading && !report && <div className="text-sm text-gray-500">{c('loading')}</div>}
      {report && (person
        ? <PersonView report={report} person={person} pal={pal} mode={mode} currency={business?.currency ?? 'KES'} canEdit={!!access?.edit}
            onBack={() => setWho('all')} onFix={(date) => setFixing({ person, date })} />
        : <TeamView report={report} pal={pal} mode={mode} currency={business?.currency ?? 'KES'} onPick={setWho} />)}

      {access?.edit && <NotMatchedPanel branchId={branchId} onChanged={refresh} reloadKey={tick} />}
      {access?.devices && <NewOnDevicePanel branchId={branchId} onChanged={refresh} reloadKey={tick} />}
      {access?.edit && <ShiftsPanel branchId={branchId} branches={branches} onChanged={refresh} />}
      {access?.devices && <PeoplePanel branchId={branchId} branches={branches} onChanged={refresh} canPin={!!access?.edit} reloadKey={tick} />}
      {access?.devices && <DevicesPanel branchId={branchId} branches={branches} />}
      {fixing && <FixDayDialog person={fixing.person} date={fixing.date} onClose={() => setFixing(null)} onChanged={refresh} />}
    </div>
  );
}

// ── All staff ──────────────────────────────────────────────────────────────────────────────────────────────────────
function SummaryCard({ label, value, sub, colour, testId }: { label: string; value: string; sub?: string; colour: string; testId?: string }) {
  return (
    <div className={`${card} relative overflow-hidden`} data-testid={testId}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: colour }} />
      <p className="text-xs font-medium text-gray-500 mt-1">{label}</p>
      <p className="text-2xl font-semibold tabular-nums mt-0.5" style={{ color: colour }} dir="ltr">{value}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-1">{sub}</p>}
    </div>
  );
}

function TeamView({ report, pal, mode, currency, onPick }: { report: AttReport; pal: AttendancePalette; mode: 'light' | 'dark'; currency: string; onPick: (k: string) => void }) {
  const ranked = report.people.filter((p) => p.totals.hours > 0);
  const height = Math.max(160, ranked.length * 30 + 40);
  const late = hasShifts(report);
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-2 gap-3 ${late ? 'md:grid-cols-5' : 'md:grid-cols-4'}`}>
        <SummaryCard label={w('teamHours')} value={hoursWords(report.team.hours, w)} colour={pal.cards.hours} testId="att-team-hours" />
        <SummaryCard label={w('peopleWorked')} value={String(report.team.people)} colour={pal.cards.days} />
        <SummaryCard label={w('missedOuts')} value={String(report.team.missedOuts)} sub={w('notCounted')} colour={pal.cards.missed} />
        {late && <SummaryCard label={w('lateArrivals')} value={String(report.team.lateDays ?? 0)} colour={pal.late} testId="att-team-late"
          sub={report.team.lateMinutes ? w('inAll', { time: hoursWords(report.team.lateMinutes / 60, w) }) : w('everyoneOnTime')} />}
        {report.payVisible && report.team.pay !== undefined
          ? <SummaryCard label={w('estimatedPay')} value={fmt.money(report.team.pay, currency)} sub={w('payHint')} colour={pal.cards.avg} testId="att-team-pay" />
          : <SummaryCard label={w('corrections')} value={String(report.team.corrections)} colour={pal.cards.corrections} />}
      </div>
      <section className={card}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('hoursByPerson')}</h3>
        <p className="text-xs text-gray-500 mb-2">{w('clickPerson')}</p>
        {ranked.length === 0 ? <p className="text-sm text-gray-500">{w('noHours')}</p> : (
          <div style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ranked.map((p) => ({ key: p.key, name: p.name, hours: p.totals.hours }))} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
                <CartesianGrid horizontal={false} stroke={pal.grid} />
                <XAxis type="number" tick={{ fontSize: 11, fill: mode === 'dark' ? '#9ca3af' : '#64748b' }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: mode === 'dark' ? '#d1d5db' : '#334155' }} />
                <Tooltip cursor={{ fill: mode === 'dark' ? '#1f2937' : '#f1f5f9' }} content={({ active, payload }: any) => {
                  // the card's own colours (owner, 2026-11-01: recharts' default is a white box on the dark page)
                  const p = active && payload?.[0]?.payload; if (!p) return null;
                  return <div data-testid="att-person-tip" className="text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 shadow">
                    <div className="font-semibold">{p.name}</div><div>{hoursWords(p.hours, w)}</div></div>;
                }} />
                <Bar dataKey="hours" radius={[0, 4, 4, 0]} maxBarSize={22} onClick={(d: any) => onPick(d?.key ?? d?.payload?.key)} style={{ cursor: 'pointer' }} {...noAnim}>
                  {ranked.map((p, i) => <Cell key={p.key} fill={i === 0 ? pal.accent : pal.ramp[Math.max(1, 4 - Math.min(3, Math.floor(i / 3)))]} />)}
                  <LabelList dataKey="hours" position="right" formatter={(v: any) => w('hShort', { h: Number(v).toFixed(1) })} style={{ fontSize: 11, fill: mode === 'dark' ? '#d1d5db' : '#334155' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('weekGrid')}</h3>
        <p className="text-xs text-gray-500 mb-2">{w('gridHelp')}{late ? w('gridHelpLate') : ''}{hasRoaming(report) ? w('gridHelpAway') : ''}.</p>
        <div className="overflow-x-auto">
          <table className="text-xs border-separate" style={{ borderSpacing: 3 }} data-testid="att-week-grid">
            <thead><tr>
              <th className="text-start font-medium text-gray-500 pe-2">{w('person')}</th>
              {report.dates.map((d) => <th key={d} className="font-medium text-gray-500 whitespace-nowrap px-1">{dayLabel(d, w)}</th>)}
              <th className="font-medium text-gray-500 ps-2 text-end">{c('total')}</th>
            </tr></thead>
            <tbody>
              {report.people.map((p) => (
                <tr key={p.key}>
                  <td className="pe-2 whitespace-nowrap"><button className="text-start text-gray-800 dark:text-gray-100 hover:underline" onClick={() => onPick(p.key)}>{p.name}</button>
                    {p.attendance_only && <span className="ms-1 text-[10px] text-gray-500">{w('attendanceOnlyParen')}</span>}</td>
                  {report.dates.map((d) => {
                    const h = p.daily[d] ?? 0; const miss = p.missing.includes(d); const wasLate = !!p.late?.includes(d);
                    const away = !!p.away?.includes(d); const awayName = away ? attBranchName(report, p.daily_branch?.[d]) : null;
                    return <td key={d} title={`${p.name} · ${d}: ${hoursWords(h, w)}${miss ? w('cellMissing') : ''}${wasLate ? w('cellLate') : ''}${awayName ? w('cellAt', { branch: awayName }) : ''}`}
                      data-late={wasLate || undefined} data-away={away || undefined}
                      className="relative text-center rounded tabular-nums" style={{ minWidth: 34, height: 26, background: heatColour(h, pal), color: heatInk(h, mode),
                        outline: miss ? `2px solid ${pal.missing}` : undefined, outlineOffset: -2,
                        boxShadow: wasLate ? `inset 0 -4px 0 ${pal.late}` : undefined }}>
                      {away && <span aria-hidden className="absolute rounded-full" style={{ top: 2, insetInlineEnd: 2, width: 6, height: 6, background: pal.cards.avg }} />}
                      {h ? h.toFixed(1) : ''}</td>;
                  })}
                  <td className="ps-2 text-end font-semibold tabular-nums text-gray-800 dark:text-gray-100">{p.totals.hours.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <HeatLegend pal={pal} late={late} away={hasRoaming(report)} />
      </section>
    </div>
  );
}

function HeatLegend({ pal, late = false, away = false }: { pal: AttendancePalette; late?: boolean; away?: boolean }) {
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const steps = [w('dayOff'), w('under4'), w('h4to6'), w('h6to8'), w('h8to10'), w('h10plus')];
  const colours = [pal.off, ...pal.ramp];
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500 mt-2">
      {steps.map((s, i) => <li key={s} className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ background: colours[i] }} />{s}</li>)}
      <li className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ outline: `2px solid ${pal.missing}`, outlineOffset: -2 }} />{w('missingOut')}</li>
      {late && <li className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ background: pal.off, boxShadow: `inset 0 -4px 0 ${pal.late}` }} />{w('late')}</li>}
      {away && <li className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded relative" style={{ background: pal.off }}><span className="absolute rounded-full" style={{ top: 1, insetInlineEnd: 1, width: 5, height: 5, background: pal.cards.avg }} /></span>{w('atAnotherBranch')}</li>}
    </ul>
  );
}

// ── One person ─────────────────────────────────────────────────────────────────────────────────────────────────────
function PersonView({ report, person, pal, mode, currency, canEdit, onBack, onFix }: {
  report: AttReport; person: AttPerson; pal: AttendancePalette; mode: 'light' | 'dark'; currency: string; canEdit: boolean; onBack: () => void; onFix: (date: string) => void;
}) {
  const [view, setView] = useState<'week' | 'month'>(preferredView(report.dates));
  useEffect(() => setView(preferredView(report.dates)), [report.dates]);
  const days = person.days ?? [];
  const byDate = new Map(days.map((d) => [d.date, d]));
  const t = person.totals;
  const late = hasShifts(report);
  // A628 roaming: show a Branch column on this person's days once they punched at a branch other than their home one
  const roamed = days.some((d) => (d.branches ?? []).some((b) => b.id !== person.branch_id));
  const homeName = person.branch_name ?? attBranchName(report, person.branch_id);
  const pinned = person.shift_id ? report.shifts?.find((s) => s.id === person.shift_id) ?? null : null;
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={`${btn} print:hidden`} onClick={onBack}><span className="inline-block rtl:rotate-180">←</span> {w('allStaff')}</button>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{person.name}</h2>
        {person.attendance_no !== null && <span className="text-xs text-gray-500">{w('deviceNumber', { no: person.attendance_no })}</span>}
        {homeName && <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500">{w('home', { branch: homeName })}</span>}
        {person.attendance_only && <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500">{w('attendanceOnly')}</span>}
        {pinned && <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500">{w('shiftChip', { name: pinned.name, times: shiftTimes(pinned, w) })}</span>}
      </div>
      <div className={`grid grid-cols-2 gap-3 ${late ? 'md:grid-cols-6' : 'md:grid-cols-5'}`}>
        <SummaryCard label={w('totalHours')} value={hoursWords(t.hours, w)} colour={pal.cards.hours} testId="att-hours"
          sub={report.payVisible && person.pay != null ? w('estimatedPayAmount', { amount: fmt.money(person.pay, currency) }) : undefined} />
        <SummaryCard label={w('daysWorked')} value={String(t.daysWorked)} colour={pal.cards.days} />
        <SummaryCard label={w('avgADay')} value={hoursWords(t.avgHours, w)} colour={pal.cards.avg} />
        <SummaryCard label={w('missedOuts')} value={String(t.missedOuts)} sub={w('notCounted')} colour={pal.cards.missed} />
        {late && <SummaryCard label={w('daysLate')} value={String(t.lateDays ?? 0)} colour={pal.late} testId="att-late"
          sub={t.lateMinutes ? w('inAll', { time: hoursWords(t.lateMinutes / 60, w) }) : w('alwaysOnTime')} />}
        <SummaryCard label={w('corrections')} value={String(t.corrections)} colour={pal.cards.corrections} />
      </div>
      <section className={card}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{view === 'week' ? w('hoursADay') : w('theMonth')}</h3>
          <div className="flex gap-1 print:hidden">
            <button className={view === 'week' ? btnMain : btn} onClick={() => setView('week')}>{w('week')}</button>
            <button className={view === 'month' ? btnMain : btn} onClick={() => setView('month')}>{w('month')}</button>
          </div>
        </div>
        {view === 'week' ? <WeekBars dates={report.dates} byDate={byDate} pal={pal} mode={mode} /> : <MonthCalendar dates={report.dates} byDate={byDate} pal={pal} mode={mode} />}
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">{w('dayByDay')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="att-day-list">
            <thead><tr className="text-start text-xs text-gray-500 border-b border-gray-200 dark:border-gray-800">
              <th className="py-1.5 pe-3">{w('day')}</th>{late && <th className="pe-3">{w('shift')}</th>}{roamed && <th className="pe-3">{c('branch')}</th>}<th className="pe-3">{w('firstIn')}</th><th className="pe-3">{w('lastOut')}</th><th className="pe-3 text-end">{w('hours')}</th><th className="pe-3">{w('check')}</th><th className="pe-3">{w('corrections')}</th>{canEdit && <th className="print:hidden" />}
            </tr></thead>
            <tbody>
              {days.length === 0 && <tr><td colSpan={10} className="py-3 text-gray-500">{w('noPunches')}</td></tr>}
              {days.map((d) => {
                const dayBranch = d.branches?.[0] ?? null; const awayHere = !!dayBranch && dayBranch.id !== person.branch_id;
                return (
                <tr key={d.date} className="border-b border-gray-100 dark:border-gray-800 align-top">
                  <td className="py-1.5 pe-3 whitespace-nowrap text-gray-800 dark:text-gray-100">{dayLabel(d.date, w)} <span className="text-gray-400 text-xs" dir="ltr">{d.date}</span></td>
                  {late && <td className="pe-3 text-xs whitespace-nowrap text-gray-600 dark:text-gray-300">{d.shift ? <>{d.shift.name} <span className="text-gray-400">{clockOf(d.shift.start_min)}</span></> : '—'}</td>}
                  {roamed && <td className={`pe-3 text-xs whitespace-nowrap ${awayHere ? 'text-amber-700 dark:text-amber-300 font-medium' : 'text-gray-600 dark:text-gray-300'}`} title={awayHere ? w('awayFrom', { home: homeName ?? w('homeWord') }) : undefined}>{dayBranch ? (dayBranch.name ?? '—') : '—'}</td>}
                  <td className="pe-3 tabular-nums" dir="ltr">{clockEAT(d.firstIn)}</td>
                  <td className="pe-3 tabular-nums" dir="ltr">{clockEAT(d.lastOut)}</td>
                  <td className="pe-3 text-end tabular-nums font-medium">{hoursWords(d.hours, w)}</td>
                  <td className="pe-3 text-xs">
                    {d.missingOut && <span className="inline-block px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 me-1">{w('missingOut')}</span>}
                    {(d.lateMin ?? 0) > 0 && <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 me-1" data-testid="att-late-badge">{lateWords(d.lateMin, w)}</span>}
                    {d.long && <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300">{w('longShift')}</span>}
                  </td>
                  <td className="pe-3 text-xs text-gray-600 dark:text-gray-300">
                    {d.corrections.map((c) => (
                      <div key={c.id}>{c.kind === 'added' ? w('corrAdded', { time: clockEAT(c.at) }) : c.kind === 'moved' ? w('corrMoved', { was: clockEAT(c.was), time: clockEAT(c.at) }) : w('corrRemoved', { time: clockEAT(c.was) })}
                        {' — '}{c.reason}{c.byName ? ` (${c.byName}, ${fmt.dateShort(c.when)})` : ''}</div>
                    ))}
                  </td>
                  {canEdit && <td className="print:hidden"><button className={btn} onClick={() => onFix(d.date)}>{w('fix')}</button></td>}
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {canEdit && <button className={`${btn} mt-2 print:hidden`} onClick={() => onFix(report.to)}>{w('addMissed')}</button>}
      </section>
    </div>
  );
}

function WeekBars({ dates, byDate, pal, mode }: { dates: string[]; byDate: Map<string, AttDay>; pal: AttendancePalette; mode: 'light' | 'dark' }) {
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const data = dates.map((d) => { const x = byDate.get(d); return { date: d, label: dayLabel(d, w), hours: x?.hours ?? 0, inT: clockEAT(x?.firstIn), outT: clockEAT(x?.lastOut), missing: !!x?.missingOut }; });
  return (
    <div style={{ height: 240 }} data-testid="att-week-bars">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 22, right: 8, bottom: 4, left: -16 }}>
          <CartesianGrid vertical={false} stroke={pal.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: mode === 'dark' ? '#9ca3af' : '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: mode === 'dark' ? '#9ca3af' : '#64748b' }} />
          <Tooltip content={({ active, payload }: any) => {
            const p = active && payload?.[0]?.payload; if (!p) return null;
            return <div className="text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded px-2 py-1 shadow">
              <div className="font-semibold">{p.label}</div><div>{hoursWords(p.hours, w)}</div><div>{w('tipInOut', { inT: p.inT, outT: p.outT })}</div>
              {p.missing && <div style={{ color: pal.missing }}>{w('missingOut')}</div>}</div>;
          }} />
          <Bar dataKey="hours" radius={[4, 4, 0, 0]} maxBarSize={36} {...noAnim}>
            {data.map((d) => <Cell key={d.date} fill={d.hours ? pal.accent : pal.off}
              stroke={d.missing ? pal.missing : undefined} strokeWidth={d.missing ? 2 : 0} />)}
            <LabelList dataKey="inT" position="top" formatter={(v: any) => (v === '—' ? '' : v)} style={{ fontSize: 10, fill: mode === 'dark' ? '#9ca3af' : '#64748b' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function MonthCalendar({ dates, byDate, pal, mode }: { dates: string[]; byDate: Map<string, AttDay>; pal: AttendancePalette; mode: 'light' | 'dark' }) {
  const weeks = monthGrid(dates);
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  return (
    <div data-testid="att-month">
      <div className="grid grid-cols-7 gap-1 text-[11px] text-gray-500 mb-1">{[0, 1, 2, 3, 4, 5, 6].map((d) => <div key={d} className="text-center">{w(weekdayWord(d))}</div>)}</div>
      {weeks.map((wk, i) => (
        <div key={i} className="grid grid-cols-7 gap-1 mb-1">
          {wk.map((d, j) => {
            if (!d) return <div key={j} />;
            const x = byDate.get(d); const h = x?.hours ?? 0;
            return <div key={d} title={`${d}: ${hoursWords(h, w)}${x ? w('monthTip', { inT: clockEAT(x.firstIn), outT: clockEAT(x.lastOut) }) : ''}`}
              className="rounded-md p-1 h-14 flex flex-col justify-between" style={{ background: heatColour(h, pal), color: heatInk(h, mode),
                outline: x?.missingOut ? `2px solid ${pal.missing}` : undefined, outlineOffset: -2 }}>
              <span className="text-[10px] opacity-80">{Number(d.slice(8))}</span>
              <span className="text-xs font-semibold tabular-nums text-end">{h ? w('hShort', { h: h.toFixed(1) }) : ''}</span>
            </div>;
          })}
        </div>
      ))}
      <HeatLegend pal={pal} />
    </div>
  );
}

// ── Fix a day (attendance.edit) ────────────────────────────────────────────────────────────────────────────────────
interface PunchRow { id: string; recorded_at: string; source: string; reason: string | null; voided_at: string | null; void_reason: string | null }
function FixDayDialog({ person, date, onClose, onChanged }: { person: AttPerson; date: string; onClose: () => void; onChanged: () => void }) {
  const [rows, setRows] = useState<PunchRow[]>([]);
  const [why, setWhy] = useState('');
  const [time, setTime] = useState('08:00');
  const [day, setDay] = useState(date);
  const [err, setErr] = useState('');
  const q = person.person_id ? `person=${person.person_id}` : `user=${person.user_id}`;
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const load = useCallback(() => { api.get<{ punches: PunchRow[] }>(`/api/attendance/punches?${q}&date=${day}`).then((r) => setRows(r.punches)).catch((e) => setErr(e?.message ?? '')); }, [q, day]);
  useEffect(load, [load]);
  const at = () => new Date(`${day}T${time}:00+03:00`).toISOString();
  const run = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); setWhy(''); load(); onChanged(); } catch (e: any) { setErr(e?.message ?? w('couldNotSave')); } };
  const target = person.person_id ? { person_id: person.person_id } : { user_id: person.user_id };
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 print:hidden" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-gray-900 rounded-xl max-w-lg w-full p-4 space-y-3 border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-gray-900 dark:text-white">{w('fixTitle', { name: person.name })}</h3><button className={btn} onClick={onClose}>{c('close')}</button></div>
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={inputCls} />
        <ul className="text-sm space-y-1">
          {rows.length === 0 && <li className="text-gray-500">{w('noPunchesDay')}</li>}
          {rows.map((r) => (
            <li key={r.id} className={`flex items-center justify-between gap-2 ${r.voided_at ? 'line-through text-gray-400' : ''}`}>
              <span className="tabular-nums"><span dir="ltr">{clockEAT(r.recorded_at)}</span> <span className="text-xs text-gray-500">{r.source === 'device' ? w('srcDevice') : r.source === 'correction' ? w('srcAdded', { reason: r.reason ?? '' }) : w('srcPin')}</span>
                {r.voided_at && <span className="text-xs"> — {r.void_reason}</span>}</span>
              {!r.voided_at && <span className="flex gap-1">
                <button className={btn} disabled={why.trim().length < 3} onClick={() => run(() => api.post(`/api/attendance/punches/${r.id}/move`, { at: at(), reason: why }))}>{w('moveTo', { time })}</button>
                <button className={btn} disabled={why.trim().length < 3} onClick={() => run(() => api.post(`/api/attendance/punches/${r.id}/remove`, { reason: why }))}>{c('remove')}</button>
              </span>}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          <input placeholder={w('whyReq')} value={why} onChange={(e) => setWhy(e.target.value)} className={`${inputCls} flex-1 min-w-[10rem]`} />
          <button className={btnMain} disabled={why.trim().length < 3} onClick={() => run(() => api.post('/api/attendance/punches', { ...target, at: at(), reason: why }))}>{w('addPunch')}</button>
        </div>
        <p className="text-[11px] text-gray-500">{w('originalKept')}</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}

// ── Not matched (attendance.edit) ──────────────────────────────────────────────────────────────────────────────────
interface Unmatched { device_user_id: string; attendance_no: number | null; punches: number; first: string; last: string; devices: string[]; name_on_device: string | null }
interface PeopleAnswer { people: Array<{ id: string; name: string; attendance_no: number; branch_id: string | null; user_id: string | null; active: boolean; attendance_only: boolean; shift_id?: string | null }>; staff_without_number: Array<{ user_id: string; name: string; branch_id: string | null }>; next_number: number }
function usePeople(branchId: string, tick: number) {
  const [p, setP] = useState<PeopleAnswer | null>(null);
  useEffect(() => { api.get<PeopleAnswer>(`/api/attendance/people?branch_id=${branchId || 'all'}`).then(setP).catch(() => setP(null)); }, [branchId, tick]);
  return p;
}
function LinkPicker({ people, onLink }: { people: PeopleAnswer | null; onLink: (body: Record<string, unknown>) => void }) {
  const [v, setV] = useState('');
  const [name, setName] = useState('');
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  return (
    <span className="flex flex-wrap gap-1 items-center">
      <select value={v} onChange={(e) => setV(e.target.value)} className={inputCls} aria-label={w('linkTo')}>
        <option value="">{w('linkToDots')}</option>
        <optgroup label={w('staffNoNumber')}>{(people?.staff_without_number ?? []).map((s) => <option key={s.user_id} value={`u:${s.user_id}`}>{s.name}</option>)}</optgroup>
        <optgroup label={w('peopleOnDevices')}>{(people?.people ?? []).filter((x) => x.active).map((x) => <option key={x.id} value={`p:${x.id}`}>{w('nowNo', { name: x.name, no: x.attendance_no })}</option>)}</optgroup>
        <option value="new">{w('newPersonNoSignIn')}</option>
      </select>
      {v === 'new' && <input placeholder={w('theirName')} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />}
      <button className={btnMain} disabled={!v || (v === 'new' && !name.trim())}
        onClick={() => onLink(v === 'new' ? { name } : v.startsWith('u:') ? { user_id: v.slice(2) } : { person_id: v.slice(2) })}>{w('link')}</button>
    </span>
  );
}
function NotMatchedPanel({ branchId, onChanged, reloadKey = 0 }: { branchId: string; onChanged: () => void; reloadKey?: number }) {
  const [rows, setRows] = useState<Unmatched[]>([]);
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState('');
  // reloadKey: a sibling panel changed things (e.g. "Bring in all" imported these very numbers) — refetch so the list reflects it
  const key = tick + reloadKey * 1000;
  const people = usePeople(branchId, key);
  const { branches } = useBranch();
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  useEffect(() => { api.get<{ unmatched: Unmatched[] }>(`/api/attendance/unmatched?branch_id=${branchId || 'all'}`).then((r) => setRows(r.unmatched)).catch(() => setRows([])); }, [branchId, key]);
  if (!rows.length) return null;
  return (
    <section className={`${card} print:hidden`} data-testid="att-not-matched">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('notMatched')}</h3>
      <p className="text-xs text-gray-500 mb-2">{w('notMatchedHelp')}</p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.device_user_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><b>{r.device_user_id}</b>{r.name_on_device ? ` · ${r.name_on_device}` : ''} <span className="text-xs text-gray-500">{w('punchesRange', { count: r.punches, from: fmt.dateShort(r.first), to: fmt.dateShort(r.last) })}{r.devices.length ? w('onDevices', { devices: r.devices.join(', ') }) : ''}</span></span>
            <LinkPicker people={people} onLink={async (b) => {
              setErr('');
              try { await api.post('/api/attendance/unmatched/link', { device_user_id: r.device_user_id, branch_id: branchId || branches[0]?.id, ...b }); setTick((t) => t + 1); onChanged(); }
              catch (e: any) { setErr(e?.message ?? w('couldNotLink')); }
            }} />
          </li>
        ))}
      </ul>
      {err && <p className="text-sm text-red-600 mt-2">{err}</p>}
    </section>
  );
}

// ── New on the device (attendance.devices) ─────────────────────────────────────────────────────────────────────────
interface DeviceUserRow { device_user_id: string; name: string | null; device_id: string; device_name: string | null; admin: boolean; linkable: boolean }
/** A person's number that, on a device, belongs to someone else (a device bought before ZapTill keeps its own people). */
interface ClashRow { device_id: string; device_name: string | null; device_user_id: string; name_on_device: string | null; admin: boolean; person_id: string; person_name: string }
function NewOnDevicePanel({ branchId, onChanged, reloadKey = 0 }: { branchId: string; onChanged: () => void; reloadKey?: number }) {
  const [rows, setRows] = useState<DeviceUserRow[]>([]);
  const [clashes, setClashes] = useState<ClashRow[]>([]);
  const [fixNo, setFixNo] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState('');
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState('');
  // reloadKey: a sibling panel changed things (e.g. a number linked under "Not matched") — refetch so this list reflects it
  const key = tick + reloadKey * 1000;
  const people = usePeople(branchId, key);
  const { branches } = useBranch();
  // A628: how many we can bring in at once — new device users that are a plain numeric user (not a device admin)
  const bulkCount = rows.filter((r) => r.linkable && !r.admin).length;
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  useEffect(() => {
    api.get<{ new_on_device: DeviceUserRow[]; clashes?: ClashRow[] }>(`/api/attendance/device-users?branch_id=${branchId || 'all'}`)
      .then((r) => { setRows(r.new_on_device); setClashes(r.clashes ?? []); }).catch(() => { setRows([]); setClashes([]); });
  }, [branchId, key]);
  if (!rows.length && !clashes.length && !note) return null;   // keep showing the "Brought in N" note even once the list has cleared
  return (
    <section className={`${card} print:hidden`} data-testid="att-new-on-device">
      {clashes.length > 0 && (
        <div className="mb-4" data-testid="att-clashes">
          <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-400">{w('numberClash')}</h3>
          <p className="text-xs text-gray-500 mb-2">{w('clashHelp')}</p>
          <ul className="space-y-2">
            {clashes.map((c) => {
              const k = `${c.device_id}|${c.device_user_id}`;
              return (
                <li key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{w('clashLine', { no: c.device_user_id, device: c.device_name ?? w('theDevice'), nameOnDevice: c.name_on_device || w('noName'), admin: c.admin ? w('aDeviceAdmin') : '', person: c.person_name })}</span>
                  <span className="flex items-center gap-1">
                    <input className="w-24 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1 text-sm" inputMode="numeric" placeholder={w('theirNumber')}
                      value={fixNo[k] ?? ''} onChange={(e) => setFixNo({ ...fixNo, [k]: e.target.value.replace(/\D/g, '') })} aria-label={w('numberOnDevice', { name: c.person_name })} />
                    <button className={btn} disabled={!fixNo[k]} onClick={async () => {
                      setErr('');
                      try { await api.patch(`/api/attendance/people/${c.person_id}`, { attendance_no: Number(fixNo[k]) }); setTick((t) => t + 1); onChanged(); }
                      catch (e: any) { setErr(e?.message ?? w('couldNotSave')); }
                    }}>{w('giveThisNumber', { name: c.person_name })}</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {rows.length > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('newOnDevice')}</h3>
        {bulkCount > 1 && (
          <button className={btnMain} disabled={importing} data-testid="att-import-all" onClick={async () => {
            setImporting(true); setErr(''); setNote('');
            try {
              const r = await api.post<{ imported: number; skipped: Array<{ reason: string }> }>(`/api/attendance/device-users/import?branch_id=${branchId || 'all'}`, {});
              setNote(`${w('broughtIn', { count: r.imported })}${r.skipped?.length ? w('skipped', { count: r.skipped.length }) : ''}${w('broughtInTail')}`);
              setTick((t) => t + 1); onChanged();
            } catch (e: any) { setErr(e?.message ?? w('couldNotBringIn')); }
            finally { setImporting(false); }
          }}>{importing ? w('bringingIn') : w('bringInAll', { count: bulkCount })}</button>
        )}
      </div>
      <p className="text-xs text-gray-500 mb-2">{w('newOnDeviceHelp')}</p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={`${r.device_id}|${r.device_user_id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{w('newOnDeviceLine', { no: r.device_user_id })}{r.name ? ` · ${r.name}` : ''} <span className="text-xs text-gray-500">({r.device_name ?? w('deviceWord')}{r.admin ? w('aDeviceAdminComma') : ''})</span></span>
            {r.linkable ? <LinkPicker people={people} onLink={async (b) => {
              setErr('');
              try { await api.post('/api/attendance/device-users/link', { device_user_id: r.device_user_id, branch_id: branchId || branches[0]?.id, ...b }); setTick((t) => t + 1); onChanged(); }
              catch (e: any) { setErr(e?.message ?? w('couldNotLink')); }
            }} /> : <span className="text-xs text-gray-500">{w('onlyNumeric')}</span>}
          </li>
        ))}
      </ul>
      </>}
      {note && <p className="text-xs text-gray-600 dark:text-gray-300 mb-2" data-testid="att-import-note">{note}</p>}
      {err && <p className="text-sm text-red-600 mt-2">{err}</p>}
    </section>
  );
}

// ── People and device numbers (attendance.devices) ─────────────────────────────────────────────────────────────────
// ── Shifts (A616, attendance.edit) ─────────────────────────────────────────────────────────────────────────────────
function useShifts(branchId: string, tick: number): AttWorkShift[] | null {
  const [s, setS] = useState<AttWorkShift[] | null>(null);
  useEffect(() => { api.get<{ shifts: AttWorkShift[] }>(`/api/attendance/shifts?branch_id=${branchId || 'all'}`).then((r) => setS(r.shifts)).catch(() => setS([])); }, [branchId, tick]);
  return s;
}
const NEW_SHIFT = { name: '', start: '09:00', end: '17:00', grace: '10' };

function ShiftsPanel({ branchId, branches, onChanged }: { branchId: string; branches: Array<{ id: string; name: string }>; onChanged: () => void }) {
  const [tick, setTick] = useState(0);
  const shifts = useShifts(branchId, tick);
  const [open, setOpen] = useState(false);
  const [br, setBr] = useState(branchId || branches[0]?.id || '');
  useEffect(() => { if (branchId) setBr(branchId); }, [branchId]);
  const [f, setF] = useState(NEW_SHIFT);
  const [editing, setEditing] = useState<string | null>(null);
  const [ending, setEnding] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [err, setErr] = useState('');
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); setTick((t) => t + 1); onChanged(); } catch (e: any) { setErr(e?.message ?? w('couldNotSave')); } };
  const mine = (shifts ?? []).filter((s) => s.branch_id === br);
  const others = branches.filter((b) => b.id !== br && (shifts ?? []).some((s) => s.branch_id === b.id));
  const bn = branches.find((b) => b.id === br)?.name ?? '';
  const save = () => act(async () => {
    const body = { name: f.name, start: f.start, end: f.end, grace: Number(f.grace) };
    if (editing) await api.patch(`/api/attendance/shifts/${editing}`, body); else await api.post('/api/attendance/shifts', { ...body, branch_id: br });
    setF(NEW_SHIFT); setEditing(null);
  });
  return (
    <section className={`${card} print:hidden`} data-testid="att-shifts">
      <button className="flex w-full items-center justify-between" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('shifts')}</h3>
        <span className="text-xs text-gray-500">{shifts ? w('atBranchCount', { count: mine.length, branch: bn || w('thisBranch') }) : ''} {open ? '▲' : '▼'}</span>
      </button>
      {open && shifts && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-gray-500">
            {w('shiftsHelp')}
          </p>
          {!branchId && branches.length > 1 && (
            <select value={br} onChange={(e) => { setBr(e.target.value); setEditing(null); setF(NEW_SHIFT); }} className={inputCls} aria-label={c('branch')}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <table className="w-full text-sm">
            <thead><tr className="text-start text-xs text-gray-500"><th className="py-1">{w('shift')}</th><th>{w('times')}</th><th>{w('grace')}</th><th /></tr></thead>
            <tbody>
              {mine.length === 0 && <tr><td colSpan={4} className="py-2 text-gray-500">{w('noShiftsAt', { branch: bn || w('thisBranch') })}</td></tr>}
              {mine.map((s) => (
                <tr key={s.id} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-1 text-gray-800 dark:text-gray-100">{s.name}</td>
                  <td className="tabular-nums">{shiftTimes(s, w)}</td>
                  <td className="tabular-nums">{w('graceMin', { m: s.grace_min })}</td>
                  <td className="text-end whitespace-nowrap">
                    <button className={btn} onClick={() => { setEditing(s.id); setF({ name: s.name, start: clockOf(s.start_min), end: clockOf(s.end_min), grace: String(s.grace_min) }); }}>{w('change')}</button>{' '}
                    {ending === s.id
                      ? <button className={btn} onClick={() => act(async () => { await api.delete(`/api/attendance/shifts/${s.id}`); setEnding(null); })}>{w('yesEndIt')}</button>
                      : <button className={btn} onClick={() => setEnding(s.id)}>{w('end')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-gray-500 flex flex-col gap-1">{c('name')}
              <input placeholder={w('shiftNamePh')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`${inputCls} w-44`} /></label>
            <label className="text-xs text-gray-500 flex flex-col gap-1">{w('starts')}
              <input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={inputCls} /></label>
            <label className="text-xs text-gray-500 flex flex-col gap-1">{w('ends')}
              <input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className={inputCls} /></label>
            <label className="text-xs text-gray-500 flex flex-col gap-1">{w('graceMinLabel')}
              <input type="number" min={0} max={120} value={f.grace} onChange={(e) => setF({ ...f, grace: e.target.value })} className={`${inputCls} w-20`} /></label>
            <button className={btnMain} disabled={!f.name.trim() || !f.start || !f.end || !br} onClick={save}>{editing ? c('saveChanges') : bn ? w('addShiftAt', { branch: bn }) : w('addShift')}</button>
            {editing && <button className={btn} onClick={() => { setEditing(null); setF(NEW_SHIFT); }}>{c('cancel')}</button>}
          </div>
          {others.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-gray-500">{w('copyShiftsOf')}</span>
              <select value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} aria-label={w('copyFrom')}>
                <option value="">{w('anotherBranch')}</option>
                {others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <button className={btn} disabled={!from} onClick={() => act(async () => { await api.post('/api/attendance/shifts/copy', { from_branch_id: from, to_branch_id: br }); setFrom(''); })}>{w('copyTo', { branch: bn })}</button>
            </div>
          )}
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
      )}
    </section>
  );
}

/** A628 roaming: enrol an existing person onto ANOTHER branch's device, so their punches there are recognised. The
 *  fingerprint is still registered once at that device — this only creates the slot (number + name). */
function EnrolCell({ person, branches, onDone }: { person: { id: string; name: string; branch_id: string | null }; branches: Array<{ id: string; name: string }>; onDone: () => void }) {
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const others = branches.filter((b) => b.id !== person.branch_id);
  if (others.length === 0) return null;
  const go = async () => {
    setMsg(''); setBusy(true);
    try {
      await api.post(`/api/attendance/people/${person.id}/enroll`, { branch_id: to });
      setMsg(w('enrolAdded', { name: person.name, branch: branches.find((b) => b.id === to)?.name ?? w('theBranch') })); setTo(''); onDone();
    } catch (e: any) { setMsg(e?.message ?? w('couldNotEnrol')); }
    finally { setBusy(false); }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <select value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} py-1 text-xs`} aria-label={w('alsoEnrolAria', { name: person.name })}>
        <option value="">{w('alsoEnrolAt')}</option>
        {others.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <button className={btn} disabled={!to || busy} onClick={go}>{w('enrol')}</button>
      {msg && <span className="text-[11px] text-gray-500 max-w-[16rem]">{msg}</span>}
    </span>
  );
}

function PeoplePanel({ branchId, branches, onChanged, canPin = false, reloadKey = 0 }: {
  branchId: string; branches: Array<{ id: string; name: string }>; onChanged: () => void; canPin?: boolean; reloadKey?: number;
}) {
  const [tick, setTick] = useState(0);
  const people = usePeople(branchId, tick + reloadKey * 1000);
  const shifts = useShifts(branchId, reloadKey);
  const [name, setName] = useState('');
  const [br, setBr] = useState(branchId || branches[0]?.id || '');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const act = async (f: () => Promise<unknown>) => { setErr(''); try { await f(); setTick((t) => t + 1); onChanged(); } catch (e: any) { setErr(e?.message ?? w('couldNotSave')); } };
  const bn = (id: string | null) => branches.find((b) => b.id === id)?.name ?? '—';
  return (
    <section className={`${card} print:hidden`} data-testid="att-people">
      <button className="flex w-full items-center justify-between" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('peopleNumbers')}</h3>
        <span className="text-xs text-gray-500">{people ? w('peopleCount', { count: people.people.filter((p) => p.active).length, next: people.next_number }) : ''} {open ? '▲' : '▼'}</span>
      </button>
      {open && people && (
        <div className="mt-3 space-y-3">
          {people.staff_without_number.length > 0 && (
            <div className="text-sm">
              <p className="text-xs text-gray-500 mb-1">{w('staffNoDeviceNo')}</p>
              <div className="flex flex-wrap gap-1">{people.staff_without_number.map((s) => (
                <button key={s.user_id} className={btn} onClick={() => act(() => api.post('/api/attendance/people', { user_id: s.user_id, branch_id: s.branch_id ?? br }))}>{w('giveNumber', { name: s.name, no: people.next_number })}</button>
              ))}</div>
            </div>
          )}
          <table className="w-full text-sm">
            <thead><tr className="text-start text-xs text-gray-500"><th className="py-1">{w('no')}</th><th>{c('name')}</th><th>{w('homeBranch')}</th><th>{w('kind')}</th>{canPin && <th>{w('shift')}</th>}<th /></tr></thead>
            <tbody>{people.people.map((p) => (
              <tr key={p.id} className={`border-t border-gray-100 dark:border-gray-800 ${p.active ? '' : 'text-gray-400'}`}>
                <td className="py-1 tabular-nums">{p.attendance_no}</td><td>{p.name}</td><td>{bn(p.branch_id)}</td>
                <td className="text-xs">{p.attendance_only ? w('attendanceOnlyNoSignIn') : w('staffKind')}</td>
                {canPin && <td>
                  <select value={p.shift_id ?? ''} aria-label={w('shiftAria', { name: p.name })} className={`${inputCls} py-1 text-xs`}
                    onChange={(e) => act(() => api.put(`/api/attendance/people/${p.id}/shift`, { shift_id: e.target.value || null }))}>
                    <option value="">{w('nearestEachDay')}</option>
                    {(shifts ?? []).filter((s) => s.branch_id === p.branch_id).map((s) => <option key={s.id} value={s.id}>{s.name} {shiftTimes(s, w)}</option>)}
                  </select>
                </td>}
                <td className="text-end"><div className="flex items-center justify-end gap-2 flex-wrap">
                  {p.active && <EnrolCell person={p} branches={branches} onDone={() => { setTick((t) => t + 1); onChanged(); }} />}
                  {p.attendance_only && <button className={btn} onClick={() => act(() => api.patch(`/api/attendance/people/${p.id}`, { active: !p.active }))}>{p.active ? w('deactivate') : w('bringBack')}</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
          <div className="flex flex-wrap items-center gap-2">
            <input placeholder={w('personNamePh')} value={name} onChange={(e) => setName(e.target.value)} className={`${inputCls} flex-1 min-w-[12rem]`} />
            {branches.length > 1 && <select value={br} onChange={(e) => setBr(e.target.value)} className={inputCls}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
            <button className={btnMain} disabled={!name.trim() || !br} onClick={() => act(async () => { await api.post('/api/attendance/people', { name, branch_id: br }); setName(''); })}>{w('addPersonNoSignIn', { no: people.next_number })}</button>
          </div>
          <p className="text-[11px] text-gray-500">{w('noSignInHelp')}</p>
          {branches.length > 1 && <p className="text-[11px] text-gray-500">{w('homeBranchHelp')}</p>}
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
      )}
    </section>
  );
}

// ── Devices (attendance.devices) ───────────────────────────────────────────────────────────────────────────────────
interface DeviceRow { id: string; branch_id: string; name: string; ip: string; port: number; serial: string | null; model: string | null; firmware: string | null; last_pull_at: string | null; last_error: string | null; clock_drift_s: number | null; users_on_device: number | null; pending_actions: number; failed_actions: number; comm_key_set: boolean; poll_mode: 'branch_server' | 'cloud_direct' }
function DevicesPanel({ branchId, branches }: { branchId: string; branches: Array<{ id: string; name: string }> }) {
  const ago = useWords(DAILY_WHEN_WORDS);
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', ip: '', port: '4370', comm_key: '', branch_id: branchId || branches[0]?.id || '', poll_mode: 'branch_server' as 'branch_server' | 'cloud_direct' });
  const [err, setErr] = useState('');
  const w = useWords(PEOPLE_ATTENDANCE_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  useEffect(() => { api.get<{ devices: DeviceRow[] }>(`/api/attendance/devices?branch_id=${branchId || 'all'}`).then((r) => setRows(r.devices)).catch(() => setRows([])); }, [branchId, tick]);
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); setTick((t) => t + 1); } catch (e: any) { setErr(e?.message ?? w('couldNotSave')); } };
  // A614: one device per branch — a device is added only to a branch that has none (the cloud refuses a second).
  const taken = new Set(rows.map((d) => d.branch_id));
  const free = (branchId ? branches.filter((b) => b.id === branchId) : branches).filter((b) => !taken.has(b.id));
  const addTo = free.some((b) => b.id === f.branch_id) ? f.branch_id : free[0]?.id ?? '';
  return (
    <section className={`${card} print:hidden`} data-testid="att-devices">
      <button className="flex w-full items-center justify-between" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{w('devices')}</h3>
        <span className="text-xs text-gray-500">{w('setUpN', { count: rows.length })} {open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {rows.map((d) => (
            <div key={d.id} className="flex flex-wrap items-start justify-between gap-2 text-sm border-t border-gray-100 dark:border-gray-800 pt-2">
              <div>
                <div className="font-medium text-gray-900 dark:text-white">{d.name} <span className="text-xs text-gray-500" dir="ltr">{d.ip}:{d.port}{d.model ? ` · ${d.model}` : ''}{d.serial ? ` · ${d.serial}` : ''}</span>
                  {d.poll_mode === 'cloud_direct' && <span className="ms-2 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" title={w('readByCloudTitle')}>{w('readOverInternet')}</span>}
                </div>
                <div className="text-xs text-gray-500">
                  {d.last_pull_at ? w('lastRead', { when: fmt.relative(d.last_pull_at, Date.now(), ago) })
                    : d.poll_mode === 'cloud_direct' ? w('notReadCloud')
                    : w('notReadBranch')}
                  {d.users_on_device != null ? w('usersOnIt', { count: d.users_on_device }) : ''}
                  {d.clock_drift_s != null && Math.abs(d.clock_drift_s) >= 60 ? w('clockOff', { m: Math.round(d.clock_drift_s / 60) }) : ''}
                  {d.pending_actions ? w('waitingWrite', { count: d.pending_actions }) : ''}
                </div>
                {d.last_error && <div className="text-xs text-red-600">{w('lastProblem', { error: d.last_error })}</div>}
                {d.failed_actions > 0 && <div className="text-xs text-red-600">{w('failedWrites', { count: d.failed_actions })}</div>}
              </div>
              <button className={btn} onClick={() => act(() => api.delete(`/api/attendance/devices/${d.id}`))}>{c('remove')}</button>
            </div>
          ))}
          {!free.length ? (
            <p data-testid="att-one-device" className="text-xs text-gray-500 border-t border-gray-100 dark:border-gray-800 pt-2">
              {branchId || branches.length === 1 ? w('thisBranchHasDevice') : w('eachBranchHasDevice')} {w('oneDevice')}
            </p>
          ) : (
          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-gray-800 pt-2">
            <input placeholder={w('deviceNamePh')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} />
            <input placeholder={f.poll_mode === 'cloud_direct' ? w('publicAddressPh') : w('addressPh')} value={f.ip} onChange={(e) => setF({ ...f, ip: e.target.value })} className={inputCls} />
            <input placeholder={w('port')} value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} className={`${inputCls} w-20`} />
            <input placeholder={w('commKeyPh')} value={f.comm_key} onChange={(e) => setF({ ...f, comm_key: e.target.value })} className={`${inputCls} w-36`} />
            <select data-testid="att-device-mode" value={f.poll_mode} onChange={(e) => setF({ ...f, poll_mode: e.target.value as 'branch_server' | 'cloud_direct' })} className={inputCls}>
              <option value="branch_server">{w('modeBranch')}</option>
              <option value="cloud_direct">{w('modeCloud')}</option>
            </select>
            {free.length > 1 && <select value={addTo} onChange={(e) => setF({ ...f, branch_id: e.target.value })} className={inputCls}>{free.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
            <button className={btnMain} disabled={!f.name.trim() || !f.ip.trim() || !addTo}
              onClick={() => act(async () => { await api.post('/api/attendance/devices', { ...f, branch_id: addTo, port: Number(f.port) || 4370, comm_key: f.comm_key ? Number(f.comm_key) : 0 }); setF({ ...f, name: '', ip: '' }); })}>{w('addDevice')}</button>
          </div>
          )}
          {f.poll_mode === 'cloud_direct' && free.length > 0 && (
            <p data-testid="att-cloud-warning" className="text-[11px] text-amber-700 dark:text-amber-400">
              {w('cloudWarning')}
            </p>
          )}
          <p className="text-[11px] text-gray-500">{w('devicesHelp')}</p>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
      )}
    </section>
  );
}
