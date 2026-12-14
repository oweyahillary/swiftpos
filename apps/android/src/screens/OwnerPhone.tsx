/**
 * OwnerPhone — the owner / manager phone mode (Owner stage A, docs/designs/ANDROID-APP-DESIGN.md). It opens the ZapTill
 * dashboard itself — sign in and see today's sales, reports, overview and analytics, by branch, from anywhere — loaded from
 * the dashboard (@zaptill/dashboard-owner → apps/dashboard ownerPhone/OwnerPhoneScreens.tsx), pointed at this app's API
 * (window.__SWIFTPOS_CONFIG__ → dev-api, src/main.tsx). The dashboard owns its own routing and owner sign-in (Supabase)
 * from here; the native shell only hosts it.
 *
 * COLD BOOT ENTRY — why '/dashboard', not '/':
 *   On a native cold boot the WebView restores to whatever path the last session left behind, which is meaningless to the
 *   dashboard router, so we pin a known entry. It MUST be the authenticated home ('/dashboard'), not '/'. The dashboard
 *   router has no '/' route — '/' falls straight through to the catch-all, which redirects to '/login'. So booting at '/'
 *   showed the sign-in form on every launch even when a valid session was sitting in storage (the owner then re-typed
 *   their password — the long-standing "I have to log in again after clearing from RAM" bug). Booting at '/dashboard'
 *   hands the decision to ProtectedRoute instead: it shows a brief spinner while Supabase reads the kept session, then
 *   renders the overview — or, only when there genuinely is no session, redirects to '/login'. The saved sign-in is
 *   restored into localStorage in main.tsx (device/durableSession.installDurableAuth) before React renders, so the
 *   session is already in place by the time ProtectedRoute runs. The first-launch intro lives on App.tsx, not here.
 */
import { lazy, Suspense, useState } from 'react';

const OwnerDashboard = lazy(() => import('@zaptill/dashboard-owner').then((m) => ({ default: m.OwnerDashboard })));

export default function OwnerPhone(_props: { version: string; onReset: () => Promise<void> }) {
  // Pin the dashboard router to its authenticated home once, so a stale path from a previous launch can never land the
  // boot on '/login' while a kept session exists (see the header note). ProtectedRoute does the session check from here.
  useState(() => {
    if (window.location.pathname !== '/dashboard') window.history.replaceState(null, '', '/dashboard');
    return null;
  });

  return (
    <Suspense fallback={<main className="screen centre"><p className="note">Opening ZapTill…</p></main>}>
      <OwnerDashboard />
    </Suspense>
  );
}
