import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import { useWords } from '@zaptill/ui/i18n';   // multilingual (phase 2b)
import { DIALOG_WORDS } from '@zaptill/core/words/dialogs';

/**
 * LockCurtain — what the till shows when nobody is there.
 *
 * ── IT IS A CURTAIN, NOT A RESET ─────────────────────────────────────────────
 * This renders OVER the screen. It does not unmount POSPage or ManagerPage, does
 * not clear the staff session, and does not touch SQLite. The cart, the
 * part-entered payment, the tab you were on — all still mounted behind it. PIN
 * back in and the till is exactly where it was.
 *
 * That is what makes "lock and lose the sale" impossible rather than merely
 * unlikely: there is no code path that discards anything, so there is nothing to
 * get wrong later. Compare `handleEndShift` in App.tsx, which DOES clear the
 * staff session — deliberately a different action, reached only by the Lock till
 * button a human presses.
 *
 * ── UNLOCK IS THE PIN PAD, NOT THE OWNER LOGIN ───────────────────────────────
 * A446: the PIN is checked by auth:unlock — this till's own staff list and saved
 * sign-ins first (no network), then the branch server, then the cloud — and only
 * the signed-in person's PIN lifts it; nothing about the session changes. If this
 * screen demanded the owner email login instead, a shop with no internet would be
 * locked out of its own till by its own screensaver — register A17.
 *
 * Only the staff member who is signed in can dismiss it. A different cashier
 * uses "Sign out — another person signs in" (the shift stays open).
 *
 * ── CENTRED AND COMPACT ──────────────────────────────────────────────────────
 * Owner, 2026-11-09 ("exactly like that screenshot but centred — I don't like how
 * a user has to scroll to key in their PIN"): the single centred column (logo,
 * time, day, "POS locked", the PIN prompt, then the keypad) is the look; it only
 * needed to fit and centre. The logo is sized so the whole column — keypad and
 * sign-out included — sits centred by `m-auto`, reachable without scrolling.
 */
