import { createContext, useContext, useState, useCallback, useEffect, useMemo, ReactNode } from 'react';
import { API_URL } from '../lib/config';
import { expandMap, hasPermission as holds } from '@zaptill/core/permissions';   // A490
import { getCoveredTerminal } from '../lib/posTerminal';
import { posError, sayRefusal } from '../lib/posError';   // A506; phase 5: said in the screen's language
import { refreshSession, RefreshFailed, type RefreshAnswer } from '../lib/api';   // A506: one renewal
import { useLanguagePerson } from '@zaptill/ui/i18n';   // multilingual round 2: the screens follow the signed-in cashier's language

// ── Types ─────────────────────────────────────────────────────────────────────

export type BusinessMode =
  | 'restaurant'
  | 'cafe'
  | 'retail'
  | 'minimart'
  | 'parking'
  | 'petrol_station'
  | 'other';

export interface CashierSession {
  token:        string;
  refreshToken: string;   // stored here for server-side logout
  staffId:      string;
  staffName:    string;
  role:         string;
  branchId:     string;
  branchName:   string;
  businessType: BusinessMode;
  currency:     string;
  permissions:  Record<string, boolean>;
  /** A608: opened from the web dashboard ("Open POS", POST /api/auth/pos-session) — no PIN; signing out or locking
   *  returns them to the dashboard, and the owner is not sent away from the POS screen. */
  fromDashboard?: boolean;
}

// Exported so consumers can type the prop instead of falling back to `any`.
// Calling `.get<T>()` on an `any` value is TS2347 ("untyped function calls may
// not accept type arguments"), which is what produced eight of the dashboard's
// fourteen errors.
export interface PosApi {
  get:    <T>(path: string)                => Promise<T>;
  post:   <T>(path: string, body: unknown) => Promise<T>;
  patch:  <T>(path: string, body: unknown) => Promise<T>;
  delete: <T>(path: string)                => Promise<T>;
}

interface POSAuthContextType {
  session:             CashierSession | null;
  setCashierSession:   (s: CashierSession) => void;
  clearCashierSession: (callServer?: boolean) => Promise<void>;
  /** A490: does the signed-in person hold this FINE key (their map expanded — broad keys of an older map count). */
  hasPermission:       (key: string) => boolean;
  /** A490: the fine keys the signed-in person holds (expandMap of session.permissions; '*' for the owner). */
  held:                ReadonlySet<string>;
  posApi: PosApi;
}

// ── Storage key — scoped to userId (Fix 4) ────────────────────────────────────
// Using a userId-scoped key means two cashiers on the same browser tab each
// get their own isolated sessionStorage entry. The second cashier login no
// longer overwrites the first cashier's in-flight session.

const BASE_KEY = 'swiftpos_cashier_session';

function sessionKey(userId: string): string {
  return `${BASE_KEY}_${userId}`;
}

/**
 * A608: start a web POS session opened from the dashboard (the cloud's /api/auth/pos-session answer) — the only one in
 * this tab (any other is dropped, so the provider loads this one), its tokens where the POS surface reads them (api.ts).
 */
export function storeCashierSession(s: CashierSession): void {
  const drop: string[] = [];
  for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (k?.startsWith(BASE_KEY)) drop.push(k); }
  drop.forEach((k) => sessionStorage.removeItem(k));
  sessionStorage.setItem(sessionKey(s.staffId), JSON.stringify(s));
  localStorage.setItem('swiftpos_pos_token', s.token);
  if (s.refreshToken) localStorage.setItem('swiftpos_pos_refresh_token', s.refreshToken);
}

/** A608: a POS session this tab opened from the dashboard for this branch, still held — "Open POS" goes straight back. */
export function dashboardPosSession(branchId: string | null | undefined): CashierSession | null {
  const s = loadAnySession();
  return s && s.fromDashboard === true && !!branchId && s.branchId === branchId ? s : null;
}

