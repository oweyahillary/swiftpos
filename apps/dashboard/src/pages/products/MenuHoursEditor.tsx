/**
 * MenuHoursEditor — A578: a menu's hours on Menu › Menus (Catalogue › Departments at a shop, Groups elsewhere — A573).
 *
 * Owner, 2026-10-23 (approved): each menu may carry optional availability — days of the week and one or more time
 * windows (Breakfast Mon–Fri 06:00–11:00; Lunch 11:00–16:00; an alcohol department only in licensed hours). No hours =
 * always available (the default for everyone). Outside its hours the POS (till and web) hides the menu's tab and its
 * items, and refuses an item scanned anyway; a manager can show all for the session.
 *
 * The editor: Always / Only at set times; the days (Every day, Mon–Fri, Weekends, or each day); the times (from – to,
 * up to six; none = all day on those days; a "to" before the "from" runs past midnight). What it saves is checked by the
 * same lib/menuHours.ts checkAvailability the cloud runs, so the words of a refusal show before saving.
 */
import { useState } from 'react';
import { MAX_MENU_WINDOWS, WEEK_MON_FIRST, availabilityLabel, checkAvailability, type MenuAvailability, type MenuWindow } from '@zaptill/core/menuHours';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_MENUS_WORDS } from '@zaptill/core/words/office/catalogue/menus';
import { CATALOGUE_HOURS_WORDS } from '@zaptill/core/words/office/catalogue/hours';

interface Props {
  /** The menu's name ("Breakfast", "Alcohol"). */
  name: string;
  /** What the business calls one ("menu", "department", "group"). */
  one: string;
  /** A food business (restaurant, café) — the examples follow the type. */
  food: boolean;
  initial: MenuAvailability | null | undefined;
  busy?: boolean;
  onSave: (value: MenuAvailability | null) => void;
  onCancel: () => void;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export default function MenuHoursEditor({ name, one, food, initial, busy, onSave, onCancel }: Props) {
  const w = useWords(CATALOGUE_MENUS_WORDS);
  const hw = useWords(CATALOGUE_HOURS_WORDS);   // the hours in words (core/menuHours availabilityLabel)
  const c = useWords(OFFICE_COMMON_WORDS);
  const DAY = [w('sun'), w('mon'), w('tue'), w('wed'), w('thu'), w('fri'), w('sat')];
  const [timed, setTimed] = useState<boolean>(!!initial);
  const [days, setDays] = useState<number[]>(initial?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [windows, setWindows] = useState<MenuWindow[]>(initial?.windows?.length ? initial.windows : [{ start: food ? '06:00' : '08:00', end: food ? '11:00' : '17:00' }]);

  const draft = timed ? { days: days.length === 7 ? null : days, windows } : null;
  const check = checkAvailability(draft);
  const overnight = timed && windows.some((x) => /^\d\d:\d\d$/.test(x.start) && /^\d\d:\d\d$/.test(x.end) && toMin(x.end) < toMin(x.start));
  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)));
  const setWin = (i: number, k: keyof MenuWindow, v: string) => setWindows((cur) => cur.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const chip = (on: boolean) => `px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${on
    ? 'bg-swift/15 border-swift text-swift-text' : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'}`;
  const example = food ? w('exampleFood') : w('exampleShop');

  return (
    <div data-testid="menu-hours-editor" className="w-full mt-2 rounded-xl border border-gray-700 bg-gray-950/60 p-4 space-y-4">
      <div>
        <p className="text-sm font-semibold text-white">{w('whenAvailable', { name, one })}</p>
        <p className="text-xs text-gray-500 mt-0.5">
          {w('outsideHours', { one, example })}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={w('availability')}>
        <button type="button" role="radio" aria-checked={!timed} onClick={() => setTimed(false)} className={chip(!timed)}>{w('alwaysAvailable')}</button>
        <button type="button" role="radio" aria-checked={timed} onClick={() => setTimed(true)} className={chip(timed)}>{w('onlySetTimes')}</button>
      </div>

      {timed && (
        <>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{w('days')}</p>
            <div className="flex flex-wrap gap-1.5 mb-2">
              <button type="button" onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])} className={chip(days.length === 7)}>{w('everyDay')}</button>
              <button type="button" onClick={() => setDays(WEEKDAYS)} className={chip(sameSet(days, WEEKDAYS))}>{w('monFri')}</button>
              <button type="button" onClick={() => setDays(WEEKEND)} className={chip(sameSet(days, WEEKEND))}>{w('weekends')}</button>
            </div>
            <div className="flex flex-wrap gap-1.5" data-testid="menu-hours-days">
              {WEEK_MON_FIRST.map((d) => (
                <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}
                  className={`w-12 ${chip(days.includes(d))}`}>{DAY[d]}</button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{w('times')}</p>
            {windows.length === 0 && <p className="text-sm text-gray-400 mb-2">{w('allDay')}</p>}
            <div className="space-y-2">
              {windows.map((win, i) => (
                <div key={i} className="flex items-center gap-2" data-testid="menu-hours-window">
                  <label className="text-xs text-gray-500 w-10">{w('from')}</label>
                  <input type="time" dir="ltr" value={win.start} onChange={(e) => setWin(i, 'start', e.target.value)} aria-label={w('fromTime', { n: i + 1 })}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-swift" />
                  <label className="text-xs text-gray-500">{w('to')}</label>
                  <input type="time" dir="ltr" value={win.end} onChange={(e) => setWin(i, 'end', e.target.value)} aria-label={w('toTime', { n: i + 1 })}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-swift" />
                  <button type="button" onClick={() => setWindows((cur) => cur.filter((_, j) => j !== i))} aria-label={w('removeTime', { n: i + 1 })}
                    className="text-gray-500 hover:text-red-400 px-2 py-1 text-sm">✕</button>
                </div>
              ))}
            </div>
            {windows.length < MAX_MENU_WINDOWS && (
              <button type="button" onClick={() => setWindows((cur) => [...cur, { start: '11:00', end: '16:00' }])}
                className="mt-2 text-sm text-swift-text hover:underline">{w('addTime')}</button>
            )}
            {overnight && (
              <p className="text-xs text-gray-500 mt-2">
                {w('overnight')}
              </p>
            )}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-gray-800">
        <p className="flex-1 min-w-[12rem] text-sm pt-3" data-testid="menu-hours-preview">
          {check.ok
            ? <span className="text-gray-300">{availabilityLabel(check.value, hw)}</span>
            : <span className="text-red-400">{check.error}</span>}
        </p>
        <div className="flex gap-2 pt-3">
          <button type="button" onClick={onCancel} className="text-sm text-gray-400 hover:text-white px-3 py-1.5">{c('cancel')}</button>
          <button type="button" disabled={busy || !check.ok} onClick={() => onSave(check.value)}
            className="text-sm bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 font-semibold px-4 py-1.5 rounded-lg">{w('saveHours')}</button>
        </div>
      </div>
    </div>
  );
}
