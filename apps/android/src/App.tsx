/**
 * App — the first-launch question until the device has a mode, then that mode's screen: a Shop POS joins and sells (Till
 * stage 1, docs/designs/ANDROID-APP-DESIGN.md §11); an owner's phone shows Stage 0's placeholder (updates, Reset app) until Owner
 * stage A. docs/designs/ANDROID-APP-DESIGN.md §2 and "Stage 0 — built".
 */
import { useEffect, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { readMode, saveMode, surfaceOf, type DeviceMode } from './device/mode';
import { resetApp } from './device/reset';
import { startReporting } from './errors/reporter';
import { forgetDownloads } from './updates/updater';
import ChooseMode from './screens/ChooseMode';
import ModeHome from './screens/ModeHome';
import ShopPos from './screens/shop/ShopPos';
import OwnerPhone from './screens/OwnerPhone';
import Welcome, { hasSeenWelcome } from './screens/Welcome';
import ShopLanguages from './screens/shop/ShopLanguages';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { useWords } from '@zaptill/ui/i18n';

/** Starting up, or why it could not: in the phone's language (ShopLanguages around it). */
function Starting({ problem }: { problem?: string }) {
  const w = useWords(DEVICE_WORDS);
  if (problem == null) return <main className="screen centre"><p className="note">{w('starting')}</p></main>;
  return <main className="screen"><h1>{w('couldNotStart')}</h1><p className="problem">{problem}</p></main>;
}

/** The installed APK's version (its versionName); the build's own in a browser preview. */
async function installedVersion(): Promise<string> {
  try { return (await NativeApp.getInfo()).version; } catch { return __APP_VERSION__; }
}

type State = { kind: 'loading' } | { kind: 'choose'; version: string } | { kind: 'ready'; mode: DeviceMode; version: string } | { kind: 'failed'; message: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  // The first-launch intro, shown ONCE before anything else — the first thing after install, whatever this device will
  // become (it is not tied to a mode). null = still reading the preference, so there is no flash of "What is this
  // device?" before it. See screens/Welcome.tsx.
  const [showWelcome, setShowWelcome] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      void forgetDownloads();
      const [version, mode, seenWelcome] = await Promise.all([installedVersion(), readMode(), hasSeenWelcome()]);
      setShowWelcome(!seenWelcome);
      if (!mode) { setState({ kind: 'choose', version }); return; }
      setState({ kind: 'ready', mode, version });
      void startReporting(surfaceOf(mode), version);
    })().catch((e) => setState({ kind: 'failed', message: e instanceof Error ? e.message : String(e) }));
  }, []);

  // Hardware back on the intro: let Welcome consume it (previous slide, or minimise on the first) — never fall through
  // to exit the app mid-intro. Active only while the intro is up (before any mode, so the mode back handlers are off).
  const onWelcome = showWelcome === true;
  useEffect(() => {
    if (!onWelcome) return;
    let handle: { remove: () => void } | undefined;
    void NativeApp.addListener('backButton', () => {
      const ev = new CustomEvent('zaptill:back', { cancelable: true });
      window.dispatchEvent(ev);
      if (!ev.defaultPrevented) void NativeApp.minimizeApp();
    }).then((h) => { handle = h; });
    return () => { handle?.remove(); };
  }, [onWelcome]);

  // Android hardware back: close the topmost open POS overlay (apps/dashboard hooks/useBackDismiss dispatches on this
  // event), else leave the tech page. On the PIN pad or the selling screen it does nothing — a stray press must never sign
  // a cashier out or exit the app; they lock deliberately with the in-app Lock button.
  const shopPosReady = state.kind === 'ready' && state.mode === 'shop-pos';
  useEffect(() => {
    if (!shopPosReady) return;
    let handle: { remove: () => void } | undefined;
    void NativeApp.addListener('backButton', () => {
      const ev = new CustomEvent('zaptill:back', { cancelable: true });
      window.dispatchEvent(ev);
      if (ev.defaultPrevented) return;   // an overlay consumed the press
      if (window.location.pathname === '/pos/device') { window.history.back(); return; }   // leave This device → PIN pad
    }).then((h) => { handle = h; });
    return () => { handle?.remove(); };
  }, [shopPosReady]);

  // Owner / manager phone hardware back. The dashboard's overlays (the More sheet, the notifications
  // sheet, any page modal) register on the SAME LIFO stack (apps/dashboard hooks/useBackDismiss) and
  // consume the press to close WITHOUT a router jump — the "it behaves like a webpage" fix. With no
  // overlay open, back steps back one SCREEN (Reports detail → Reports, a section → Home); at Home it
  // backgrounds the app, the native Android gesture — never a surprise sign-out.
  const ownerPhoneReady = state.kind === 'ready' && state.mode === 'owner-phone';
  useEffect(() => {
    if (!ownerPhoneReady) return;
    let handle: { remove: () => void } | undefined;
    void NativeApp.addListener('backButton', () => {
      const ev = new CustomEvent('zaptill:back', { cancelable: true });
      window.dispatchEvent(ev);
      if (ev.defaultPrevented) return;                                   // an overlay consumed the press
      if (window.location.pathname === '/dashboard') { void NativeApp.minimizeApp(); return; }   // at Home → background
      window.history.back();                                            // otherwise step back one screen
    }).then((h) => { handle = h; });
    return () => { handle?.remove(); };
  }, [ownerPhoneReady]);

  // Every screen before the device has a mode, in the phone's language (ShopLanguages: no business language yet).
  if (state.kind === 'loading' || showWelcome === null) return <ShopLanguages><Starting /></ShopLanguages>;
  if (state.kind === 'failed') return <ShopLanguages><Starting problem={state.message} /></ShopLanguages>;
  // The intro comes first — before "What is this device?" — and only once.
  if (showWelcome) return <ShopLanguages><Welcome onDone={() => setShowWelcome(false)} /></ShopLanguages>;
  if (state.kind === 'choose') {
    const version = state.version;
    return <ShopLanguages><ChooseMode onChosen={async (mode) => {
      await saveMode(mode);
      setState({ kind: 'ready', mode, version });
      void startReporting(surfaceOf(mode), version);
    }} /></ShopLanguages>;
  }
  const onReset = async () => {
    await resetApp();
    window.history.replaceState(null, '', '/');
    setState({ kind: 'choose', version: state.version });
  };
  // A Shop POS joins, takes PINs and sells (screens/shop). The owner / manager phone opens the dashboard itself — sign in
  // and see reports, overview and analytics, by branch (Owner stage A, screens/OwnerPhone). ModeHome stays as a safety net.
  if (state.mode === 'shop-pos') return <ShopPos version={state.version} onReset={onReset} />;
  if (state.mode === 'owner-phone') return <OwnerPhone version={state.version} onReset={onReset} />;
  return <ShopLanguages><ModeHome mode={state.mode} version={state.version} onReset={onReset} /></ShopLanguages>;
}
