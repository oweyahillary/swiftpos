import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import { helpTopicsFor, HELP_TOPICS as ALL_HELP_TOPICS, HOW_TO as HOW_TO_EN, type HelpTopic } from '@zaptill/core/helpTopics';
import { isFoodService } from '@zaptill/core/businessTerms';
import { displayPhone, DEFAULT_SUPPORT_NAME, DEFAULT_SUPPORT_PHONES } from '@zaptill/core/support';
import { trainingVideosUrl } from '@zaptill/core/trainingVideos';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual: the web Help page's word list
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_HELP_WORDS } from '@zaptill/core/words/office/setup/help';

/**
 * HelpScreen — 0.6.35 (A384): "What to do when", on the till, offline.
 *
 * Opened from the PIN pad (a locked-out cashier needs it most), the POS and the manager screens. The words are the
 * owner-approved text (shared/helpTopics.ts); "Who to call" is the shop's own tech, allocated in the admin portal and
 * pulled with the catalogue, or SwiftPOS support's numbers (shared/support.ts). Nothing here needs the internet.
 *
 * "Print A4 card" prints every topic on one page (the system print dialog — any office printer, not the receipt printer),
 * for the wall by the till.
 *
 * "Training videos" opens the desktop series of the public video library for the business's type (packages/core
 * trainingVideos.ts) in the system browser: a link with target _blank, which the main process's window-open handler
 * hands to shell.openExternal (the POS window itself never leaves the app). The videos need the internet; the rest of
 * Help does not.
 *
 * Multilingual: the words are the web Help page's (office.setup.help — the topics keyed by id and step, as HelpPage.tsx
 * says them; the desktop_* words this screen's own), in the POS's language. Phone numbers, the version and the business
 * name stay as they are, left to right.
 */
interface Props {
  businessName: string;
  onClose: () => void;
}

/** Phone numbers stay left to right inside a right-to-left sentence (Unicode isolates). */
const ltr = (s: string) => `\u2066${s}\u2069`;
const HELP_KEYS = SETUP_HELP_WORDS.en as Readonly<Record<string, unknown>>;
const SOURCE: Record<string, HelpTopic> = Object.fromEntries([...HOW_TO_EN, ...ALL_HELP_TOPICS].map((t) => [t.id, t]));

type HelpInfo = { contact: { name: string; phones: string[]; assigned: boolean }; till: string | null; version: string };

const FALLBACK: HelpInfo = {
  contact: { name: DEFAULT_SUPPORT_NAME, phones: [...DEFAULT_SUPPORT_PHONES], assigned: false },
  till: null,
  version: posApi.version,
};