export default function LockCurtain({
  staffName,
  staffId,
  branchId,
  onUnlock,
  onSignOut,
}: {
  staffName: string;
  staffId: string;
  branchId: string;
  onUnlock: () => void;
  /** A446: sign this person out to the PIN screen (the cart was theirs; another cashier signs in fresh). */
  onSignOut?: () => void;
}) {
  const w = useWords(DIALOG_WORDS);
  const [pin, setPin]         = useState('');
  const [error, setError]     = useState<string | null>(null);
  const [busy, setBusy]       = useState(false);
  // 0.6.24 (owner: "add the organization logo where the till is"): the client's logo, read like the PIN screen reads
  // it (branding:get, refreshed when a pull lands). None → the padlock, as before.
  const [logoPng, setLogoPng] = useState<string | null>(null);   // cached base64 — the OFFLINE fallback
  const [logoUrl, setLogoUrl] = useState<string | null>(null);   // Cloudinary brand-logo URL — shown when online
  const [logoUrlFailed, setLogoUrlFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      posApi.branding.get().then((b) => {
        if (cancelled) return;
        setLogoPng(b?.logoPng ?? null); setLogoUrl(b?.logoUrl ?? null); setLogoUrlFailed(false);
      }).catch(() => { /* keep what is shown */ });
    };
    load();
    const unsubscribe = posApi.pos.onCatalogueChanged(load);
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  // Focus is taken by the hidden input so a physical keypad works without the
  // cashier having to click first — tills are often used keyboard-only.
  useEffect(() => {
    const el = document.getElementById('lock-pin-input');
    el?.focus();
  }, []);

  const submit = async (value: string) => {
    if (busy || value.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      // A446 (session audit): auth:unlock — is this the signed-in person's PIN? It writes NOTHING unless it is (it used
      // to be auth:verifyPin, which re-signed in whoever's PIN it was BEFORE this screen compared: a colleague's correct PIN
      // silently made them the signed-in person behind "That is not X's PIN", and an unlock through the branch server
      // swapped a working cloud session for an offline one). Checked on this till first — no network needed.
      const r = await posApi.auth.unlock(value);
      if (r.ok) {
        await posApi.idle.clear();
        onUnlock();
        return;
      }
      setError(w('notTheirPin', { name: staffName }));
      setPin('');
    } catch (e: any) {
      // A446 (owner's screenshot, 2026-10-11): every failure used to read "Cannot check that PIN right now. Use Lock till
      // and sign in again" — a wrong PIN included — on a screen with no Lock till button, so the app had to be closed.
      // Now the real reason (posApi words it: a wrong PIN, no connection and no saved sign-in, …), and a way out below.
      const msg = String(e?.message ?? '');
      setError(/not recognised|invalid pin/i.test(String(e?.english ?? msg)) ? w('notTheirPin', { name: staffName }) : (msg || w('cantCheckPin')));
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  // No auto-submit. With variable-length PINs (4–6) the pad cannot know when a
  // shorter PIN is complete, so submitting at 4 truncated every 5–6 digit PIN
  // to its first four and locked those staff out (the reported manager lockout).
  // Enter or the OK key submits — the SAME interaction PinPage already uses, so
  // a cashier's muscle memory carries over.
  const press = (d: string) => {
    setError(null);
    setPin(p => (p + d).slice(0, 6));
  };
  // A479 (owner, 2026-10-14: "this screen … looks off"): ⌫ takes back ONE digit — it cleared the whole PIN.
  const backspace = () => { setError(null); setPin(p => p.slice(0, -1)); };

  // A479: the time and day — what a locked screen is glanced at for.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  const clock = now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = now.toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' });

  const key = 'press h-14 rounded-xl bg-gray-900 text-white text-xl font-medium hover:bg-gray-800 active:bg-gray-700 disabled:opacity-40';

  return (
    // Opaque (0.6.24, owner: "the small wordings are not readable"): the old `bg-gray-950/98` is not a Tailwind opacity
    // step, so no background was generated and the blurred screen showed through the text.
    // A479: it scrolls when the window is short, and nothing on it can be selected (a double-tap highlighted a key's
    // digit in blue). The inner block is centred by `m-auto` (both axes) when it fits — owner, 2026-11-09 ("centred").
    <div data-testid="lock-curtain" className="fixed inset-0 z-[9999] bg-gray-950 flex flex-col overflow-y-auto select-none animate-fade-in">
      <div className="m-auto w-full max-w-sm px-6 py-8 text-center">
        {/* The client's logo on a white card (logos are made for a light background); the padlock only when there is none. */}
        <div className="flex justify-center mb-5">
          {(logoUrl && !logoUrlFailed ? logoUrl : logoPng) ? (
            <span data-testid="lock-logo" className="inline-flex items-center justify-center bg-white rounded-xl shadow-lg shadow-black/30"
                  style={{ padding: '8px 12px' }}>
              <img src={logoUrl && !logoUrlFailed ? logoUrl : logoPng} alt=""
                   onError={() => { if (logoUrl && !logoUrlFailed) setLogoUrlFailed(true); }}
                   style={{ maxHeight: 100, maxWidth: 200, objectFit: 'contain', display: 'block' }} />
            </span>
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-gray-900 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" strokeWidth="2" className="text-gray-400">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
          )}
        </div>

        {/* A479: the time and day — what a locked screen is glanced at for. */}
        <p data-testid="lock-clock" className="text-4xl font-light tabular-nums text-white tracking-tight leading-none">{clock}</p>
        <p className="text-sm text-gray-400 mt-1">{day}</p>

        {/* Naming who is still signed in matters: it tells the next person whether they can PIN in here or need to sign
            out, without making them guess and fail twice. */}
        <h1 className="text-lg font-semibold text-white mt-5">{w('posLocked')}</h1>
        <p className="text-base text-gray-200 mt-1">{w('enterPinOf', { name: staffName })}</p>
        <p className="text-sm text-gray-400 mt-1 mb-5">{w('nothingLost')}</p>

        <input
          id="lock-pin-input"
          type="password"
          // A417 (owner's screenshot, 2026-10-09): on a touch till Windows took this hidden field's focus for typing and
          // opened its own keyboard over the keypad below. "none" keeps it shut; a physical keypad still types here.
          inputMode="none"
          value={pin}
          onChange={e => {
            setError(null);
            setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
          }}
          onKeyDown={e => { if (e.key === 'Enter') void submit(pin); }}
          className="sr-only"
          autoComplete="off"
        />

        {/* A479: an empty place is a ring, an entered digit a filled dot; a wrong PIN shakes the row. */}
        <div key={error ? `e-${error}` : 'ok'} data-testid="lock-dots"
             className={`flex justify-center gap-3 mb-5 h-4 items-center ${error ? 'animate-shake' : ''}`}>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i}
                 className={`w-3.5 h-3.5 rounded-full transition-colors ${
                   i < pin.length ? 'bg-brand-400 animate-bump' : 'border-2 border-gray-700'
                 }`} />
          ))}
        </div>

        <p className={`text-sm mb-4 min-h-[1.25rem] ${error ? 'text-red-400' : 'text-transparent'}`} aria-live="polite">{error ?? '·'}</p>

        <div className="grid grid-cols-3 gap-3">
          {['1','2','3','4','5','6','7','8','9'].map(d => (
            <button key={d} onClick={() => press(d)} disabled={busy} className={key}>
              {d}
            </button>
          ))}
          <button data-testid="lock-ok" onClick={() => void submit(pin)} disabled={busy || pin.length < 4}
            className="press h-14 rounded-xl bg-brand-600 text-on-brand text-lg font-semibold
                       hover:bg-brand-500 active:bg-brand-700 disabled:opacity-40
                       disabled:cursor-not-allowed inline-flex items-center justify-center gap-2">
            {busy ? <><span className="btn-spinner" aria-hidden />{w('checking')}</> : w('ok')}
          </button>
          <button onClick={() => press('0')} disabled={busy} className={key}>
            0
          </button>
          <button data-testid="lock-backspace" onClick={backspace} disabled={busy || pin.length === 0} aria-label={w('deleteDigit')}
            className="press h-14 rounded-xl bg-gray-900 text-gray-300 text-xl
                       hover:bg-gray-800 active:bg-gray-700 disabled:opacity-40">
            ⌫
          </button>
        </div>
        {/* A446: the way out — a different cashier, a forgotten PIN, or a PIN that cannot be checked: sign out to the PIN
            screen. The shift stays open; an unpaid order on screen is cleared (it says so). */}
        {onSignOut && (
          <div className="mt-6 pt-5 border-t border-gray-800">
            <button data-testid="lock-sign-out" onClick={onSignOut} disabled={busy}
              className="text-sm text-gray-300 hover:text-white underline underline-offset-4 disabled:opacity-40">
              {w('signOutOther')}
            </button>
            <p className="mt-1 text-xs text-gray-400">{w('shiftStaysOpen')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
