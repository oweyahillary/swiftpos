/**
 * PinScreen — the Shop POS's door: a person enters their PIN (Till stage 1, online; shop/pinSignIn.ts), and the web POS
 * screens open as them. Locking the POS (its 🔒 Lock) comes back here. Staff, managers and owners alike use their PIN on a
 * POS (docs/designs/ANDROID-APP-DESIGN.md §2) — nobody signs in with an email here.
 *
 * Arriving here ends the last person's web POS sign-in on this tablet (their tokens are removed from the page's storage):
 * a person's sign-in never outlives their turn on a POS (A415).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLongPress } from '../../shop/useLongPress';
import { signInWithPin, PinRefused } from '../../shop/pinSignIn';
import type { PosSession } from '../../shop/tillSession';
import { PIN_MAX, PIN_MIN } from '../../shop/rules';
import { applyShopBrand } from '../../shop/brandTheme';
import { beginOfflineSignIn, resolveOfflinePin, OfflinePinRefused, readRoster, type RosterStaff } from '../../shop/offlinePin';
import { bcryptVerify } from '../../shop/pinVerify';
import { holdPin, clearHeldPin } from '../../shop/offlineUpgrade';
import { refreshRoster } from '../../shop/roster';
import { verifyPinAtServer } from '../../shop/branchPin';
import { readServerLink } from '../../shop/branchServer';
import { TABLET_WORDS } from '@zaptill/core/words/tablet';
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';
import { sayError } from '@zaptill/ui/serverErrors';
import { ShopPage } from './ShopLanguages';

/** The web POS screens keep the person's tokens here (apps/dashboard lib/api.ts TOKEN_KEYS). */
const PERSON_TOKENS = ['swiftpos_pos_token', 'swiftpos_pos_refresh_token', 'swiftpos_access_token', 'swiftpos_refresh_token'];

function forgetLastPerson(): void {
  try {
    for (const k of PERSON_TOKENS) localStorage.removeItem(k);
    const drop: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (k?.startsWith('swiftpos_cashier_session')) drop.push(k); }
    drop.forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable: nothing kept either */ }
}

/** The client's logo, cached by the web POS from pos/init after the first sign-in (localStorage); '' until then → the Z mark. */
function readShopLogo(): string {
  try { return localStorage.getItem('swiftpos_shop_logo') || ''; } catch { return ''; }
}

/** A refused PIN in the POS's language: the POS's own reasons from its words, the cloud's by its code (sayError), else as it came. */
const REASON_WORD = { offline: 'noConnection', disabled: 'disabled', tooMany: 'pinTooMany', wrong: 'pinWrong', shared: 'pinShared' } as const;

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

export default function PinScreen(props: { till: PosSession; version: string; online: boolean }) {
  return <ShopPage><PinPad {...props} /></ShopPage>;
}

