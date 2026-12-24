/**
 * api.ts — HTTP client for the SwiftPOS dashboard.
 *
 * Token strategy (two separate key-spaces, never mixed):
 *
 *   OWNER surface  (/dashboard/*, /login)
 *     swiftpos_access_token   — 15-min SwiftPOS JWT (owner login)
 *     swiftpos_refresh_token  — 30-day refresh token
 *
 *   POS surface  (/pos/*, /manager)
 *     swiftpos_pos_token          — cashier/manager SwiftPOS JWT
 *     swiftpos_pos_refresh_token  — 30-day refresh token
 *
 * On logout, clearAllTokens() wipes EVERY key so no session leaks
 * across owner → cashier or device-sharing scenarios.
 */

import { supabase } from './supabase';

import { API_URL } from './config';
import { posError, sayRefusal, speakErrorsWith } from './posError';   // A506
import { loadErrorWords, sayError } from '@zaptill/ui/serverErrors';   // multilingual phase 5: refusals in the screen's language
import { ownTerminal } from './posTerminal';   // Till stage 1: the Android Shop POS (lib/shopPos.ts)
// One speaker for every refusal this app shows (this client, the POS's posApi through posError): the translated screen's
// language, the cloud's English otherwise. The word lists load on their own, once.
speakErrorsWith(sayError);
void loadErrorWords();
const BASE_URL = API_URL;

// ── Storage keys (single source of truth) ────────────────────────────────────
export const TOKEN_KEYS = {
  ownerAccess:   'swiftpos_access_token',
  ownerRefresh:  'swiftpos_refresh_token',
  posAccess:     'swiftpos_pos_token',
  posRefresh:    'swiftpos_pos_refresh_token',
  activeBranch:  'swiftpos_active_branch',
  cashierSession:'swiftpos_cashier_session',   // sessionStorage
} as const;

function onPosSurface(): boolean {
  return typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/pos') ||
     window.location.pathname.startsWith('/manager'));
}

function accessKey():  string { return onPosSurface() ? TOKEN_KEYS.posAccess  : TOKEN_KEYS.ownerAccess; }
function refreshKey(): string { return onPosSurface() ? TOKEN_KEYS.posRefresh : TOKEN_KEYS.ownerRefresh; }

// ── Token storage ─────────────────────────────────────────────────────────────

export function storeSwiftPOSToken(token: string)  { localStorage.setItem(accessKey(),  token); }
export function storeRefreshToken(token: string)   { localStorage.setItem(refreshKey(), token); }

/**
 * Full wipe — call this on owner logout or session expiry.
 * Clears ALL SwiftPOS tokens, branch selection, and cashier session
 * so no stale data leaks to the next user on a shared device.
 * Also revokes the owner refresh token server-side (best effort).
 */
export function clearAllTokens() {
  // Best-effort server-side revocation of the owner refresh token
  const ownerRefresh = localStorage.getItem(TOKEN_KEYS.ownerRefresh);
  const ownerAccess  = localStorage.getItem(TOKEN_KEYS.ownerAccess);
  if (ownerRefresh) {
    fetch(`${BASE_URL}/api/auth/logout`, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        ...(ownerAccess ? { 'Authorization': `Bearer ${ownerAccess}` } : {}),
      },
      body: JSON.stringify({ refreshToken: ownerRefresh }),
    }).catch(() => {}); // fire-and-forget
  }

  localStorage.removeItem(TOKEN_KEYS.ownerAccess);
  localStorage.removeItem(TOKEN_KEYS.ownerRefresh);
  localStorage.removeItem(TOKEN_KEYS.posAccess);
  localStorage.removeItem(TOKEN_KEYS.posRefresh);
  localStorage.removeItem(TOKEN_KEYS.activeBranch);
  // Clear all scoped cashier session keys
  const keysToRemove: string[] = [];
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i);
    if (key?.startsWith(TOKEN_KEYS.cashierSession)) keysToRemove.push(key);
  }
  keysToRemove.forEach(k => sessionStorage.removeItem(k));
  sessionStorage.removeItem(TOKEN_KEYS.cashierSession); // legacy unsoped key
}

