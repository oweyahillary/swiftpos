/**
 * AuthContext — single Supabase auth subscription for the entire app.
 *
 * Mounted ONCE at the root in App.tsx (not per-route).
 * This eliminates the triple-subscription bug where navigating between
 * /dashboard, /pos, and /manager destroyed and recreated the auth tree,
 * causing full context reloads on every route transition.
 *
 * signOut() calls clearAllTokens() — wipes every SwiftPOS localStorage key
 * (owner token, POS token, branch selection, cashier session) so no stale
 * data leaks when a different user logs in on the same device.
 */

import {
  createContext, useContext, useEffect, useState, useRef, type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { clearAllTokens, signalSessionExpired } from '../lib/api';
import { hasSignInToken } from '../lib/themeBoot';

interface AuthContextType {
  session:  Session | null;
  user:     User | null;
  /**
   * The durable "are we signed in?" signal — the one every gate (ProtectedRoute,
   * Permissions/Branch/Business contexts) must use, NOT `session` alone.
   *
   * The dashboard's real credential is the 30-day SwiftPOS refresh token (lib/api.ts
   * uses it as the primary Authorization; the Supabase session is only a fallback + the
   * live-overview realtime channel). But the Supabase access token is just 1 hour and,
   * on the Android WebView, cannot be kept refreshed across backgrounding/kills — so it
   * lapses after about a day. Gating sign-in on `session` therefore signed the owner out
   * "after 24 hrs" while their ZapTill session was still valid for 30 days. `authed` is
   * true whenever a Supabase session OR a stored ZapTill token exists, so the session
   * lasts as long as the real credential does. A genuinely dead ZapTill token still signs
   * out: the next request 401s → signalSessionExpired() → clearAllTokens() → authed false.
   */
  authed:   boolean;
  /** True only during the initial session check on cold boot. */
  loading:  boolean;
  signOut:  () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Guard against setting state after unmount (StrictMode double-invoke)
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    // ── 1. Restore persisted session synchronously (Supabase v2 returns it
    //       from its in-memory cache — no network call on warm boots).
    supabase.auth.getSession().then(({ data }) => {
      if (mounted.current) {
        setSession(data.session);
        setLoading(false);
      }
    });

    // ── 2. React to Supabase auth events (token refresh, sign-out, etc.)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (mounted.current) setSession(newSession);
      },
    );

    // ── 3. SwiftPOS token expiry signal from api.ts
    function handleSessionExpired() {
      supabase.auth.signOut();   // clears Supabase session; triggers onAuthStateChange
    }
    window.addEventListener('swiftpos:session-expired', handleSessionExpired);

    return () => {
      mounted.current = false;
      subscription.unsubscribe();
      window.removeEventListener('swiftpos:session-expired', handleSessionExpired);
    };
  }, []);

  const signOut = async () => {
    clearAllTokens();              // wipe ALL ZapTill tokens + cashier session
    await supabase.auth.signOut(); // triggers onAuthStateChange → session = null
  };

  // Recomputed on every AuthProvider render — and the provider re-renders whenever
  // `session` changes (setSession), which is exactly when sign-in / sign-out / the
  // Supabase token dropping happens. So a null session with a live ZapTill token keeps
  // `authed` true, and clearing both (real sign-out) flips it false.
  const authed = !!session || hasSignInToken();

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, authed, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