export default function HelpScreen({ businessName, onClose }: Props) {
  usePageLanguage();
  const w = useWords(SETUP_HELP_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A topic's words in this language, keyed by topic id and the step's place in helpTopics.ts (the shop's list drops the
  // kitchen step, so the place is looked up, not counted); English from helpTopics.ts if a key is ever missing.
  const say = (key: string, english: string) => (key in HELP_KEYS ? w(key as keyof typeof SETUP_HELP_WORDS.en) : english);
  const tr = (t: HelpTopic): HelpTopic => {
    const base = t.id.replace(/-/g, '_');
    const src = SOURCE[t.id]?.steps ?? t.steps;
    return { ...t, title: say(`${base}_title`, t.title), steps: t.steps.map((st) => say(`${base}_s${src.indexOf(st)}`, st)) };
  };
  const [info, setInfo] = useState<HelpInfo>(FALLBACK);
  const [open, setOpen] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);   // A422 part 2: a step's picture, full size
  // A575: a shop never reads the kitchen-ticket step (the till's own business type; not known yet: every step)
  const [businessType, setBusinessType] = useState<string | null>(null);
  const HELP_TOPICS = helpTopicsFor(isFoodService(businessType)).map(tr);
  const HOW_TO = HOW_TO_EN.map(tr);

  useEffect(() => {
    posApi.pos.help().then((h) => h && setInfo(h)).catch(() => { /* ZapTill support's numbers stay */ });
    posApi.config.get().then((c: any) => setBusinessType(c?.business_type ?? null)).catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const phones = info.contact.phones.map(displayPhone);
  const phoneList = ltr(phones.join(` ${w('or')} `));
  const callSteps = [w('call_s0', { name: info.contact.name, phones: phoneList }), w('call_s1')];
  const topics = [...HELP_TOPICS, { id: 'call', title: w('call_title'), steps: callSteps }];

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950 text-gray-100 flex flex-col help-screen" data-testid="help-screen">
      {/* Printing shows only the A4 card below; the screen shows only the screen. */}
      <style>{`
        .help-card { display: none; }
        @media print {
          @page { size: A4; margin: 12mm; }
          body * { visibility: hidden !important; }
          .help-card, .help-card * { visibility: visible !important; }
          .help-card { display: block !important; position: absolute; inset: 0; color: #000; background: #fff;
            font-family: system-ui, sans-serif; font-size: 10.5pt; line-height: 1.3; }
          .help-card h1 { font-size: 16pt; margin: 0 0 2mm; }
          .help-card .who { border: 2px solid #000; padding: 3mm; margin: 0 0 4mm; font-size: 13pt; font-weight: 700; }
          .help-card .grid { column-count: 2; column-gap: 8mm; }
          .help-card section { break-inside: avoid; margin: 0 0 4mm; }
          .help-card h2 { font-size: 11.5pt; margin: 0 0 1mm; }
          .help-card ol { margin: 0; padding-inline-start: 5mm; }
        }
      `}</style>

      <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-gray-800">
        <div>
          <h1 className="text-lg font-semibold">{w('title')}</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {businessName}{info.till ? <> · {w('desktop_posName', { name: info.till })}</> : null} · <span dir="ltr">{`ZapTill v${info.version}`}</span> · {w('desktop_offline')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => window.print()} data-testid="help-print"
            className="text-sm px-3 py-2 rounded-lg border border-gray-700 hover:bg-gray-800">
            {w('print')}
          </button>
          <button onClick={onClose} data-testid="help-close"
            className="text-sm px-4 py-2 rounded-lg bg-action-600 hover:bg-action-500 text-white">
            {c('close')}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Who to call — always visible, the first thing a stuck cashier needs. */}
          <div className="rounded-xl border border-action-700 bg-gray-900 px-5 py-4" data-testid="help-contact">
            <p className="text-xs uppercase tracking-wide text-gray-400">{info.contact.assigned ? w('yourTech') : w('callForHelp')}</p>
            <p className="text-base font-semibold mt-1">{info.contact.name}</p>
            <p className="text-2xl font-bold tracking-wide mt-1" dir="ltr">{phones.join('  ·  ')}</p>
            <p className="text-xs text-gray-400 mt-1">{w('desktop_callNote')}</p>
          </div>

          {/* The video library, for this business's type: the same tasks shown on screen, step by step. */}
          <a href={trainingVideosUrl('desktop', businessType)} target="_blank" rel="noopener noreferrer" data-testid="help-training-videos"
            className="flex items-center gap-4 rounded-xl border border-gray-700 bg-gray-900 px-5 py-4 hover:bg-gray-800">
            <span aria-hidden className="flex-shrink-0 w-11 h-11 rounded-full bg-action-600 text-white flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-5 h-5 ms-0.5 rtl:-scale-x-100" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">{w('videosTitle')}</span>
              <span className="block text-sm text-gray-300 mt-0.5">{w('videosBlurb')}</span>
              <span className="block text-xs text-gray-400 mt-0.5">{w('desktop_opensBrowser')}</span>
            </span>
            <span className="flex-shrink-0 text-sm font-medium text-gray-200">{w('watch')} <span aria-hidden className="inline-block rtl:-scale-x-100">↗</span></span>
          </a>

          {/* A422: step by step — the everyday tasks, then "What to do when" below. */}
          {zoom && (
            <div className="fixed inset-0 z-[90] bg-black/85 flex items-center justify-center p-4 cursor-zoom-out animate-fade-in" onClick={() => setZoom(null)} data-testid="help-img-zoom">
              <img src={`./help-img/${zoom}`} alt="" className="max-w-full max-h-full rounded-lg shadow-2xl animate-pop-in" />
            </div>
          )}
          <h3 className="text-xs uppercase tracking-wide text-gray-400 pt-2" data-testid="help-howto">{w('howToHeading')}</h3>
          {[...HOW_TO, { id: '__what', title: '', steps: [] }, ...HELP_TOPICS].map((t) => t.id === '__what' ? (
            <h3 key={t.id} className="text-xs uppercase tracking-wide text-gray-400 pt-3">{w('whatHeading')}</h3>
          ) : (
            <div key={t.id} className="rounded-xl border border-gray-800 bg-gray-900">
              <button onClick={() => setOpen(open === t.id ? null : t.id)} data-testid={`help-topic-${t.id}`}
                className="w-full flex items-center justify-between px-5 py-3 text-start">
                <span className="font-medium">{t.title}</span>
                <span className="text-gray-400">{open === t.id ? '−' : '+'}</span>
              </button>
              {open === t.id && (
                <ol className="list-decimal ps-10 pe-5 pb-4 space-y-1.5 text-sm text-gray-200">
                  {t.steps.map((s, i) => {
                    // A422 part 2: the real screen for this step (shipped with the app; tap to see it full size).
                    const img = (t as { images?: Array<string | null> }).images?.[i];
                    return (
                      <li key={i}>
                        {s}
                        {img && (
                          <button type="button" onClick={() => setZoom(img)} className="block mt-2 mb-1" data-testid="help-step-img">
                            <img src={`./help-img/${img}`} alt={s} loading="lazy"
                              className="w-full max-w-xl rounded-lg border border-gray-700 shadow-lg hover:border-gray-500" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* The printed card: every topic, open, on one A4 page. */}
      <div className="help-card" aria-hidden>
        <h1>{w('desktop_cardTitle', { name: businessName })}</h1>
        <div className="who">{w('cardWho', { name: info.contact.name, phones: phoneList })}</div>
        <div className="grid">
          {topics.map((t, n) => (
            <section key={t.id}>
              <h2>{n + 1}. {t.title}</h2>
              <ol>{t.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