function getStoredAccessToken():  string | null {
  // A260: prefer the surface's token, but fall back to whichever token exists.
  // A manager works the *dashboard* (Receiving/Reports) where onPosSurface() is
  // false, so accessKey() pointed at the absent owner token and every `api` call
  // — incl. BusinessContext's /api/business — 401'd, leaving the business null so
  // documents printed "SwiftPOS". Falling back to the POS token they DO hold fixes
  // it (and any other manager-dashboard `api` call that was silently failing).
  return localStorage.getItem(accessKey())
      || localStorage.getItem(TOKEN_KEYS.posAccess)
      || localStorage.getItem(TOKEN_KEYS.ownerAccess);
}
function getStoredRefreshToken(): string | null {
  // A267: the refresh half of A260. A manager works the dashboard surface where
  // refreshKey() points at the (absent) OWNER refresh token, so refreshAccessToken()
  // threw "No refresh token" — the 401 handler then failed to refresh and every call
  // 401'd once the access token expired (business, tables, pos/init, …). Fall back to
  // whichever refresh token exists (the POS one they actually hold) so refresh works.
  return localStorage.getItem(refreshKey())
      || localStorage.getItem(TOKEN_KEYS.posRefresh)
      || localStorage.getItem(TOKEN_KEYS.ownerRefresh);
}

// ── Session-expired event ─────────────────────────────────────────────────────
// Fired when a token refresh fails. AuthContext listens and signs out cleanly.
// Using a custom event avoids window.location hacks that break the router.

let sessionExpiredFired = false;

export function signalSessionExpired() {
  if (sessionExpiredFired) return;
  sessionExpiredFired = true;
  clearAllTokens();
  window.dispatchEvent(new CustomEvent('swiftpos:session-expired'));
  setTimeout(() => { sessionExpiredFired = false; }, 3000);
}

// ── Token refresh (single in-flight guard) ────────────────────────────────────

/** The cloud's renewal answer — the new pair, and (A490) the person's current permission map. */
export interface RefreshAnswer { accessToken: string; refreshToken?: string; permissions?: Record<string, boolean>; [k: string]: unknown }

/**
 * A renewal that yielded no new token. `definitive` tells the two apart — the whole point of this class:
 *  • definitive  — the cloud refused the refresh token itself (HTTP 401: TOKEN_*, SIGN_IN_AGAIN, DEVICE_*,
 *                  PERMISSIONS_CHANGED). The session is genuinely over — sign out.
 *  • transient   — no connection, or the cloud having a moment (503 DB_UNAVAILABLE, any 5xx). The refresh token is
 *                  untouched; the session must be KEPT and the next attempt retries.
 * Before this split both call sites (request() here, POSAuthContext.posRequest) treated EVERY failure as the end of
 * the session, so one flaky-network blip during a 15-minute access-token renewal dropped every user to the PIN pad
 * "after a while". The native till (shop/tillSession.renew) already keeps its session on any non-401 — this mirrors it.
 */
export class RefreshFailed extends Error {
  readonly definitive: boolean;
  constructor(message: string, definitive: boolean) {
    super(message);
    this.name = 'RefreshFailed';
    this.definitive = definitive;
  }
}

/** In flight, by the refresh token presented — one renewal per token at a time. */
const refreshInFlight = new Map<string, Promise<RefreshAnswer>>();
/** This page's renewals: a refresh token → the one it was renewed into. */
const renewedInto = new Map<string, string>();
const newestOf = (t: string): string => { let x = t; for (let i = 0; i < 50 && renewedInto.has(x); i++) x = renewedInto.get(x)!; return x; };

/**
 * A506: ONE renewal chain per sign-in. The web POS held its refresh token twice — the cashier session (posApi,
 * POSAuthContext) and localStorage (this client: payments, discounts, M-Pesa, the Z report) — and each renewed its own
 * copy. Under the A477 handshake the second renewal of the same token re-asked (revoking the first one's successor),
 * and the first client's next renewal presented that revoked token: TOKEN_REPLAYED, the whole session revoked — the
 * cashier thrown to the PIN lock mid-shift. Now both renew here: a token this page already renewed is never presented
 * again (its newest successor is), one renewal per token at a time, and the cashier session hears the new pair
 * ('swiftpos:pos-token'). `fromToken` is the cashier session's own copy — another tab's sign-in in the shared store is
 * never used for it, nor overwritten by it.
 */
