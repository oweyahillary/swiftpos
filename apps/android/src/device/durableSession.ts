/**
 * durableSession — keep the owner / manager phone signed in across a hard app-kill (swiped from Recents / low-memory).
 *
 * The embedded dashboard keeps its sign-in in the WebView's localStorage: the Supabase session (`sb-…auth-token`,
 * possibly chunked) AND the ZapTill tokens (`swiftpos_*`, apps/dashboard lib/api.ts). Android does NOT keep WebView
 * localStorage when the app's process is killed, so on the next cold boot getSession() finds nothing and the person is
 * bounced to sign-in. That is the owner's #1.
 *
 * REWRITE (2026-12-13). The previous version only took a SNAPSHOT of localStorage → Preferences at `pause` / `hidden`.
 * On a swipe-kill the async Preferences write raced the process death and lost, so the session still didn't survive a
 * "clear from RAM". This version makes the durable copy the source of truth, WRITE-THROUGH: every write to an auth key
 * is copied to Preferences the instant it happens — at sign-in and at each 15-minute token renewal, in the FOREGROUND,
 * with all the time in the world to land — so the session is durable long before any kill can happen. On boot we
 * hydrate those keys back into localStorage BEFORE React renders (so the dashboard's Supabase client reads a live
 * session on a cold boot). The pause snapshot stays only as a cheap backup.
 *
 * Write-through is a Storage.prototype patch, not a per-instance hook. The earlier attempt patched the localStorage
 * INSTANCE method and gotrue bypassed it (it had already captured a reference). A prototype method cannot be captured
 * around, and both writers — gotrue's default storage and api.ts — call `localStorage.setItem/removeItem`, so every
 * auth write is caught however it was made.
 */
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App as NativeApp } from '@capacitor/app';
import { isDurableAuthKey, prefKeyFor, PREF_PREFIX, planHydration, planSnapshot } from './durableAuthCore';

let installed = false;

/** Fire-and-forget persist of one auth key; runs in the foreground at write time, so it lands long before any kill. */
function persist(lsKey: string, value: string): void {
  void Preferences.set({ key: prefKeyFor(lsKey), value }).catch(() => { /* best-effort */ });
}
function drop(lsKey: string): void {
  void Preferences.remove({ key: prefKeyFor(lsKey) }).catch(() => { /* best-effort */ });
}

/** Patch Storage.prototype so every write to an auth key — however it is called — is mirrored to Preferences. */
function installWriteThrough(): void {
  const proto = Storage.prototype;
  const origSet = proto.setItem;
  const origRemove = proto.removeItem;
  const origClear = proto.clear;
  const isLocal = (s: Storage): boolean => { try { return s === window.localStorage; } catch { return false; } };

  proto.setItem = function (this: Storage, key: string, value: string): void {
    origSet.call(this, key, value);
    if (isLocal(this) && isDurableAuthKey(key)) persist(key, String(value));
  };
  proto.removeItem = function (this: Storage, key: string): void {
    origRemove.call(this, key);
    if (isLocal(this) && isDurableAuthKey(key)) drop(key);
  };
  proto.clear = function (this: Storage): void {
    const hit = isLocal(this);
    const authKeys: string[] = [];
    if (hit) for (let i = 0; i < this.length; i++) { const k = this.key(i); if (k && isDurableAuthKey(k)) authKeys.push(k); }
    origClear.call(this);
    if (hit) for (const k of authKeys) drop(k);
  };
}

/** Every auth key/value live in localStorage right now. */
function liveAuth(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && isDurableAuthKey(k)) { const v = localStorage.getItem(k); if (v != null) out[k] = v; }
  }
  return out;
}

/** Re-assert the whole durable set from localStorage (backup to the write-through). Never throws. */
async function snapshot(): Promise<void> {
  try {
    const { keys } = await Preferences.keys();
    const { set, remove } = planSnapshot(liveAuth(), keys);
    for (const { key, value } of set) await Preferences.set({ key, value });
    for (const key of remove) await Preferences.remove({ key });
  } catch { /* Preferences unavailable — nothing to mirror */ }
}

/**
 * Install durable auth. Call ONCE at startup (main.tsx), awaited before React renders, so localStorage already holds
 * the kept session when the dashboard — and its Supabase client — first read it. No-op off-native: a browser's
 * localStorage is already durable. Never throws into startup.
 */
export async function installDurableAuth(): Promise<void> {
  if (installed) return;
  installed = true;
  if (!Capacitor.isNativePlatform()) return;

  // 1) Write-through FIRST, synchronously, before any dashboard / Supabase code can write a session this launch.
  try { installWriteThrough(); } catch { /* Storage unavailable — nothing to patch */ }

  // 2) Hydrate the kept session from Preferences into localStorage (only keys not already written this launch). The
  //    setItem here re-persists the same value through the patch — a harmless no-op that keeps step 1 unconditional.
  try {
    const { keys } = await Preferences.keys();
    const persisted: Record<string, string> = {};
    for (const pk of keys) {
      if (!pk.startsWith(PREF_PREFIX)) continue;
      const { value } = await Preferences.get({ key: pk });
      if (value != null) persisted[pk] = value;
    }
    const plan = planHydration(persisted, (k) => localStorage.getItem(k) != null);
    for (const { key, value } of plan) localStorage.setItem(key, value);
    console.info('[durableSession] hydrated', plan.length, 'key(s)');
  } catch { /* first run / Preferences unavailable — localStorage still works for this session */ }

  // 3) Backup snapshot at every moment Android may be about to kill a backgrounded process, and when a session ends.
  try { void NativeApp.addListener('pause', () => { void snapshot(); }); } catch { /* not native */ }
  try { void NativeApp.addListener('appStateChange', ({ isActive }) => { if (!isActive) void snapshot(); }); } catch { /* not native */ }
  try { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void snapshot(); }); } catch { /* no document */ }
  try { window.addEventListener('swiftpos:session-expired', () => { void snapshot(); }); } catch { /* no window */ }

  // 4) Seed now, covering a session already signed in before this first ran (first launch after this ships).
  void snapshot();
}
