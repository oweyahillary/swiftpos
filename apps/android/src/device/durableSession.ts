/**
 * durableSession — keep the owner / manager phone signed in across a hard app-kill.
 *
 * The embedded dashboard persists its sign-in in the WebView's localStorage: the Supabase session (lib/supabase →
 * shop/supabaseReal, default `sb-<ref>-auth-token`, possibly CHUNKED across `.0`, `.1`, …) AND the ZapTill owner tokens
 * (apps/dashboard lib/api.ts, `swiftpos_*`). Android does NOT keep WebView localStorage when the app's process is killed
 * (swiped away / low-memory), so on the next cold boot getSession() finds nothing and the person is bounced to sign-in.
 * That is the owner's #1. (The Shop POS never hit this: its session lives in Capacitor Preferences, not localStorage.)
 *
 * Fix: mirror those keys into Preferences (durable native storage) and restore them into localStorage BEFORE the dashboard
 * reads them on the next boot.
 *
 * Why a lifecycle SNAPSHOT, not a localStorage.setItem hook (2026-12-09): the first version patched setItem to mirror each
 * write. But Supabase's gotrue client does not necessarily write the session through the patched instance method, so the
 * `sb-…auth-token` never reached Preferences and the owner was still signed out on kill (immediate bounce, swipe-kill
 * only — confirmed). Instead we read whatever is in localStorage — however it was written — and copy it to Preferences at
 * the moments Android gives us before it can kill the app: pause, going inactive, and the page being hidden. A backgrounded
 * process stays alive long enough for these async writes to land, so the LATEST sign-in is always mirrored. This depends on
 * nothing inside Supabase or the token layer.
 */
import { Preferences } from '@capacitor/preferences';
import { App as NativeApp } from '@capacitor/app';

// localStorage keys that MUST survive a kill: the Supabase auth session (un-anchored so the chunked `…auth-token.0/.1`
// and the sign-in `…-code-verifier` are all caught) and the ZapTill owner/pos tokens + branch pick.
const MIRROR = [/^sb-.*auth-token/, /^swiftpos_/];
const shouldMirror = (k: string): boolean => MIRROR.some((re) => re.test(k));

// Preferences namespace for the mirror, so it never collides with the app's own keys (mode, secrets, …).
const PREFIX = 'zt_ls:';

let installed = false;

/** Every sign-in key currently in localStorage. */
function liveKeys(): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && shouldMirror(k)) out.push(k);
  }
  return out;
}

/**
 * Copy the live sign-in from localStorage into Preferences, and drop any mirrored key localStorage no longer holds, so a
 * sign-out (which clears those keys) is not resurrected on the next boot. Fire-and-forget safe; never throws.
 */
async function snapshot(): Promise<void> {
  try {
    const live = new Set(liveKeys());
    for (const k of live) {
      const v = localStorage.getItem(k);
      if (v != null) await Preferences.set({ key: PREFIX + k, value: v });
    }
    const { keys } = await Preferences.keys();
    for (const pk of keys) {
      if (!pk.startsWith(PREFIX)) continue;
      if (!live.has(pk.slice(PREFIX.length))) await Preferences.remove({ key: pk });
    }
    console.info('[durableSession] snapshot', live.size, 'key(s)');
  } catch { /* Preferences unavailable — nothing to mirror */ }
}

/**
 * Restore the persisted sign-in from Preferences into localStorage, then keep it mirrored. Idempotent; resolves once
 * localStorage holds whatever the last session left, so it is safe to await right before the dashboard mounts.
 */
export async function makeSessionDurable(): Promise<void> {
  if (installed) return;
  installed = true;

  // 1) Restore: Preferences → localStorage, before the dashboard (and its Supabase client) read anything. Only fill a key
  //    localStorage does NOT already hold, so a value written earlier this launch always wins over an older mirror.
  try {
    const { keys } = await Preferences.keys();
    let restored = 0;
    for (const pk of keys) {
      if (!pk.startsWith(PREFIX)) continue;
      const lsKey = pk.slice(PREFIX.length);
      if (localStorage.getItem(lsKey) != null) continue;
      const { value } = await Preferences.get({ key: pk });
      if (value != null) { localStorage.setItem(lsKey, value); restored++; }
    }
    console.info('[durableSession] restored', restored, 'key(s)');
  } catch { /* first run / Preferences unavailable — localStorage still works for this session */ }

  // 2) Mirror the session to durable storage at every moment the app may be about to die. Android always delivers one of
  //    these before it kills a backgrounded process; reading localStorage here captures the Supabase session and the
  //    ZapTill tokens however they were written.
  try { void NativeApp.addListener('pause', () => { void snapshot(); }); } catch { /* not native */ }
  try { void NativeApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) void snapshot(); }); } catch { /* not native */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void snapshot(); });
  // A sign-out / expiry clears the keys; mirror that promptly so the cleared state is what a later boot restores.
  window.addEventListener('swiftpos:session-expired', () => { void snapshot(); });

  // 3) Seed now, in case a session is already signed in (first launch after this ships, or sign-in before a snapshot).
  void snapshot();
}
