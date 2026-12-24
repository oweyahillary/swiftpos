/**
 * SettingsPhone — the owner / manager phone Settings. DashboardLayout's MobileShell renders this inside its <Outlet/>
 * when the route is /dashboard/settings on the Android app; SettingsPage swaps to it on isNativeApp().
 *
 * Same list → detail shape as the phone Reports: a short list of sections, each opening full-screen with a back arrow.
 * This is where the owner's #4 lands — the Email schedule (Report Scheduler) lives under Settings on the phone, not under
 * Reports. The section bodies are the SAME components SettingsPage already renders (renderBody); only navigation changes.
 */
import { useState } from 'react';
import { useBackDismiss } from '../../hooks/useBackDismiss';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { SETTINGS_SECTIONS_WORDS } from '@zaptill/core/words/office/settings/sections';
import type { WordOf } from '@zaptill/core/words/define';

type SectionWord = WordOf<typeof SETTINGS_SECTIONS_WORDS>;

interface SectionRef { key: string; label: string }

export interface SettingsPhoneProps {
  sections: SectionRef[];
  activeKey: string;
  setActiveKey: (k: string) => void;
  renderBody: (key: string) => React.ReactNode;
}

// A friendlier title + one-line sub + icon per section. Falls back to the section's own label.
const INFO: Record<string, { title: SectionWord; sub: SectionWord; icon: string }> = {
  staff:     { title: 'staffMembers',  sub: 'staffSub',            icon: 'M17 20h5v-2a4 4 0 0 0-3-3.87M9 20H4v-2a4 4 0 0 1 3-3.87m0 0a4 4 0 1 0 5.292 0M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  roles:     { title: 'rolesTitle',    sub: 'rolesSub',     icon: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3zM9.5 12l1.8 1.8L15 10' },
  devices:   { title: 'devices',       sub: 'devicesSub', icon: 'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM10.5 18h3' },
  scheduler: { title: 'emailSchedule', sub: 'schedulerSub', icon: 'M3 7l9 6 9-6M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
  webhooks:  { title: 'webhooks',      sub: 'webhooksSub',         icon: 'M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1' },
};

export default function SettingsPhone({ sections, activeKey, setActiveKey, renderBody }: SettingsPhoneProps) {
  const [view, setView] = useState<'list' | 'detail'>('list');
  const w = useWords(SETTINGS_SECTIONS_WORDS);

  // Hardware back from a section returns to the list (no page jump); from the list it falls through to App.tsx.
  useBackDismiss(() => setView('list'), view === 'detail');

  const open = (k: string) => { setActiveKey(k); setView('detail'); };
  const info = (k: string, label: string) => {
    const known = INFO[k];
    return known ? { title: w(known.title), sub: w(known.sub), icon: known.icon } : { title: label, sub: '', icon: 'M12 12h.01' };
  };

  if (view === 'detail') {
    const meta = info(activeKey, sections.find(s => s.key === activeKey)?.label ?? w('settings'));
    return (
      <div className="px-4 pt-2 pb-8">
        <div className="flex items-center gap-1 -ms-2 mb-3">
          <button onClick={() => setView('list')} aria-label={w('backToSettings')}
            className="flex items-center gap-1.5 px-2 py-2 text-white font-bold text-[17px] active:opacity-60">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="rtl:rotate-180"><path d="M15 6l-6 6 6 6" /></svg>
            {meta.title}
          </button>
        </div>
        <div className="overflow-x-auto">{renderBody(activeKey)}</div>
      </div>
    );
  }

  return (
    <div className="px-4 pt-3 pb-8">
      <h1 className="px-0.5 text-[22px] font-extrabold tracking-tight text-white">{w('settings')}</h1>
      <p className="px-0.5 mt-0.5 mb-4 text-[13px] text-gray-500">{w('phoneSub')}</p>
      <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
        {sections.map(s => {
          const m = info(s.key, s.label);
          return (
            <button key={s.key} onClick={() => open(s.key)}
              className="w-full flex items-center gap-3.5 px-4 py-3.5 text-start border-b border-gray-800 last:border-b-0 active:bg-gray-800/60">
              <span className="w-10 h-10 rounded-xl bg-gray-800 text-gray-400 flex-shrink-0 grid place-items-center">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={m.icon} /></svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white truncate">{m.title}</span>
                {m.sub && <span className="block text-[13px] text-gray-500 truncate">{m.sub}</span>}
              </span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-600 flex-shrink-0 rtl:rotate-180"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
