/**
 * Welcome — the first-launch intro, shown ONCE as the very first thing after install (App.tsx, before "What is this
 * device?"), not tied to any mode. Five slides showing what ZapTill does, then on into setup. A Capacitor preference
 * remembers it; there is a Skip. It runs before any business brand is known, so it wears ZapTill's own colours — but
 * colourfully: each slide has its own accent and a small illustration (the first is a live sales graph), not one flat
 * green. Swipe or tap to move; the dots jump.
 *
 * In the phone's language when ZapTill has it (ShopLanguages, words/device.ts), with the toggle back to English.
 *
 * Back: it listens for the app's `zaptill:back` (App.tsx dispatches it while the intro is up) and consumes it — a press
 * steps to the previous slide, or minimises the app on the first — so a hardware back never skips the intro or falls
 * through to exit.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';
import { ShopPage } from './shop/ShopLanguages';

// App-level now (the intro is no longer owner-only). A device that saw the old owner-only intro shows this richer one
// once more — intended, since the visuals changed.
const SEEN_KEY = 'zaptill.welcomeSeen';

export async function hasSeenWelcome(): Promise<boolean> {
  try { const { value } = await Preferences.get({ key: SEEN_KEY }); return value === '1'; } catch { return false; }
}
async function markWelcomeSeen(): Promise<void> {
  try { await Preferences.set({ key: SEEN_KEY, value: '1' }); } catch { /* best-effort — worst case the intro shows once more */ }
}

type SlideWord = 'slide1Title' | 'slide1Body' | 'slide2Title' | 'slide2Body' | 'slide3Title' | 'slide3Body' | 'slide4Title' | 'slide4Body' | 'slide5Title' | 'slide5Body';
interface Slide { accent: string; art: ReactNode; title: SlideWord; body: SlideWord }

const SLIDES: Slide[] = [
  {
    accent: '#10b981',
    title: 'slide1Title',
    body: 'slide1Body',
    art: (
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <line x1="18" y1="92" x2="104" y2="92" stroke="#1f3640" strokeWidth="3" strokeLinecap="round" />
        <rect x="24" y="66" width="14" height="26" rx="4" fill="#14b8a6" />
        <rect x="44" y="52" width="14" height="40" rx="4" fill="#10b981" />
        <rect x="64" y="60" width="14" height="32" rx="4" fill="#38bdf8" />
        <rect x="84" y="38" width="14" height="54" rx="4" fill="#f59e0b" />
        <path d="M31 58 L51 47 L71 53 L91 32" fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="91" cy="32" r="5" fill="#fbbf24" />
        <circle cx="30" cy="24" r="6" fill="#34d399" />
        <circle cx="30" cy="24" r="11" fill="none" stroke="#34d399" strokeWidth="2" opacity="0.5" />
      </svg>
    ),
  },
  {
    accent: '#a78bfa',
    title: 'slide2Title',
    body: 'slide2Body',
    art: (
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <ellipse cx="60" cy="100" rx="42" ry="7" fill="#0d1b22" />
        <g>
          <path d="M36 40 C25 40 20 48 20 57 C20 70 36 88 36 88 C36 88 52 70 52 57 C52 48 47 40 36 40 Z" fill="#2dd4bf" />
          <circle cx="36" cy="56" r="6.5" fill="#050d12" />
        </g>
        <g>
          <path d="M86 46 C75 46 70 54 70 63 C70 76 86 94 86 94 C86 94 102 76 102 63 C102 54 97 46 86 46 Z" fill="#fbbf24" />
          <circle cx="86" cy="62" r="6.5" fill="#050d12" />
        </g>
        <g>
          <path d="M60 22 C47 22 41 31 41 42 C41 57 60 80 60 80 C60 80 79 57 79 42 C79 31 73 22 60 22 Z" fill="#a78bfa" />
          <circle cx="60" cy="41" r="7.5" fill="#050d12" />
        </g>
      </svg>
    ),
  },
  {
    accent: '#38bdf8',
    title: 'slide3Title',
    body: 'slide3Body',
    art: (
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <g transform="rotate(-90 46 60)" fill="none" strokeWidth="14">
          <circle cx="46" cy="60" r="26" stroke="#14b8a6" strokeDasharray="65.4 98" />
          <circle cx="46" cy="60" r="26" stroke="#34d399" strokeDasharray="57.2 106.2" strokeDashoffset="-65.4" />
          <circle cx="46" cy="60" r="26" stroke="#38bdf8" strokeDasharray="40.8 122.6" strokeDashoffset="-122.6" />
        </g>
        <rect x="82" y="40" width="22" height="9" rx="4" fill="#38bdf8" />
        <rect x="82" y="56" width="18" height="9" rx="4" fill="#34d399" />
        <rect x="82" y="72" width="14" height="9" rx="4" fill="#f59e0b" />
      </svg>
    ),
  },
  {
    accent: '#f59e0b',
    title: 'slide4Title',
    body: 'slide4Body',
    art: (
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="26" cy="36" r="6" fill="#2dd4bf" />
        <rect x="40" y="31" width="38" height="9" rx="4.5" fill="#1f3640" />
        <rect x="84" y="29" width="20" height="13" rx="6.5" fill="#34d399" />
        <circle cx="26" cy="60" r="6" fill="#f59e0b" />
        <rect x="40" y="55" width="46" height="9" rx="4.5" fill="#1f3640" />
        <rect x="90" y="53" width="14" height="13" rx="6.5" fill="#38bdf8" />
        <circle cx="26" cy="84" r="6" fill="#a78bfa" />
        <rect x="40" y="79" width="30" height="9" rx="4.5" fill="#1f3640" />
        <rect x="80" y="77" width="24" height="13" rx="6.5" fill="#fb7185" />
      </svg>
    ),
  },
  {
    accent: '#fb7185',
    title: 'slide5Title',
    body: 'slide5Body',
    art: (
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <path d="M60 18 L92 30 V58 C92 81 78 98 60 104 C42 98 28 81 28 58 V30 Z" fill="#6366f1" />
        <path d="M60 18 L60 104 C42 98 28 81 28 58 V30 Z" fill="#818cf8" />
        <path d="M46 60 L56 70 L76 48" fill="none" stroke="#34d399" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="30" cy="26" r="5" fill="#fb7185" />
        <circle cx="90" cy="26" r="5" fill="#fbbf24" />
      </svg>
    ),
  },
];

