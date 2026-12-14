/**
 * android-durable-auth.test.mjs — ZapTill for Android: the owner / manager phone stays signed in across a hard app-kill
 * ("clear from RAM"). Runs the REAL apps/android/src/device/durableSession.ts (Capacitor stubbed) + its pure core, so a
 * regression in the shipped path is caught without a device.
 *
 *   node --no-warnings tests/android-durable-auth.test.mjs
 *
 * The rewrite's claim: a session written while signed in is DURABLE at write time (write-through to Preferences, in the
 * foreground), so it survives a process kill and is hydrated back into a fresh WebView's localStorage on the next cold
 * boot. The old version only snapshotted at `pause`, which raced the kill and lost. This test drives exactly that:
 *   sign in (localStorage.setItem) → write-through lands in Preferences → KILL (new empty localStorage) → cold boot
 *   (installDurableAuth) → the refresh token is back in localStorage, so the first API call renews and the owner stays in.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - isDurableAuthKey dropping the /^swiftpos_/ pattern   → "swiftpos_refresh_token is durable" + the cold-boot restore fail
 *   - write-through persist() made a no-op                 → "the sign-in reached Preferences at write time" fails
 *   - planHydration dropping the hasLive skip              → "a value written THIS launch wins over the mirror" fails
 *   - planSnapshot keeping a signed-out key                → "a signed-out key is dropped from the durable copy" fails
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 500)}`); fail++; } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

const require = createRequire(import.meta.url);
const requireFrom = (dirs, name) => { for (const d of dirs) { try { return createRequire(path.join(ROOT, d, 'package.json'))(name); } catch { /* next */ } } throw new Error(`cannot resolve ${name}`); };
const esbuild = requireFrom(['apps/android', 'apps/dashboard', 'apps/server'], 'esbuild');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'durable-auth-'));

// ── Capacitor stubs ───────────────────────────────────────────────────────────
// Preferences = an in-memory store that SURVIVES a simulated kill (that is the whole point of using it).
fs.writeFileSync(path.join(tmp, 'stub-prefs.cjs'), `
  const store = (globalThis.__prefs ??= new Map());
  module.exports = { Preferences: {
    async get({ key }) { return { value: store.has(key) ? store.get(key) : null }; },
    async set({ key, value }) { store.set(key, String(value)); },
    async remove({ key }) { store.delete(key); },
    async keys() { return { keys: [...store.keys()] }; },
  } };`);
fs.writeFileSync(path.join(tmp, 'stub-core.cjs'), `module.exports = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } };`);
fs.writeFileSync(path.join(tmp, 'stub-app.cjs'), `
  const subs = (globalThis.__appListeners ??= {});
  module.exports = { App: { async addListener(ev, cb) { (subs[ev] ??= []).push(cb); return { remove() {} }; } } };`);