// On boot, try to load any existing session (any userId)
function loadAnySession(): CashierSession | null {
  try {
    // Find any key that starts with our prefix
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(BASE_KEY)) {
        const raw = sessionStorage.getItem(key);
        if (raw) return JSON.parse(raw) as CashierSession;
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ── Context ───────────────────────────────────────────────────────────────────

const POSAuthContext = createContext<POSAuthContextType | null>(null);
const BASE_URL = API_URL;

export function POSAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<CashierSession | null>(loadAnySession);
  useLanguagePerson(session?.staffId ?? null);   // each cashier's own last language tap (PosLanguages)

  const setCashierSession = useCallback((s: CashierSession) => {
    // Write to userId-scoped key
    sessionStorage.setItem(sessionKey(s.staffId), JSON.stringify(s));
    setSession(s);
  }, []);

  const clearCashierSession = useCallback(async (callServer = true) => {
    if (callServer && session?.refreshToken) {
      // Fix 2: tell the server to revoke this refresh token
      try {
        await fetch(`${BASE_URL}/api/auth/logout`, {
          method:  'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${session.token}`,
          },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
      } catch {
        // Best-effort — don't block logout on network failure
      }
    }

    // Clear this cashier's scoped key
    if (session?.staffId) {
      sessionStorage.removeItem(sessionKey(session.staffId));
    }
    // Also clear any legacy unsoped key
    sessionStorage.removeItem(BASE_KEY);

    setSession(null);
  }, [session]);

  // Critical: when the POS access token expires and can't be refreshed, api.ts
  // fires 'swiftpos:session-expired'. Without reacting here, the cashier session
  // stays "active" while every API call 401s — the terminal silently breaks into
  // an empty "No products" screen with no shift controls. Dropping the session
  // sends the terminal back to the PIN lock, and the flag lets the lock screen
  // explain what happened.
  useEffect(() => {
    function onExpired() {
      sessionStorage.setItem('swiftpos_pos_expired', '1');
      clearCashierSession(false); // tokens already cleared by api.ts — no server call
    }
    window.addEventListener('swiftpos:session-expired', onExpired);
    return () => window.removeEventListener('swiftpos:session-expired', onExpired);
  }, [clearCashierSession]);

  // A506: a renewal made anywhere on the page (api.ts refreshSession) is this session's new pair and permission map.
  useEffect(() => {
    function onToken(e: Event) {
      const d = (e as CustomEvent<RefreshAnswer & { renewedFrom?: string }>).detail;
      if (!d?.accessToken) return;
      setSession((cur) => {
        // Only this session's own chain (another person's renewal in this tab's store is not theirs).
        if (!cur || (d.renewedFrom && d.renewedFrom !== cur.refreshToken)) return cur;
        const next: CashierSession = {
          ...cur,
          token: d.accessToken,
          refreshToken: d.refreshToken ?? cur.refreshToken,
          ...(d.permissions && typeof d.permissions === 'object' ? { permissions: d.permissions } : {}),
        };
        try { sessionStorage.setItem(sessionKey(cur.staffId), JSON.stringify(next)); } catch { /* storage blocked */ }
        return next;
      });
    }
    window.addEventListener('swiftpos:pos-token', onToken);
    return () => window.removeEventListener('swiftpos:pos-token', onToken);
  }, []);

  // A490: ONE rule for every PIN-session screen — the session's permission map expanded into fine keys (an older map's
  // broad keys become what they stood for; a map without the catalogue marker keeps what nobody was refused before).
  const held = useMemo<ReadonlySet<string>>(
    () => (session ? expandMap(session.permissions ?? {}) : new Set<string>()),
    [session],
  );
  const hasPermission = useCallback(
    (key: string) => !!session && holds(held, key),
    [session, held],
  );

  const posRequest = useCallback(
    async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
      const token = session?.token;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      // A273: adopt the covered till's identity so the cloud keys this request's
      // drawer to that till (device_id) instead of the shared web:<branch> one.
      const covered = getCoveredTerminal();
      if (covered?.device_id) headers['x-device-id'] = covered.device_id;
      // A608: the owner's POS session names no branch (as their dashboard's) — the branch they sell at goes with each
      // request, as the dashboard sends the branch picked. Anyone else's session is its branch (the cloud ignores this).
      if (session?.fromDashboard && session.branchId) headers['X-Branch-Id'] = session.branchId;

      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      // Any 401 — expired token OR permissions changed. Try one refresh + retry;
      // if that fails, end the session cleanly so the terminal returns to the PIN
      // lock with a message (instead of silently 401'ing every call).
      if (res.status === 401) {
        let retryError: Error | null = null;
        if (session?.refreshToken) {
          try {
            // A506: the page's ONE renewal (api.ts refreshSession) — the store and this session hold one token chain;
            // two copies renewed separately ended the session (A477 replay). The 'swiftpos:pos-token' listener below
            // takes the new pair and the current permission map (A490) into the session.
            const refreshData = await refreshSession(session.refreshToken);
            const newToken = refreshData.accessToken;
            if (newToken) {
              const retryRes = await fetch(`${BASE_URL}${path}`, {
                method,
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${newToken}`,
                  // A273: the retry must carry the same covered-till identity as
                  // the original request, or the drawer key would change on refresh.
                  ...(getCoveredTerminal()?.device_id ? { 'x-device-id': getCoveredTerminal()!.device_id } : {}),
                  ...(session?.fromDashboard && session.branchId ? { 'X-Branch-Id': session.branchId } : {}),   // A608
                },
                body: body !== undefined ? JSON.stringify(body) : undefined,
              });
              if (retryRes.status === 204) return undefined as T;
              const retryJson = await retryRes.json().catch(() => ({}));
              if (retryRes.ok) return retryJson as T;
              // A506: the session renewed, so this refusal is the request's own (POST /api/staff/clock answers 401
              // "Invalid PIN" for a mistyped PIN) — say it and keep the person signed in. This throw sat inside the
              // try below, so a wrong clock-in PIN fell through to "Session expired" and signed the cashier out.
              retryError = posError(retryJson, retryRes.status);
            }
          } catch (e) {
            // A transient renewal failure (no connection, 503 — the Android webview waking on a flaky link) is NOT
            // the end of the shift: the refresh token is untouched. Keep the cashier signed in and surface a retryable
            // error; the next tap renews once the cloud is back. Only a definitive 401 (the token is genuinely dead)
            // falls through to the PIN lock. Before this, a blip dropped the cashier to the PIN pad mid-shift.
            if (e instanceof RefreshFailed && !e.definitive) {
              throw new Error(sayRefusal('Could not reach the cloud — please try again'));
            }
            // definitive refusal — fall through to clean expiry
          }
          if (retryError) throw retryError;
        }
        // Couldn't refresh — return to the PIN lock with an explanation.
        sessionStorage.setItem('swiftpos_pos_expired', '1');
        await clearCashierSession(false);
        throw new Error(sayRefusal('Session expired — please log in again'));
      }

      if (res.status === 204) return undefined as T;
      const json = await res.json().catch(() => ({}));   // A506: a 502 page / plain-text limiter is not JSON
      if (!res.ok) throw posError(json, res.status);
      return json as T;
    },
    [session, setCashierSession, clearCashierSession],
  );

  const posApi = {
    get:    <T,>(path: string)                => posRequest<T>('GET',    path),
    post:   <T,>(path: string, body: unknown) => posRequest<T>('POST',   path, body),
    patch:  <T,>(path: string, body: unknown) => posRequest<T>('PATCH',  path, body),
    delete: <T,>(path: string)                => posRequest<T>('DELETE', path),
  };

  return (
    <POSAuthContext.Provider value={{
      session, setCashierSession, clearCashierSession, hasPermission, held, posApi,
    }}>
      {children}
    </POSAuthContext.Provider>
  );
}

export function usePOSAuth() {
  const ctx = useContext(POSAuthContext);
  if (!ctx) throw new Error('usePOSAuth must be used within POSAuthProvider');
  return ctx;
}
