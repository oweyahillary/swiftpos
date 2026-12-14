/**
 * durableAuthCore — the pure decisions behind keeping the owner / manager phone signed in across a hard app-kill.
 *
 * No Capacitor, no DOM: the Android shell (device/durableSession.ts) wires these to Capacitor Preferences and the
 * WebView's localStorage, and the tests run them directly. Keeping the rules here means the thing that decides WHAT
 * survives a kill is covered without a device.
 */

/**
 * localStorage keys whose value MUST survive the process being killed (swiped from Recents / low-memory):
 *   - the Supabase auth session — `sb-<ref>-auth-token`, possibly CHUNKED across `…auth-token.0/.1`, and the sign-in
 *     `…auth-token-code-verifier` (all caught by the wildcard);
 *   - every ZapTill owner / POS token and the branch pick — api.ts TOKEN_KEYS, all `swiftpos_*`.
 * The 30-day `swiftpos_refresh_token` is the one that actually keeps the owner in: on a cold boot the first API call
 * renews the 15-minute access token from it (lib/api.ts request() 401 → refresh), so the person never sees sign-in.
 */
export const AUTH_KEY_PATTERNS: readonly RegExp[] = [/^sb-.*auth-token/, /^swiftpos_/];

export function isDurableAuthKey(key: string): boolean {
  return AUTH_KEY_PATTERNS.some((re) => re.test(key));
}

/** Preferences namespace for the durable copy, so it never collides with the app's own keys (mode, secrets, welcome…). */
export const PREF_PREFIX = 'zt_ls:';

export const prefKeyFor = (lsKey: string): string => PREF_PREFIX + lsKey;
export const lsKeyFrom = (prefKey: string): string | null =>
  prefKey.startsWith(PREF_PREFIX) ? prefKey.slice(PREF_PREFIX.length) : null;

/**
 * Boot restore plan: from the durable copy (Preferences key→value) choose what to write into localStorage. Only a key
 * localStorage does NOT already hold is restored, so a value written earlier THIS launch always wins over an older
 * copy (a sign-in before the first snapshot). Anything outside our namespace, or not an auth key, is ignored — the
 * mirror never resurrects a stray key.
 */
export function planHydration(
  persisted: Record<string, string>,
  hasLive: (lsKey: string) => boolean,
): Array<{ key: string; value: string }> {
  const out: Array<{ key: string; value: string }> = [];
  for (const [pk, value] of Object.entries(persisted)) {
    const lsKey = lsKeyFrom(pk);
    if (lsKey == null) continue;
    if (!isDurableAuthKey(lsKey)) continue;
    if (hasLive(lsKey)) continue;
    out.push({ key: lsKey, value });
  }
  return out;
}

/**
 * Snapshot reconcile plan (the belt-and-braces backup to the write-through): given the auth keys live in localStorage
 * now (key→value) and the durable copy's keys, return the durable writes to make and the durable keys to DROP because
 * localStorage no longer holds them — a sign-out cleared those, so a later boot must restore the cleared state, not an
 * old signed-in one.
 */
export function planSnapshot(
  live: Record<string, string>,
  persistedKeys: readonly string[],
): { set: Array<{ key: string; value: string }>; remove: string[] } {
  const liveAuth = Object.entries(live).filter(([k]) => isDurableAuthKey(k));
  const set = liveAuth.map(([k, value]) => ({ key: prefKeyFor(k), value }));
  const liveSet = new Set(liveAuth.map(([k]) => k));
  const remove = persistedKeys.filter((pk) => {
    const lsKey = lsKeyFrom(pk);
    return lsKey != null && isDurableAuthKey(lsKey) && !liveSet.has(lsKey);
  });
  return { set, remove };
}
