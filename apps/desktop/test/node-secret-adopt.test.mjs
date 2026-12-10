// Reliability backlog #6 — SCOPE-SERVER-HANDOVER Slice C: a server adopts the branch's cloud-held
// LAN access code (X-Node-Secret) instead of minting a divergent one that would force every POS to
// be re-keyed.
//
// The branch access code is a cloud-held, establish-once branch fact. When a server starts it POSTs
// its own code and the cloud returns the branch's CANONICAL code; a promoted or brand-new
// replacement server adopts that. This proves:
//
//   nodeSecretAdopt.js (pure)  — decideSecretAdoption: adopt (cloud has a different code) / keep
//                                (already in step) / ignore (no cloud answer → keep today's behaviour).
//   the wiring (source pins)   — reconcileBranchNodeSecret uses the pure decision, is node-only and
//                                converges once per server session (the flag), is run on the branch
//                                beat, and a promotion clears the flag and reconciles at once.
//
// The server side (claim / adopt / first-writer-wins / till-cannot-establish) is proven end-to-end
// against a real in-memory PostgREST in tests/branch-node-secret.test.mjs. The live failover is the
// Saturday rig.
//
// MUTATIONS TO CONFIRM BITE:
//   - decideSecretAdoption return 'adopt' when canonical is null   → "no cloud answer → ignore" fails
//   - decideSecretAdoption drop the canonical===local check        → "already in step → keep" fails
//
// Run: cd apps/desktop && npx tsc -b tsconfig.main.json && node test/node-secret-adopt.test.mjs

import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'main');
const src = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

if (!fs.existsSync(path.join(dist, 'nodeSecretAdopt.js'))) {
  console.error('dist/main not built. Run:  npx tsc -b tsconfig.main.json --force');
  process.exit(1);
}

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ── Section A — the pure decision (decideSecretAdoption), imported bare (no deps) ─────────────────────────────────────
{
  const { decideSecretAdoption } = await import(pathToFileURL(path.join(dist, 'nodeSecretAdopt.js')).href);
  const d = (canonical, local) => decideSecretAdoption({ canonical, local });

  ok(d(null, 'MINE') === 'ignore', 'the cloud answered nothing → ignore (keep our own code, today\'s behaviour)');
  ok(d(null, null) === 'ignore', 'no cloud answer and no local code → ignore');
  ok(d('CODE', 'CODE') === 'keep', 'already serving the branch\'s canonical code → keep');
  ok(d('BRANCH', 'MINE') === 'adopt', 'the cloud holds a DIFFERENT code → adopt it (converge on what the tills hold)');
  ok(d('BRANCH', null) === 'adopt', 'we hold no code yet but the branch does → adopt');

  console.log('  Section A (decision): ok');
}

// ── Section B — the wiring, pinned to source so it cannot silently rot ────────────────────────────────────────────────
{
  const engine = src('src/main/syncEngine.ts');
  ok(/decideSecretAdoption\(\{\s*canonical,\s*local\s*\}\)/.test(engine),
    'reconcile routes the answer through the pure decideSecretAdoption');
  ok(/if\s*\(_secretReconciled\)\s*return;/.test(engine),
    'reconcile converges ONCE per server session (not a cloud call every tick)');
  ok(/if\s*\(!isNodeRole\(getDeviceConfig\(\)\?\.device_role\)\)\s*return;/.test(engine),
    'reconcile is node-only — a plain till never calls the cloud for the branch code');
  ok(/export function resetBranchSecretReconcile\(\): void \{ _secretReconciled = false; \}/.test(engine),
    'a role change can clear the once-per-session guard');
  ok(/saveDeviceConfig\(\{ node_secret: canonical \}\)/.test(engine),
    'adopting writes the cloud\'s canonical code as this server\'s own');

  const index = src('src/main/index.ts');
  ok(/void reconcileBranchNodeSecret\(\);/.test(index) && /setInterval\(\(\) => \{ void reconcileBranchNodeSecret\(\); \}, SECRET_RECONCILE_MS\);/.test(index),
    'the branch timers reconcile once immediately and then retry on the beat until it succeeds');

  const tech = src('src/main/ipc/tech.ts');
  ok(/resetBranchSecretReconcile\(\);\s*\n\s*void reconcileBranchNodeSecret\(\);/.test(tech),
    'a promotion clears the guard and reconciles at once (a brand-new box adopts before peers repoint)');

  console.log('  Section B (wiring): ok');
}

console.log(`node-secret-adopt: ${passed} checks passed`);
