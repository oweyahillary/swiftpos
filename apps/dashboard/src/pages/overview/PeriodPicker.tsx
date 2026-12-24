/**
 * PeriodPicker — the "which day(s)?" control on the Overview. Shows the current window and opens a small menu of presets
 * (Today · live, Yesterday, Last 7 / 30 days, This month), a native date input to jump to any single day (a calendar), and
 * a From / To custom range. Mobile-first: each date input opens the OS calendar on the owner phone. Pure presentation over
 * periods.ts; the parent owns the selected period. On the phone it sits ABOVE the hero card so this menu is never clipped.
 */
import { useState, useRef, useEffect } from 'react';
import { type Period, customDayPeriod, customRangePeriod, PRESET_WORD } from './periods';
import { useWords } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_OVERVIEW_WORDS } from '@zaptill/core/words/office/daily/overview';

export default function PeriodPicker({ period, presets, onChange, align = 'left' }: {
  period: Period;
  presets: Period[];
  onChange: (p: Period) => void;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const w = useWords(DAILY_OVERVIEW_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A preset reads its word; a picked day or range reads its dates.
  const labelOf = (p: Period) => (p.key in PRESET_WORD ? c(PRESET_WORD[p.key as keyof typeof PRESET_WORD]) : p.label);
  const ref = useRef<HTMLDivElement>(null);
  const todayMax = presets[0]?.to;   // the 'today' preset's date — no picking the future
  const isDay = period.key.startsWith('day:');     // a single picked day (fills the "Pick a day" input)
  const isRange = period.key.startsWith('range:');  // a custom From–To range (seeds the range inputs)
  // The From / To inputs the owner is composing. Seeded from the current period if it is already a range.
  const [rFrom, setRFrom] = useState(isRange ? period.from : '');
  const [rTo, setRTo]     = useState(isRange ? period.to   : '');

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pick = (p: Period) => { onChange(p); setOpen(false); };

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-gray-300 rounded-full ps-2.5 pe-2 py-1 bg-white/5 active:bg-white/10 border border-white/10 transition-colors">
        {period.live ? (
          <span className="w-[7px] h-[7px] rounded-full bg-green-400 ring-4 ring-green-400/20" />
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        )}
        <span className="truncate max-w-[56vw]">{period.live ? w('todayLive') : labelOf(period)}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden
          className={`transition-transform ${open ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>

      {open && (
        <div role="listbox"
          className={`absolute z-40 mt-1.5 w-64 rounded-2xl bg-gray-900 border border-gray-700 shadow-xl shadow-black/40 p-1.5 ${align === 'right' ? 'end-0' : 'start-0'}`}>
          {presets.map(pr => {
            const active = pr.key === period.key;
            return (
              <button key={pr.key} type="button" role="option" aria-selected={active} onClick={() => pick(pr)}
                className={`w-full flex items-center justify-between gap-2 text-start text-sm rounded-xl px-3 py-2.5 transition-colors ${
                  active ? 'bg-white/10 text-white font-semibold' : 'text-gray-300 hover:bg-white/5 active:bg-white/10'}`}>
                <span className="flex items-center gap-2">
                  {pr.live && <span className="w-1.5 h-1.5 rounded-full bg-green-400" />}
                  {labelOf(pr)}
                </span>
                {active && (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                )}
              </button>
            );
          })}
          {/* Jump to any single day — the native input opens the OS calendar. */}
          <div className="mt-1 pt-1.5 border-t border-gray-800">
            <label className="flex items-center justify-between gap-2 text-sm rounded-xl px-3 py-2 text-gray-300">
              <span>{w('pickDay')}</span>
              <input type="date" max={todayMax}
                value={isDay ? period.from : ''}
                onChange={e => { if (e.target.value) pick(customDayPeriod(e.target.value)); }}
                className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-white [color-scheme:dark]" />
            </label>
          </div>

          {/* Custom range — From / To calendars, then Apply. */}
          <div className="mt-1 pt-1.5 border-t border-gray-800 px-3 py-2">
            <p className="text-sm text-gray-300 mb-2">{w('customRange')}</p>
            <div className="space-y-1.5">
              <label className="flex items-center justify-between gap-2 text-xs text-gray-400">
                <span>{c('from')}</span>
                <input type="date" max={rTo || todayMax} value={rFrom} onChange={e => setRFrom(e.target.value)}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-white [color-scheme:dark]" />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs text-gray-400">
                <span>{c('to')}</span>
                <input type="date" min={rFrom || undefined} max={todayMax} value={rTo} onChange={e => setRTo(e.target.value)}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-white [color-scheme:dark]" />
              </label>
            </div>
            <button type="button" disabled={!rFrom || !rTo}
              onClick={() => pick(customRangePeriod(rFrom, rTo))}
              className="mt-2.5 w-full rounded-lg bg-swift-strong active:opacity-90 text-white text-xs font-semibold py-1.5 disabled:opacity-40 transition-opacity">
              {w('applyRange')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