export function refreshSession(fromToken?: string | null): Promise<RefreshAnswer> {
  const stored = getStoredRefreshToken();
  const refreshToken = fromToken ? newestOf(fromToken) : stored;
  if (!refreshToken) return Promise.reject(new Error('No refresh token'));
  const running = refreshInFlight.get(refreshToken);
  if (running) return running;

  const p = (async () => {
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/api/auth/refresh`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ refreshToken }),
      });
    } catch {
      // No connection at all (mobile-data drop, wifi handoff, the Android webview resuming before the radio is back).
      // Transient — the refresh token is untouched. Keep the session; the caller retries on the next attempt.
      throw new RefreshFailed('Could not reach the cloud to renew the sign-in', false);
    }

    // Only a 401 means the refresh token itself is finished (TOKEN_*, SIGN_IN_AGAIN, DEVICE_*, PERMISSIONS_CHANGED) —
    // that is the sole case that ends the session. 503 DB_UNAVAILABLE / any 5xx is the cloud having a moment, NOT the
    // token: keep the session and let the next attempt retry. (Mirrors tillSession.renew, which escalates only on 401.)
    if (!res.ok) throw new RefreshFailed('Refresh failed', res.status === 401);

    const data = await res.json() as RefreshAnswer;
    if (data.refreshToken) renewedInto.set(refreshToken, data.refreshToken);
    // The store keeps this chain only when it held it (or held nothing) — never another tab's person.
    const current = getStoredRefreshToken();
    if (!current || current === refreshToken) {
      storeSwiftPOSToken(data.accessToken);
      if (data.refreshToken) storeRefreshToken(data.refreshToken);
    }
    window.dispatchEvent(new CustomEvent('swiftpos:pos-token', { detail: { ...data, renewedFrom: refreshToken } }));   // a cashier session of this chain takes it
    return data;
  })().finally(() => { refreshInFlight.delete(refreshToken); });
  refreshInFlight.set(refreshToken, p);
  return p;
}

async function refreshAccessToken(): Promise<string> {
  return (await refreshSession()).accessToken;
}

// ── Auth header ───────────────────────────────────────────────────────────────
// Priority: SwiftPOS JWT → Supabase session (owner web login fallback).
// getSession() is synchronous in Supabase v2 when the session is cached —
// no network call, no added latency on requests.

async function getAuthHeader(): Promise<Record<string, string>> {
  const swiftposToken = getStoredAccessToken();
  if (swiftposToken) return { Authorization: `Bearer ${swiftposToken}` };

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ── Active-branch header ──────────────────────────────────────────────
// Every request carries the branch the user currently has selected (persisted
// by BranchContext under the same key). The server scopes branch-aware queries
// to it via branchScope(). 'all' (owner viewing all branches) sends no header,
// so the server returns business-wide data. Staff are branch-locked server-side
// regardless, so this header is only meaningful for owners.
// A582: a partner of some branches who picked "All my branches" sends 'mine' — the cloud reads exactly their branches
// (never every branch), and refuses any write until one branch is picked (400 PICK_ONE_BRANCH).
function activeBranchHeader(): Record<string, string> {
  const b = localStorage.getItem(TOKEN_KEYS.activeBranch);
  return b && b !== 'all' ? { 'X-Branch-Id': b } : {};
}

// ── Core request ──────────────────────────────────────────────────────────────

/**
 * Till stage 1 (lib/shopPos.ts): on a Shop POS every request names the POS it comes from, as the POS screens' own client
 * does (POSAuthContext) — a payment then lands on this POS's drawer. Nothing in a browser.
 */
function shopPosDeviceHeader(): Record<string, string> {
  const id = ownTerminal()?.device_id;
  return id ? { 'x-device-id': id } : {};
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  isRetry = false,
): Promise<T> {
  const authHeader = await getAuthHeader();

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeader, ...activeBranchHeader(), ...shopPosDeviceHeader() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // ── 401: attempt token refresh once, then signal expiry ──────────────────
  if (res.status === 401 && !isRetry) {
    // Parse the body to check for specific error codes before deciding how to handle
    const errBody = await res.json().catch(() => ({}));

    const hadToken = !!getStoredAccessToken();
    if (hadToken) {
      // PERMISSIONS_CHANGED: role/permissions updated since token was issued.
      // Refresh to get a token with current permissions, then retry.
      // TOKEN_REPLAYED: refresh token was used twice (possible theft).
      // In both cases, refresh first and let the retry surface the real error if any.
      try {
        await refreshAccessToken();
        return request<T>(method, path, body, true);
      } catch (e) {
        // A transient renewal failure (no connection, 503) is NOT the end of the session — the refresh token is still
        // good. Surface a retryable error and keep the session; the next request renews once the cloud is reachable.
        // Only a definitive refusal (the token is genuinely dead — a 401) signs the user out to the login/PIN screen.
        if (e instanceof RefreshFailed && !e.definitive) {
          const err = new Error(sayRefusal('Could not reach the cloud — please try again')) as Error & { code?: string; status?: number };
          err.code   = 'REFRESH_UNAVAILABLE';
          err.status = 503;
          throw err;
        }
        signalSessionExpired();
        return new Promise(() => {}); // halt — sign-out is in flight
      }
    }
    // A506: a browser holding only a Supabase session (no ZapTill token) is answered 401 SIGN_IN_AGAIN by every route
    // since the sign-in code (A391/A494) — the dashboard stayed open with every page empty. Sign out to the login page.
    if (errBody.code === 'SIGN_IN_AGAIN') signalSessionExpired();
    // No stored token — let 401 propagate (login page, unauthenticated call)
    const err = new Error(sayRefusal(errBody.error ?? `Request failed: 401`, errBody.code)) as Error & { code?: string; status?: number; english?: string };
    err.english = errBody.error;
    err.code   = errBody.code;
    err.status = 401;
    throw err;
  }

  if (res.status === 204) return undefined as T;

  const json = await res.json();

  if (!res.ok) {
    // A584: the cloud paused this business (unpaid 7 days after its due date, or a trial ended) — every web request is
    // refused; the paused screen (components/CloudPausedScreen.tsx) covers the dashboard at once.
    // A612: billed per branch — the user's own branch paused (BRANCH_PAUSED) is the same screen, in a branch's words.
    if (res.status === 403 && (json?.code === 'CLOUD_ACCESS_PAUSED' || json?.code === 'CLOUD_TRIAL_ENDED' || json?.code === 'BRANCH_PAUSED')) {
      window.dispatchEvent(new CustomEvent('zaptill:cloud-paused', { detail: { code: json.code, error: json.error } }));
    }
    // A612: a paused branch was picked while others are open — the branch list reloads and an open branch is picked.
    if (res.status === 403 && json?.code === 'BRANCH_PICKED_PAUSED') {
      window.dispatchEvent(new CustomEvent('zaptill:branch-picked-paused'));
    }
    // A257: the validate() middleware returns { error:'Validation failed',
    // errors:[{field,message}] }. Showing only `error` gave the user a bare
    // "Validation failed" with no clue which field — surface the field messages.
    const fieldErrors = Array.isArray((json as { errors?: { field?: string; message?: string }[] }).errors)
      ? ((json as { errors: { field?: string; message?: string }[] }).errors)
          .map(e => (e.field ? `${e.field}: ${e.message}` : e.message))
          .filter(Boolean).join('; ')
      : '';
    // Phase 5: the cloud's refusal in the screen's language (its English kept on `english`); the validator's field
    // messages and a bare failure stay as they came (technical).
    const err = new Error(fieldErrors || sayRefusal(json.error || `Request failed: ${res.status}`, json.code)) as Error & {
      code?: string;
      status?: number;
      english?: string;
    };
    err.english = fieldErrors || json.error;
    err.code   = json.code;
    err.status = res.status;
    // A506: a permission refusal ('Forbidden' + detail 'Missing permission: …') reads as such, not the bare word.
    if (!fieldErrors && json.error === 'Forbidden') err.message = posError(json, res.status).message;
    // Carry the rest of the error body across too. Only `code` and `status`
    // survived before, so a 409 that NAMES the choices the caller has to make
    // (MULTIPLE_BUSINESSES lists the businesses) arrived at the UI stripped of
    // the one thing that made it actionable. Everything except the fields
    // already mapped above is copied verbatim.
    for (const [k, v] of Object.entries(json)) {
      if (k === 'error' || k === 'code' || k === 'status' || k === 'english') continue;
      (err as unknown as Record<string, unknown>)[k] = v;
    }
    throw err;
  }

  return json as T;
}

// ── Authenticated file download ───────────────────────────────────────────────
// A143: report exports are files, not JSON. window.open() on the API URL sent NO
// Authorization header (cross-origin to the API host, no cookie), so every export
// 401'd with "Missing or malformed Authorization header". Fetch the file WITH the
// auth + active-branch headers, then save the returned blob client-side.
export async function downloadFile(path: string, filename: string, isRetry = false): Promise<void> {
  const authHeader = await getAuthHeader();
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { ...authHeader, ...activeBranchHeader() },
  });

  // A201: mirror request()'s 401 → refresh → retry-once. The first export click
  // immediately after a page load can fire before the access token is
  // hydrated/refreshed; without this, downloadFile did a single fetch and 401'd
  // ("Missing or malformed Authorization header") on that race. Refresh and retry.
  if (res.status === 401 && !isRetry) {
    if (getStoredAccessToken()) {
      try {
        await refreshAccessToken();
        return downloadFile(path, filename, true);
      } catch (e) {
        // Keep the session on a transient renewal failure (no connection, 503) — only a definitive 401 signs out.
        if (e instanceof RefreshFailed && !e.definitive) {
          throw new Error(sayRefusal('Could not reach the cloud — please try again'));
        }
        signalSessionExpired();
        return new Promise(() => {}); // halt — sign-out is in flight
      }
    }
  }

  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try { const b = await res.json(); if (b?.error) msg = sayRefusal(b.error, b.code); } catch { /* file/non-JSON body */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  get:    <T>(path: string)                => request<T>('GET',    path),
  post:   <T>(path: string, body: unknown) => request<T>('POST',   path, body),
  put:    <T>(path: string, body: unknown) => request<T>('PUT',    path, body),
  patch:  <T>(path: string, body: unknown) => request<T>('PATCH',  path, body),
  delete: <T>(path: string)               => request<T>('DELETE', path),
};
