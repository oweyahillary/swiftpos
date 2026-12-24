/**
 * session-refresh-resilience.test.mjs — the web/Android person session survives a transient renewal failure.
 *
 * THE BUG (reported 2026-12-06, Android, "the app loses session after a while — every user, even the owner"):
 * the person/PIN session renews its 15-minute access token reactively on a 401. Both renewal call sites —
 * api.ts request()/downloadFile() and POSAuthContext.posRequest() — used to treat ANY failure of that renewal as
 * the end of the session and drop the user to the PIN/login screen. On Android (flaky mobile link, the webview
 * resuming before the radio is back) a single transient blip during a renewal therefore signed everyone out,
 * though the 30-day refresh token was still perfectly good. The server already answers a transient failure 503
 * DB_UNAVAILABLE and a genuinely-dead token 401 (see refresh-db-error.test.mjs) — the client just ignored the split.
 *
 * THE FIX: refreshSession() throws a typed RefreshFailed carrying `definitive` (true only on an HTTP 401); every
 * call site keeps the session on a transient failure (!definitive) and signs out only on a definitive one — the
 * same rule the native till already follows (shop/tillSession.renew escalates only on a 401).
 *
 * Source-level; mutation-checkable:
 *   - refreshSession `throw new RefreshFailed('Refresh failed', res.status === 401)` → `..., true)` (always definitive)
 *     makes "a transient (non-401) refresh is NOT definitive" fail.
 *   - drop the `!e.definitive` guard in request()/posRequest()/downloadFile() → the matching "keeps the session" fails.
 *   - drop the network-error catch in refreshSession → "a network error is transient" fails.
 *
 *   node --no-warnings tests/session-refresh-resilience.test.mjs
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const api = read('apps/dashboard/src/lib/api.ts');
const pos = read('apps/dashboard/src/context/POSAuthContext.tsx');

let pass = 0, fail = 0;
const ok = (n, f) => { try { f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n       ${e.message}`); } };

console.log('\nSession-refresh resilience\n');

ok('RefreshFailed carries a `definitive` flag that tells a dead token from a transient blip', () => {
  assert.match(api, /export class RefreshFailed extends Error \{/);
  assert.match(api, /readonly definitive: boolean;/);
});

ok('refreshSession marks ONLY an HTTP 401 definitive (a dead refresh token); 503 / 5xx is transient', () => {
  assert.match(api, /if \(!res\.ok\) throw new RefreshFailed\('Refresh failed', res\.status === 401\);/);
});

ok('refreshSession treats a network error (no connection) as transient, not the end of the session', () => {
  // the fetch is wrapped; a rejection throws a non-definitive RefreshFailed
  const rs = api.slice(api.indexOf('export function refreshSession'), api.indexOf('refreshInFlight.set(refreshToken, p)'));
  assert.match(rs, /\} catch \{[\s\S]*?throw new RefreshFailed\([^)]*?, false\);/);
});

ok('api.ts request() keeps the session on a transient refresh failure, signs out only on a definitive one', () => {
  const rq = api.slice(api.indexOf('async function request<T>'), api.indexOf('export async function downloadFile'));
  assert.match(rq, /if \(e instanceof RefreshFailed && !e\.definitive\)/);
  assert.match(rq, /signalSessionExpired\(\);/);   // the definitive branch still signs out
});

ok('api.ts downloadFile() keeps the session on a transient refresh failure', () => {
  const dl = api.slice(api.indexOf('export async function downloadFile'), api.indexOf('export const api'));
  assert.match(dl, /if \(e instanceof RefreshFailed && !e\.definitive\)/);
  assert.match(dl, /signalSessionExpired\(\);/);
});

ok('POSAuthContext posRequest() keeps the cashier signed in on a transient refresh failure', () => {
  assert.match(pos, /import \{ refreshSession, RefreshFailed, type RefreshAnswer \}/);
  assert.match(pos, /if \(e instanceof RefreshFailed && !e\.definitive\) \{\s*throw new Error\(sayRefusal\('Could not reach the cloud — please try again'\)\);/);   // phase 5: said in the screen's language
});

console.log(`\n${fail ? '== ' + fail + ' FAILED ==' : 'all green'}  (${pass} passed)`);
process.exit(fail ? 1 : 0);