function PinPad({ till, version, online }: { till: PosSession; version: string; online: boolean }) {
  const navigate = useNavigate();
  const w = useWords(TABLET_WORDS);   // multilingual: the POS's language (ShopLanguages, around every Shop POS screen)
  const refusalWords = (e: unknown): string => {
    const reason = e instanceof PinRefused || e instanceof OfflinePinRefused ? e.reason : null;
    if (reason) return w(REASON_WORD[reason]);
    const message = e instanceof Error ? e.message : String(e);
    return sayError(message, e instanceof PinRefused ? e.code : null);
  };
  // Hidden technician door to This device (printer setup, Reset app, Join again): long-press the header, as the desktop
  // hides its tech page behind a long-press on the logo. No visible link — a cashier never sees it.
  const techDoor = useLongPress(() => navigate('/pos/device'));
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // Till stage 2 offline sign-in: the cached roster (empty until this POS has been online once). Offline resolves the PIN
  // to its one person LOCALLY (resolveOfflinePin, the bcrypt mirror of the cloud's /verify-pin), so the screen is a plain
  // PIN pad — PIN-first like online and like the desktop POS, never a name to pick (which would leak who works here).
  const [roster, setRoster] = useState<RosterStaff[]>([]);
  // Till stage 3: whether this POS joined a branch server. When it did, the server verifies the PIN on the LAN (shop/
  // branchPin.ts) — so a joined POS can sign in even offline with no cached roster yet (the "no staff saved" screen below
  // is for a lone cloud POS only).
  const [hasLink, setHasLink] = useState(false);
  const logo = readShopLogo();
  // A fresh PIN screen means the last person's turn is over (start, Lock, or Sign out): forget them, and drop any held
  // offline PIN so a reconnect never upgrades a signed-out session (shop/offlineUpgrade.ts).
  useEffect(() => { forgetLastPerson(); void clearHeldPin(); applyShopBrand(); }, []);
  useEffect(() => { void readRoster(till.branchId).then(setRoster).catch(() => {}); }, [till.branchId]);
  useEffect(() => { void readServerLink().then((l) => setHasLink(!!l)).catch(() => {}); }, []);

  const press = (k: (typeof KEYS)[number]) => {
    setProblem('');
    if (k === 'clear') setPin('');
    else if (k === 'back') setPin((p) => p.slice(0, -1));
    else setPin((p) => (p.length < PIN_MAX ? p + k : p));
  };

  const signIn = async () => {
    if (pin.length < PIN_MIN || busy) return;
    setBusy(true); setProblem('');
    try {
      let session;
      // Till stage 3, Slice C: a joined branch server checks the PIN on the LAN FIRST — its roster is the authority and
      // works with no internet at either end. Only a 'no' from it is final; anything else (server down, old build, a
      // throttle, no server joined) falls through to the cloud, then to the Stage-2 offline check (shop/branchPin.ts).
      const viaServer = await verifyPinAtServer(pin, till);
      if (viaServer.outcome === 'session') {
        session = viaServer.session;
        if (online) void refreshRoster();   // keep this POS's own cached verifiers fresh for the deepest (both-down) fallback
      } else if (viaServer.outcome === 'refused') {
        throw new PinRefused(viaServer.words, viaServer.own ? 'wrong' : null);   // the LAN authority said no — final, never re-asked of the cloud
      } else if (online) {
        session = await signInWithPin(pin, version);   // the cloud resolves the PIN to the person (Till stage 1)
        void refreshRoster();   // we are online with a working session — cache the branch roster so the NEXT sign-in works offline
      } else {
        // Offline: resolve the PIN to its one person against the cached bcrypt verifiers (the mirror of /verify-pin), then
        // grant a provisional session; the PIN is HELD and re-verified with the cloud when the connection returns. A wrong
        // PIN is refused here and now; a PIN shared by two people is refused the way the cloud refuses it (PIN_NOT_UNIQUE).
        const who = resolveOfflinePin(roster, pin, bcryptVerify);
        if (who === 'ambiguous') throw new OfflinePinRefused('This PIN is used by more than one person. Ask a manager to reset the PINs before signing in.', 'shared');
        if (who === 'none') throw new OfflinePinRefused('That PIN is not right.', 'wrong');
        const { session: s, held } = beginOfflineSignIn(roster, till, who.id, pin, bcryptVerify);
        await holdPin(held);
        session = s;
      }
      const pos = await import('@zaptill/dashboard-pos');
      pos.storeCashierSession(session);
      navigate('/pos/cashier');
    } catch (e) {
      setPin('');
      setProblem(refusalWords(e));
    } finally { setBusy(false); }
  };

  return (
    <main className="screen pin-screen">
      {/* A vertical stack, like the desktop PinPage / lock screen (owner, 2026-11-09 — "Logo, branch, enter PIN, keypad"):
          the client logo on top, then the business · branch, then the prompt and the pad. The till name is not shown — the
          branch already says where this is, and a cashier needs the name, not the terminal id. */}
      <header className="brand" {...techDoor}>
        {logo
          ? <img className="brand-logo" src={logo} alt="" />
          : <span className="mark" aria-hidden="true">Z</span>}
        <span>{till.businessName}{till.branchName ? ` · ${till.branchName}` : ''}</span>
      </header>
      <LanguageToggle className="ghost" />
      {!online && roster.length === 0 && !hasLink ? (
        <>
          <h1>{w('offline')}</h1>
          <p className="note">{w('noStaffSaved')}</p>
        </>
      ) : (
        <>
          {/* PIN-first, online and offline alike: the person keys their PIN and the cloud (online) or the cached verifier
              (offline) resolves it to them — no name is shown. The top banner / sync bar already says when it is offline. */}
          <h1>{w('enterPin')}</h1>
          <div className="pin-dots" aria-label={w('digitsEntered', { count: pin.length })}>
            {Array.from({ length: Math.max(PIN_MIN, pin.length) }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}
          </div>
          <div className="pin-pad">
            {KEYS.map((k) => (
              <button key={k} className="pin-key" disabled={busy} onClick={() => press(k)}>
                {k === 'clear' ? w('clear') : k === 'back' ? '⌫' : k}
              </button>
            ))}
          </div>
          {problem && <p className="problem" role="alert">{problem}</p>}
          <button className="primary" disabled={busy || pin.length < PIN_MIN} onClick={() => void signIn()}>{busy ? w('signingIn') : online ? w('signIn') : w('signInOffline')}</button>
        </>
      )}
      {/* The build, so a tester can tell one install from the next at a glance (owner, 2026-11-11). */}
      <p className="pin-version">ZapTill v{version}</p>
    </main>
  );
}
