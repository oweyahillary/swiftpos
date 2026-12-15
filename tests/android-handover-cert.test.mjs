/**
 * android-handover-cert.test.mjs — SCOPE-SERVER-HANDOVER Slice E: a Shop POS keeps printing through its
 * branch server across a handover. After a handover the PROMOTED machine presents a FRESH certificate, so
 * the tablet's pinned cert is stale: it cannot reach its own server and the LAN scan sees a non-matching
 * certificate, which serverPresenceCore used to classify as a FOREIGN branch (printing falls back to
 * direct forever). Slice E asks the cloud for the branch's attested fingerprint and, if a heard server's
 * certificate hashes to it, RE-PINS to that server (shop/tabletCertAdopt.ts + shop/certFp.ts, wired in
 * serverPresenceCore.runPresence + shop/serverPresence.ts). The branch code (Slice C) and the device key
 * (re-enrolled on first use) carry over, so a re-pin is all that is needed.
 *
 *   node --no-warnings tests/android-handover-cert.test.mjs
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - decideTabletCertAdoption returning 'adopt' when cloudFp is null      → "cloud down → refuse" fails
 *   - decideTabletCertAdoption dropping `candidateFp === cloudFp`           → "a cert the cloud does NOT attest → refuse" fails
 *   - chooseAdoptableServer ignoring the fp (always picking heard[0])       → "no cloud match → null" fails
 *   - runPresence not setting state='home' after adopt                      → "adopts the promoted server → home" fails
 *   - runPresence fetching cloudFp on a steady home                         → "no cloud call when home" fails
 *   - pemFingerprint hashing the base64 text instead of the DER            → "matches node's SHA-256 of the DER" fails
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };

function requireFrom(dirs, name) {
  for (const d of dirs) { try { return createRequire(path.join(ROOT, d, 'package.json'))(name); } catch { /* next */ } }
  throw new Error(`cannot resolve ${name}`);
}
const esbuild = requireFrom(['apps/android', 'apps/dashboard', 'apps/server'], 'esbuild');

function bundle(tag, entryTs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  fs.writeFileSync(path.join(tmp, 'entry.ts'), `export * from ${JSON.stringify(path.join(ROOT, entryTs))};\n`);
  esbuild.buildSync({
    entryPoints: [path.join(tmp, 'entry.ts')], bundle: true, format: 'cjs', platform: 'node',
    outfile: path.join(tmp, 'out.cjs'), resolveExtensions: ['.ts', '.tsx', '.js', '.json'], logLevel: 'silent',
    define: { 'import.meta.env': '{}' },
  });
  return createRequire(import.meta.url)(path.join(tmp, 'out.cjs'));
}

const T = bundle('he-adopt', 'apps/android/src/shop/tabletCertAdopt.ts');
const P = bundle('he-presence', 'apps/android/src/shop/serverPresenceCore.ts');
const F = bundle('he-fp', 'apps/android/src/shop/certFp.ts');

