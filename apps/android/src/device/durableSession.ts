/**
 * durableSession — keep the owner / manager phone signed in across a hard app-kill.
 *
 * The embedded dashboard persists its sign-in in the WebView's localStorage: the Supabase session (lib/supabase →
 * shop/supabaseReal, default `sb-<ref>-auth-token`) AND the ZapTill owner tokens (apps/dashboard lib/api.ts,
 * `swiftpos_*`). Android does NOT reliably keep WebView localStorage when the app's process is killed (swiped away /
 * low-memory) — so on the next cold boot getSession() finds nothing and the person is bounced to sign-in again. That is
 * the owner's #1. (The Shop POS never hit this: its session lives in Capacitor Preferences, not localStorage.)
 *
 * Fix: mirror those keys into Preferences (durable, native storage) and restore them into localStorage before the
 * dashboard reads them. localStorage stays the live API — Preferences is only the durable backing — so the dashboard and
 * Supabase are untouched. Writes mirror through; a sign-out removes the key, which removes the mirror, so a signed-out
 * person never resurrects. Owner-build only: call makeSessionDurable() before mounting the dashboard (screens/OwnerPhone).
 */
import { Preferences } from '@capacitor/preferences';

// localStorage keys that MUST survive a kill: the Supabase auth session and the ZapTill owner/pos tokens + branch pick.
// The `sb-…auth-token` match is deliberately un-anchored at the end: supabase-js stores a large session CHUNKED across
// `sb-<ref>-auth-token.0`, `.1`, … (and a `…-code-verifier` during sign-in) — every piece must be mirrored or the
// restored session is corrupt.
const MIRROR = [/^sb-.*auth-token/, /^swiftpos_/];
const shouldMirror = (k: string): boolean => MIRROR.some((re) => re.test(k));

// Preferences namespace for the mirror, so it never collides with the app's own keys (mode, secrets, …).
const PREFIX = 'zt_ls:';

let installed = false;

/**
 * Restore the persisted sign-in from Preferences into localStorage, then mirror future writes back. Idempotent; resolves
 * once localStorage holds whatever the last session left, so it is safe to await right before the dashboard mounts.
 */
export async function makeSessionDurable(): Promise<void> {
  if (installed) return;
  installed = true;

  // 1) Restore: Preferences → localStorage. Only fill a key that localStorage does NOT already hold, so a value written
  //    earlier this launch always wins over an older mirror (localStorage is never staler than Preferences — see §3).
  try {
    const { keys } = await Preferences.keys();
    for (const pk of keys) {
      if (!pk.startsWith(PREFIX)) continue;
      const lsKey = pk.slice(PREFIX.length);
      if (localStorage.getItem(lsKey) != null) continue;
      const { value } = await Preferences.get({ key: pk });
      if (value != null) localStorage.setItem(lsKey, value);
    }
  } catch { /* first run / Preferences unavailable — fall through; localStorage still works for this session */ }

  // 2) Mirror future writes/removals of the matching keys. localStorage stays authoritative and synchronous; the
  //    Preferences write is fire-and-forget (it only has to land before the NEXT kill, not before the next read).
  const origSet = localStorage.setItem.bind(localStorage);
  const origRemove = localStorage.removeItem.bind(localStorage);
  localStorage.setItem = (key: string, value: string): void => {
    origSet(key, value);
    if (shouldMirror(key)) void Preferences.set({ key: PREFIX + key, value }).catch(() => {});
  };
  localStorage.removeItem = (key: string): void => {
    origRemove(key);
    if (shouldMirror(key)) void Preferences.remove({ key: PREFIX + key }).catch(() => {});
  };

  // 3) Seed the mirror from whatever is already signed in (the first launch after this ships, before any new write).
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !shouldMirror(k)) continue;
      const v = localStorage.getItem(k);
      if (v != null) void Preferences.set({ key: PREFIX + k, value: v }).catch(() => {});
    }
  } catch { /* non-critical */ }
}