export default function Welcome(props: { onDone: () => void }) {
  return <ShopPage><Intro {...props} /></ShopPage>;
}

function Intro({ onDone }: { onDone: () => void }) {
  const w = useWords(DEVICE_WORDS);
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;

  const finish = () => { void markWelcomeSeen(); onDone(); };
  const next = () => { if (last) finish(); else setI((v) => v + 1); };

  // Hardware back: previous slide, or minimise on the first. Always consume so App.tsx's fallback never fires here.
  useEffect(() => {
    const onBack = (e: Event) => {
      (e as CustomEvent).preventDefault?.();
      if (i > 0) setI((v) => v - 1);
      else void NativeApp.minimizeApp();
    };
    window.addEventListener('zaptill:back', onBack);
    return () => window.removeEventListener('zaptill:back', onBack);
  }, [i]);

  // A light swipe to move between slides — native feel without a carousel library.
  const [touchX, setTouchX] = useState<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => setTouchX(e.touches[0]?.clientX ?? null);
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchX) - touchX;
    if (dx < -45 && !last) setI((v) => v + 1);
    else if (dx > 45 && i > 0) setI((v) => v - 1);
    setTouchX(null);
  };

  const s = SLIDES[i];

  return (
    <main className="welcome" style={{ ['--accent' as string]: s.accent }}>
      <div className="welcome-top">
        <span className="brand"><span className="mark">Z</span>ZapTill</span>
        <span>
          <LanguageToggle className="welcome-skip" />
          <button className="welcome-skip" onClick={finish}>{w('skip')}</button>
        </span>
      </div>

      <div className="welcome-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="welcome-art" key={i}>{s.art}</div>
        <h1 className="welcome-title">{w(s.title)}</h1>
        <p className="welcome-body">{w(s.body)}</p>
      </div>

      <div className="welcome-foot">
        <div className="welcome-dots" role="tablist" aria-label={w('introSlides')}>
          {SLIDES.map((_, k) => (
            <button key={k} className={`dot${k === i ? ' on' : ''}`} aria-label={w('slideN', { n: k + 1 })}
              aria-selected={k === i} onClick={() => setI(k)} />
          ))}
        </div>
        <button className="primary welcome-next" onClick={next}>{last ? w('getStarted') : w('next')}</button>
      </div>
    </main>
  );
}
