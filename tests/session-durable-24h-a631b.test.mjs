/**
 * session-durable-24h-a631b.test.mjs — the web dashboard must stay signed in as long as the REAL (30-day ZapTill)
 * credential lives, not only while the Supabase session does.
 *
 * THE BUG THIS GUARDS (owner, 2026-12-18: "on the mobile app … the session lasted for 24 hrs and i was logged out"):
 * login (LoginPage) establishes TWO parallel sessions — a 30-day ZapTill JWT pair (lib/api.ts uses it as the PRIMARY
 * Authorization) and a Supabase session (its access token is only 1 hour). Every "are we signed in?" gate —
 * ProtectedRoute and the Permissions / Branch / Business contexts — read the Supabase `session` ALONE. On the Android
 * WebView the Supabase session cannot be kept refreshed across backgrounding/kills, so it lapses after about a day; the
 * owner was then bounced to /login (and permissions/branches/business torn down) though their ZapTill session was still
 * valid for 30 days. Desktop never hit it — the tab stays open and Supabase keeps refreshing.
 *
 * THE FIX: AuthContext exposes `authed = !!session || hasSignInToken()` (themeBoot.hasSignInToken already treats a stored
 * ZapTill token as signed-in — ThemeLayer used it; the gates did not). Every gate now reads `authed`. A genuinely dead
 * ZapTill token still signs out: the next request 401s → signalSessionExpired() → clearAllTokens() → authed false.
 *
 * Pure source assertions (no build / DB / render harness), like android-owner-phone-boot.test.mjs.
 *
 * MUTATION CHECK (by hand 2026-12-18): revert any one gate to `!session` and its check fails; drop `authed` from
 * AuthContext and the first check fails. Restored — all green.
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

const auth   = read('apps/dashboard/src/context/AuthContext.tsx');
const pr     = read('apps/dashboard/src/components/ProtectedRoute.tsx');
const perms  = read('apps/dashboard/src/context/PermissionsContext.tsx');
const branch = read('apps/dashboard/src/context/BranchContext.tsx');
const biz    = read('apps/dashboard/src/context/BusinessContext.tsx');
const theme  = read('apps/dashboard/src/lib/themeBoot.ts');
const api    = read('apps/dashboard/src/lib/api.ts');

// ── 1. AuthContext is the single source of the durable signal. ────────────────────────────────────────────────────────
check('AuthContext derives `authed` = a Supabase session OR a stored ZapTill token', () => {
  assert.match(auth, /const authed = !!session \|\| hasSignInToken\(\);/,
    'AuthContext must compute authed = !!session || hasSignInToken()');
  assert.match(auth, /import\s*\{\s*hasSignInToken\s*\}\s*from\s*['"]\.\.\/lib\/themeBoot['"]/,
    'AuthContext must import hasSignInToken from lib/themeBoot');
  assert.match(auth, /value=\{\{[^}]*\bauthed\b/, 'authed must be exposed on the AuthContext value');
});

// ── 2. hasSignInToken counts the 30-day ZapTill refresh token (why the durable gate outlives the Supabase one). ────────
check('hasSignInToken treats the ZapTill refresh token as signed-in', () => {
  assert.match(theme, /export function hasSignInToken\(\)/, 'hasSignInToken must exist in themeBoot');
  assert.match(theme, /swiftpos_refresh_token/, 'hasSignInToken must count the 30-day ZapTill refresh token');
});

// ── 3. The API authenticates on the ZapTill token FIRST (so a dead Supabase session does not break requests). ─────────
check('lib/api.ts uses the ZapTill token as the primary Authorization (Supabase only a fallback)', () => {
  assert.match(api, /const swiftposToken = getStoredAccessToken\(\);\s*\n\s*if \(swiftposToken\) return \{ Authorization/,
    'getAuthHeader must prefer the stored ZapTill token before falling back to the Supabase session');
});

// ── 4. Every gate reads `authed`, never the Supabase `session` alone. ─────────────────────────────────────────────────
check('ProtectedRoute gates on authed → /login (not session alone)', () => {
  assert.match(pr, /const \{ authed, loading \} = useAuth\(\);/, 'ProtectedRoute must read authed from useAuth');
  assert.match(pr, /if \(!authed\) return <Navigate to="\/login" replace \/>;/, 'the redirect must gate on !authed');
  assert.doesNotMatch(pr, /if \(!session\) return <Navigate/, 'the old session-only gate must be gone');
});

check('PermissionsContext clears only when !authed (a dropped Supabase session alone keeps permissions)', () => {
  assert.match(perms, /const \{ session, authed \} = useAuth\(\);/, 'must read both session and authed');
  assert.match(perms, /if \(!authed\) \{\s*\n[\s\S]*?setPermissionKeys\(new Set\(\)\);/,
    'the clear-everything branch must gate on !authed, not !session');
  assert.match(perms, /\}, \[authed, session\?\.user\.id, tick\]\);/,
    'the effect deps must include authed (and keep user.id so a user switch re-fetches)');
});

check('BranchContext resets only when !authed (keeps the branch picker on a live ZapTill token)', () => {
  assert.match(branch, /const \{ session, authed \} = useAuth\(\);/, 'must read both session and authed');
  assert.match(branch, /if \(!authed\) \{\s*\n[\s\S]*?setBranches\(\[\]\);/,
    'the reset branch must gate on !authed, not !session');
  assert.match(branch, /if \(!authed\) return;/, 'the branch-picked-paused listener must also gate on !authed');
  assert.doesNotMatch(branch, /if \(!session\) \{/, 'no reset branch may still gate on !session alone');
});

check('BusinessContext fetches whenever authed (not only on a Supabase session)', () => {
  assert.match(biz, /const \{ session, authed \} = useAuth\(\);/, 'must read both session and authed');
  assert.match(biz, /if \(!authed\) \{\s*\n\s*setBusiness\(null\);/, 'the gate must be !authed');
  assert.doesNotMatch(biz, /!session && !hasPosToken/, 'the old session-plus-POS-token gate must be gone (authed subsumes it)');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