const run = async () => {
  // ── A. decideTabletCertAdoption (pure) ──────────────────────────────────────
  console.log('\ndecideTabletCertAdoption (pure, mirrors the desktop peer)');
  ok('no candidate → refuse', T.decideTabletCertAdoption({ candidateFp: null, pinnedFp: 'a', cloudFp: 'a' }) === 'refuse');
  ok('no pin → refuse', T.decideTabletCertAdoption({ candidateFp: 'a', pinnedFp: null, cloudFp: 'a' }) === 'refuse');
  ok('same cert → keep (no re-pin; presence follows the address)',
    T.decideTabletCertAdoption({ candidateFp: 'a', pinnedFp: 'a', cloudFp: 'z' }) === 'keep');
  ok('cloud down (null) → refuse (today\'s behaviour)',
    T.decideTabletCertAdoption({ candidateFp: 'b', pinnedFp: 'a', cloudFp: null }) === 'refuse');
  ok('cloud attests the new cert → adopt',
    T.decideTabletCertAdoption({ candidateFp: 'b', pinnedFp: 'a', cloudFp: 'b' }) === 'adopt');
  ok('a cert the cloud does NOT attest → refuse (never trust)',
    T.decideTabletCertAdoption({ candidateFp: 'b', pinnedFp: 'a', cloudFp: 'c' }) === 'refuse');
  ok('cloud attests, but it equals the pin → not an adopt (nothing changed)',
    T.decideTabletCertAdoption({ candidateFp: 'a', pinnedFp: 'a', cloudFp: 'a' }) === 'keep');

  // ── B. chooseAdoptableServer (pure) ─────────────────────────────────────────
  console.log('\nchooseAdoptableServer (pure)');
  {
    const heard = [
      { url: 'http://x', fp: 'other' },
      { url: 'http://y', fp: 'newfp' },
    ];
    ok('picks the heard server the cloud attests',
      P !== T && T.chooseAdoptableServer(heard, 'oldfp', 'newfp')?.url === 'http://y');
    ok('no cloud match → null (stay away_foreign)',
      T.chooseAdoptableServer(heard, 'oldfp', 'nomatch') === null);
    ok('cloud down → null', T.chooseAdoptableServer(heard, 'oldfp', null) === null);
    ok('empty heard → null', T.chooseAdoptableServer([], 'oldfp', 'newfp') === null);
  }

  // ── C. pemFingerprint matches the desktop (SHA-256 of the DER) ──────────────
  console.log('\npemFingerprint (shop/certFp.ts) — SHA-256 of the DER, as the cloud attests');
  {
    const der = crypto.randomBytes(140);                 // stand-in cert bytes — the fingerprint is just the hash
    const b64 = der.toString('base64').replace(/(.{64})/g, '$1\n');
    const pem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
    const expected = crypto.createHash('sha256').update(der).digest('hex');
    const got = await F.pemFingerprint(pem);
    ok('matches node\'s SHA-256 of the DER (64 lowercase hex)', got === expected, `${got} !== ${expected}`);
    ok('not a certificate → null', (await F.pemFingerprint('not a pem')) === null);
    ok('null/undefined → null', (await F.pemFingerprint(null)) === null && (await F.pemFingerprint(undefined)) === null);
  }

  // ── D. runPresence adoption wiring (injected IO) ────────────────────────────
  console.log('\nrunPresence — adopts the promoted server, else today\'s behaviour');
  const promoted = { url: 'http://srv', business: 'Mine Ltd', server: 'Main', certMatches: false, fp: 'newfp', cert: 'NEWPEM', code: 'A1-B2-C3' };
  const baseDeps = () => {
    const calls = { report: [], adopt: [], cloudFp: 0 };
    return {
      calls,
      readLink: async () => ({ url: 'http://srv', cert: 'OLDPEM' }),
      reachOwn: async () => false,                         // handover: the old cert can't reach the new server
      scan: async () => [promoted],
      rebind: async () => {},
      report: async (state, seen) => { calls.report.push({ state, seen }); },
      pinnedFp: async () => 'oldfp',
      cloudFp: async () => { calls.cloudFp++; return 'newfp'; },
      adopt: async (s) => { calls.adopt.push(s); },
    };
  };
  {
    P._resetPresence();
    const d = baseDeps();
    const state = await P.runPresence(d);
    ok('adopts the promoted server → home', state === 'home');
    ok('re-pins to that heard server', d.calls.adopt.length === 1 && d.calls.adopt[0].url === 'http://srv');
    ok('reports home once (clears away_since)', d.calls.report.length === 1 && d.calls.report[0].state === 'home');
  }
  {
    P._resetPresence();
    const d = baseDeps();
    d.cloudFp = async () => { d.calls.cloudFp++; return null; };   // cloud unreachable
    const state = await P.runPresence(d);
    ok('cloud down → stays away_foreign (no re-pin)', state === 'away_foreign' && d.calls.adopt.length === 0);
    ok('reports away_foreign with what it saw', d.calls.report[0]?.state === 'away_foreign' && d.calls.report[0]?.seen?.business === 'Mine Ltd');
  }
  {
    P._resetPresence();
    const d = baseDeps();
    d.cloudFp = async () => { d.calls.cloudFp++; return 'a-different-fp'; };   // cloud attests a DIFFERENT cert
    const state = await P.runPresence(d);
    ok('cloud attests another cert → away_foreign (never trust)', state === 'away_foreign' && d.calls.adopt.length === 0);
  }
  {
    P._resetPresence();
    const d = baseDeps();
    d.reachOwn = async () => true;                         // own server reachable (steady home)
    const state = await P.runPresence(d);
    ok('steady home → home', state === 'home');
    ok('no cloud call when home (no needless /branch-server-fingerprint)', d.calls.cloudFp === 0 && d.calls.adopt.length === 0);
  }
  {
    P._resetPresence();
    const d = baseDeps();
    d.scan = async () => [{ ...promoted, certMatches: true }];   // same cert heard at a (new) address
    const state = await P.runPresence(d);
    ok('matching cert at a new address → home via follow, not adoption', state === 'home' && d.calls.adopt.length === 0 && d.calls.cloudFp === 0);
  }
  {
    P._resetPresence();
    const d = baseDeps();
    d.scan = async () => [];                               // nothing heard
    const state = await P.runPresence(d);
    ok('nothing heard → away_no_server (no cloud call)', state === 'away_no_server' && d.calls.cloudFp === 0);
  }

  // ── E. the real IO is wired (source pins) ───────────────────────────────────
  console.log('\nwiring (source pins)');
  const presence = read('apps/android/src/shop/serverPresence.ts');
  const core = read('apps/android/src/shop/serverPresenceCore.ts');
  const branch = read('apps/android/src/shop/branchServer.ts');
  ok('serverPresence reads the cloud-attested fingerprint endpoint', presence.includes("'/devices/branch-server-fingerprint'"));
  ok('serverPresence self-scopes with x-device-id', presence.includes("'x-device-id'"));
  ok('serverPresence fingerprints heard certs (pemFingerprint)', presence.includes('pemFingerprint('));
  ok('serverPresence adopts via repinServerCert', presence.includes('repinServerCert('));
  ok('serverPresence wires pinnedFp/cloudFp/adopt into runPresence', presence.includes('pinnedFp:') && presence.includes('cloudFp:') && presence.includes('adopt:'));
  ok('core chooses an adoptable server and re-pins before concluding away', core.includes('chooseAdoptableServer(heard') && core.includes('deps.adopt(pick)'));
  ok('branchServer exposes repinServerCert', /export async function repinServerCert\s*\(/.test(branch));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
};
run().catch((e) => { console.error(e); process.exit(1); });
