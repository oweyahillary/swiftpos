/**
 * Welcome — a short first-launch intro for the owner / manager phone: four or five slides showing what the ZapTill app
 * does, then into sign-in. Shown ONCE (a Capacitor preference remembers it), with a Skip. It runs before sign-in, so it
 * wears ZapTill's own mark and teal (styles.css) — there is no business brand yet.
 *
 * Back: it listens for the app's `zaptill:back` (dispatched by App.tsx's owner-phone handler) and consumes it — a press
 * steps to the previous slide, or minimises the app on the first slide — so a hardware back never skips the intro by
 * accident or falls through to a router jump.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';

const SEEN_KEY = 'zaptill.owner.welcomeSeen';

export async function hasSeenWelcome(): Promise<boolean> {
  try { const { value } = await Preferences.get({ key: SEEN_KEY }); return value === '1'; } catch { return false; }
}
async function markWelcomeSeen(): Promise<void> {
  try { await Preferences.set({ key: SEEN_KEY, value: '1' }); } catch { /* best-effort — the worst case is the intro shows once more */ }
}

interface Slide { icon: ReactNode; title: string; body: string }

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const SLIDES: Slide[] = [
  {
    icon: (<svg viewBox="0 0 24 24" {...stroke}><path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3z" /></svg>),
    title: 'See today’s money, live',
    body: 'Sales update the moment a cashier rings one up — revenue, orders and M-Pesa, as they happen.',
  },
  {
    icon: (<svg viewBox="0 0 24 24" {...stroke}><path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>),
    title: 'Every branch in your pocket',
    body: 'Switch between branches, or see them all together — wherever you happen to be.',
  },
  {
    icon: (<svg viewBox="0 0 24 24" {...stroke}><path d="M5 20V9M12 20V4M19 20v-7" /></svg>),
    title: 'Reports that make sense',
    body: 'Daily sales, item mix, staff, the monthly pack — open one, read it, email it.',
  },
  {
    icon: (<svg viewBox="0 0 24 24" {...stroke}><path d="M7 7h.01M3 4a1 1 0 0 1 1-1h6.6a1 1 0 0 1 .7.3l8 8a2 2 0 0 1 0 2.8l-6.6 6.6a2 2 0 0 1-2.8 0l-8-8A1 1 0 0 1 3 10V4z" /></svg>),
    title: 'Your menu, your prices',
    body: 'Change a price, add an item, run an offer — it reaches every till in seconds.',
  },
  {
    icon: (<svg viewBox="0 0 24 24" {...stroke}><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>),
    title: 'Stay in control',
    body: 'Open and close shifts, watch stock and approve voids — right from your phone.',
  },
];

export default function Welcome({ onDone }: { onDone: () => void }) {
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
    <main className="welcome">
      <div className="welcome-top">
        <span className="brand"><span className="mark">Z</span>ZapTill</span>
        <button className="welcome-skip" onClick={finish}>Skip</button>
      </div>

      <div className="welcome-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="welcome-icon" key={i}>{s.icon}</div>
        <h1 className="welcome-title">{s.title}</h1>
        <p className="welcome-body">{s.body}</p>
      </div>

      <div className="welcome-foot">
        <div className="welcome-dots" role="tablist" aria-label="Intro slides">
          {SLIDES.map((_, k) => (
            <button key={k} className={`dot${k === i ? ' on' : ''}`} aria-label={`Slide ${k + 1}`}
              aria-selected={k === i} onClick={() => setI(k)} />
          ))}
        </div>
        <button className="primary welcome-next" onClick={next}>{last ? 'Get started' : 'Next'}</button>
      </div>
    </main>
  );
}
