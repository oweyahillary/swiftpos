/**
 * android-owner-phone-boot.test.mjs — the owner/manager phone must cold-boot into a KEPT session, never the sign-in form.
 *
 * THE BUG THIS GUARDS (fixed 2026-12-14): the session always persisted in the WebView's localStorage, but OwnerPhone
 * pinned the dashboard router to '/' on every launch. The dashboard has no '/' route, so '/' fell through to the
 * catch-all → <Navigate to="/login">. A cold boot therefore showed the sign-in form even with a valid session sitting in
 * storage, and the owner re-typed their password every time ("the app logs me out when I clear it from RAM"). Desktop/web
 * never hit it because their URL survives a reload as '/dashboard', so ProtectedRoute runs and keeps the session.
 *
 * The invariant, in three parts, read from the real source (no render harness needed):
 *   1. OwnerPhone pins the router to an AUTHENTICATED entry path, and NOT bare '/'.
 *   2. That pinned path is a real ProtectedRoute-wrapped route in the dashboard (so ProtectedRoute does the session check).
 *   3. LoginPage is a safety net: an already-authenticated visitor is bounced to /dashboard, gated so it never fires
 *      before the boot session check has settled.
 *
 * MUTATION CHECK (done by hand 2026-12-14): revert OwnerPhone's pin to '/', part 1 & 2 fail; drop LoginPage's bounce,
 * part 3 fails. Restored — all green.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log(`PASS  ${name}`); pass++; }
  catch (e) { console.log(`FAIL  ${name}\n      ${e.message}`); fail++; }
}

const ownerPhone = read('apps/android/src/screens/OwnerPhone.tsx');
const appTsx     = read('apps/dashboard/src/App.tsx');
const loginPage  = read('apps/dashboard/src/pages/LoginPage.tsx');

// ── Part 1: OwnerPhone pins an authenticated entry path, never bare '/'. ───────────────────────────────────────────────
// Strip line comments so a '/' mentioned in prose can't be mistaken for the pinned path.
const ownerPhoneCode = ownerPhone.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const pin = ownerPhoneCode.match(/window\.history\.replaceState\s*\([^,]*,[^,]*,\s*(['"])([^'"]+)\1\s*\)/);

let pinnedPath = '';
check('OwnerPhone pins the dashboard router to a fixed boot path', () => {
  assert(pin, 'no window.history.replaceState(null, "", "<path>") found — the boot-path pin is gone');
  pinnedPath = pin[2];
});

check('the pinned boot path is NOT bare "/" (that falls through to /login)', () => {
  assert.notStrictEqual(pinnedPath, '/', 'OwnerPhone pins "/", which the dashboard redirects to /login — the exact RAM-kill sign-out bug');
  assert(pinnedPath.startsWith('/') && pinnedPath.length > 1, `pinned path "${pinnedPath}" is not a concrete route`);
});

// ── Part 2: the pinned path is a real ProtectedRoute-wrapped route. ────────────────────────────────────────────────────
check('the pinned boot path is a ProtectedRoute-guarded route in the dashboard', () => {
  // e.g. <Route path="/dashboard" element={<ProtectedRoute><DashboardLayout/></ProtectedRoute>}>
  const routeRe = new RegExp(`<Route\\s+path=(['"])${pinnedPath.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&')}\\1[^>]*element=\\{\\s*<ProtectedRoute>`);
  assert(routeRe.test(appTsx),
    `App.tsx has no <Route path="${pinnedPath}" element={<ProtectedRoute…}> — the boot path must be session-guarded, ` +
    `so a kept session renders the dashboard and only a genuinely absent one redirects to /login`);
});

check('ProtectedRoute still redirects an unauthenticated boot to /login (guard is live)', () => {
  const pr = read('apps/dashboard/src/components/ProtectedRoute.tsx');
  // A631b: the guard now gates on `authed` (a Supabase session OR a live 30-day ZapTill
  // token), not `session` alone — so a kept ZapTill session no longer hits /login when the
  // 1-hour Supabase session lapses on mobile ("logged out after 24 hrs"). It must still
  // redirect a genuinely unauthenticated boot (authed false) so the pin can't strand users.
  assert(/!authed/.test(pr) && /Navigate to="\/login"/.test(pr),
    'ProtectedRoute no longer gates on authed → /login — the boot-path pin alone would then strand users');
});

// ── Part 3: LoginPage bounces an already-authenticated visitor, gated on the settled boot check. ──────────────────────
check('LoginPage reads the auth session (useAuth)', () => {
  assert(/import\s*\{[^}]*\buseAuth\b[^}]*\}\s*from\s*['"][^'"]*AuthContext['"]/.test(loginPage), 'LoginPage does not import useAuth');
  assert(/useAuth\s*\(/.test(loginPage), 'LoginPage never calls useAuth()');
});

check('LoginPage bounces an authenticated visitor to /dashboard, gated on the settled session check', () => {
  // The effect must navigate to /dashboard only when a session exists AND the boot check is no longer loading,
  // otherwise it would fire on the brief null-session window and fight a legitimate sign-in.
  const effect = loginPage.match(/useEffect\(\s*\(\)\s*=>\s*\{([\s\S]*?)\}\s*,\s*\[([^\]]*)\]\s*\)/g) || [];
  const bounce = effect.find((e) => /navigate\(\s*['"]\/dashboard['"]/.test(e));
  assert(bounce, 'no useEffect navigates to /dashboard when already signed in');
  assert(/\bsession\b/.test(bounce), 'the bounce effect does not reference the session');
  assert(/!\s*(authLoading|loading)/.test(bounce), 'the bounce is not gated on the settled boot check (!loading) — it could fire before getSession resolves');
  assert(/replace\s*:\s*true/.test(bounce), 'the bounce should replace (not push) /login in history');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