fs.writeFileSync(path.join(tmp, 'entry.ts'), `
  export { installDurableAuth } from ${JSON.stringify(path.join(ROOT, 'apps/android/src/device/durableSession.ts'))};
  export * from ${JSON.stringify(path.join(ROOT, 'apps/android/src/device/durableAuthCore.ts'))};
`);
const OUT = path.join(tmp, 'out.cjs');
esbuild.buildSync({
  entryPoints: [path.join(tmp, 'entry.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: OUT,
  alias: {
    '@capacitor/preferences': path.join(tmp, 'stub-prefs.cjs'),
    '@capacitor/core': path.join(tmp, 'stub-core.cjs'),
    '@capacitor/app': path.join(tmp, 'stub-app.cjs'),
  },
  resolveExtensions: ['.ts', '.js'], logLevel: 'silent',
});

// ── a browser-ish environment: a fresh Storage per "boot" (a real cold boot gets a fresh JS context) ──────────────────
function freshBoot() {
  class Storage {
    constructor() { this._m = new Map(); }
    get length() { return this._m.size; }
    key(i) { return [...this._m.keys()][i] ?? null; }
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }
    setItem(k, v) { this._m.set(String(k), String(v)); }
    removeItem(k) { this._m.delete(String(k)); }
    clear() { this._m.clear(); }
  }
  const ls = new Storage();
  globalThis.Storage = Storage;
  globalThis.localStorage = ls;
  globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
  globalThis.window = {
    localStorage: ls, addEventListener() {}, removeEventListener() {},
    dispatchEvent() { return true; }, CustomEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
  };
  delete require.cache[OUT];          // fresh module → `installed` resets, like a new process
  return { M: require(OUT), ls };
}
const settle = () => new Promise((r) => setTimeout(r, 0));   // let the fire-and-forget write-through land

const run = async () => {
  console.log('\nA. the pure core');
  {
    const { M } = freshBoot();
    ok('swiftpos_refresh_token is durable', M.isDurableAuthKey('swiftpos_refresh_token'));
    ok('swiftpos_access_token is durable', M.isDurableAuthKey('swiftpos_access_token'));
    ok('swiftpos_active_branch is durable', M.isDurableAuthKey('swiftpos_active_branch'));
    ok('the Supabase session is durable', M.isDurableAuthKey('sb-abcdef-auth-token'));
    ok('a chunked Supabase session is durable', M.isDurableAuthKey('sb-abcdef-auth-token.1'));
    ok('the PKCE code-verifier is durable', M.isDurableAuthKey('sb-abcdef-auth-token-code-verifier'));
    ok('the device mode is NOT durable', !M.isDurableAuthKey('zaptill.welcomeSeen'));
    ok('a random key is NOT durable', !M.isDurableAuthKey('theme'));

    eq('planHydration restores a persisted auth key not live',
      M.planHydration({ 'zt_ls:swiftpos_refresh_token': 'RT' }, () => false), [{ key: 'swiftpos_refresh_token', value: 'RT' }]);
    eq('planHydration: a value written THIS launch wins over the mirror',
      M.planHydration({ 'zt_ls:swiftpos_refresh_token': 'OLD' }, (k) => k === 'swiftpos_refresh_token'), []);
    eq('planHydration ignores a key outside the namespace',
      M.planHydration({ 'other:swiftpos_refresh_token': 'RT' }, () => false), []);
    eq('planHydration never resurrects a non-auth key',
      M.planHydration({ 'zt_ls:theme': 'dark' }, () => false), []);

    const snap = M.planSnapshot({ 'swiftpos_refresh_token': 'RT', 'theme': 'dark' }, ['zt_ls:swiftpos_refresh_token', 'zt_ls:swiftpos_access_token']);
    eq('planSnapshot sets only live auth keys', snap.set, [{ key: 'zt_ls:swiftpos_refresh_token', value: 'RT' }]);
    eq('planSnapshot: a signed-out key is dropped from the durable copy', snap.remove, ['zt_ls:swiftpos_access_token']);
  }

  console.log('\nB. write-through at sign-in — the session is durable the instant it is written');
  globalThis.__prefs = new Map();     // a brand-new device
  {
    const { M, ls } = freshBoot();
    await M.installDurableAuth(); await settle();      // first launch: nothing to hydrate, write-through installed
    ok('nothing persisted before sign-in', (globalThis.__prefs.size === 0), [...globalThis.__prefs.keys()].join(','));
    // the dashboard signs the owner in — Supabase session + the 30-day ZapTill refresh token
    ls.setItem('sb-proj-auth-token', 'SESSION-JSON');
    ls.setItem('swiftpos_refresh_token', 'RT-30-DAY');
    ls.setItem('swiftpos_access_token', 'AT-15-MIN');
    ls.setItem('cart-draft', 'not-auth');      // a non-auth write must NOT be mirrored
    await settle();
    ok('the sign-in reached Preferences at write time', globalThis.__prefs.get('zt_ls:swiftpos_refresh_token') === 'RT-30-DAY', [...globalThis.__prefs.keys()].join(','));
    ok('the Supabase session reached Preferences too', globalThis.__prefs.get('zt_ls:sb-proj-auth-token') === 'SESSION-JSON');
    ok('a non-auth key was NOT mirrored', !globalThis.__prefs.has('zt_ls:cart-draft'));
  }

  console.log('\nC. cold boot after a kill — the kept session is restored into a fresh localStorage');
  {
    const { M, ls } = freshBoot();     // Storage wiped (process was killed); __prefs survives
    ok('localStorage really is empty after the kill', ls.length === 0);
    await M.installDurableAuth(); await settle();
    ok('the refresh token is back — the owner is NOT bounced to sign-in', ls.getItem('swiftpos_refresh_token') === 'RT-30-DAY', ls.getItem('swiftpos_refresh_token'));
    ok('the Supabase session is back', ls.getItem('sb-proj-auth-token') === 'SESSION-JSON');
    ok('the non-auth key stayed gone (only auth is durable)', ls.getItem('cart-draft') === null);
  }

  console.log('\nD. sign-out clears the durable copy, so a later boot stays signed out');
  {
    const { M, ls } = freshBoot();
    await M.installDurableAuth(); await settle();       // hydrates the kept session
    ok('hydrated before sign-out', ls.getItem('swiftpos_refresh_token') === 'RT-30-DAY');
    // clearAllTokens() removes each key → the write-through drops it from Preferences
    ls.removeItem('swiftpos_refresh_token');
    ls.removeItem('swiftpos_access_token');
    ls.removeItem('sb-proj-auth-token');
    await settle();
    ok('the durable refresh token was dropped on sign-out', !globalThis.__prefs.has('zt_ls:swiftpos_refresh_token'), [...globalThis.__prefs.keys()].join(','));
  }
  {
    const { M, ls } = freshBoot();      // next cold boot
    await M.installDurableAuth(); await settle();
    ok('a boot after sign-out restores nothing', ls.getItem('swiftpos_refresh_token') === null);
  }
};

run().then(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp */ }
  process.exit(fail ? 1 : 0);
});
