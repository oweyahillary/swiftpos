#!/usr/bin/env node
/**
 * Phase 3 — the office role and the promotion lever. Wiring-heavy phase, so
 * source-pinned throughout: every assertion names a rule that, silently
 * violated, produces a machine in the wrong role doing cash-bearing work.
 *
 * What must hold:
 *   1. One vocabulary: isNodeRole ("serves the branch") and canSell answer
 *      every role question. Raw === 'node' comparisons are how office
 *      machines fall through cracks.
 *   2. An office machine SERVES: listener, ingest, distribution, snapshots,
 *      branch-wide reports, Close Branch — and does NOT poll itself.
 *   3. An office machine CANNOT SELL, refused in MAIN (shift open + order
 *      create), not merely hidden in the renderer.
 *   4. The promotion lever: session-gated and audited. A former node steps down
 *      (A502: through Find my server, from the technician console — never a
 *      typed address) and stops serving.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ipcHandlersSource } from './lib/ipc-handler-files.mjs';   // D10: ipcHandlers.ts + ipc/*.ts

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const ok = (name, cond, extra='') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`); }
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const DC = read('apps/desktop/src/main/deviceConfig.ts');
const IX = read('apps/desktop/src/main/index.ts');
const NS = read('apps/desktop/src/main/nodeServer.ts');
const NC = read('apps/desktop/src/main/nodeClient.ts');
const MT = read('apps/desktop/src/main/maintenance.ts');
const SS = read('apps/desktop/src/main/shiftService.ts');
const SE = read('apps/desktop/src/main/syncEngine.ts');
const IH = ipcHandlersSource();
const MR = read('apps/desktop/src/main/managerReports.ts');
const DR = read('apps/desktop/src/main/dailySalesReport.ts');
const PA = read('apps/desktop/src/renderer/lib/posApi.ts');
const IP = read('apps/desktop/src/renderer/pages/InstallPage.tsx');
const BC = read('apps/desktop/src/renderer/pages/BranchCloseTab.tsx');

console.log('\n1. One vocabulary for roles');
{
  ok("DeviceRole includes 'office' on both sides",
     DC.includes("'till' | 'node' | 'office'") && PA.includes("'till' | 'node' | 'office'"));
  ok('isNodeRole = node OR office', /isNodeRole[\s\S]{0,200}role === 'node' \|\| role === 'office'/.test(DC));
  ok("canSell = everything except office", /canSell[\s\S]{0,120}role !== 'office'/.test(DC));
  // The rule that keeps the vocabulary honest: outside deviceConfig, no main
  // module compares device_role to the literal 'node' for a SERVES question.
  const serves = [['index.ts', IX], ['nodeServer.ts', NS], ['nodeClient.ts', NC], ['maintenance.ts', MT]];
  for (const [name, src] of serves) {
    ok(`${name} asks isNodeRole, not === 'node'`,
       src.includes('isNodeRole(') && !/device_role [!=]== 'node'/.test(src));
  }
}

console.log('\n2. An office machine serves the branch');
{
  ok('the listener starts for node OR office', /if \(!isNodeRole\(cfg\?\.device_role\)\) return;/.test(NS));
  ok('boot starts the server via isNodeRole', /if \(isNodeRole\(cfg\?\.device_role\)\) startNodeServer\(\)/.test(IX));
  ok('instruction poll excludes ALL serving roles (no self-poll)',
     /pendingAcks\]\) \{[\s\S]{0,120}/.test(IX) ? /isNodeRole\(cfg\.device_role\)\) return;[\s\S]{0,900}pollNodeInstructions/.test(IX) : false);
  // The distribution pull guard was refactored into isPeerNow() — a serving role (isNodeRole = node OR office, pinned
  // above) is excluded by !isNodeRole, and BOTH drivers gate on it: the LAN doorbell (isPeer: isPeerNow) and the 30 s
  // fallback timer (if (!isPeerNow()) return; before pullDistributionOnce).
  ok('distribution pull excludes ALL serving roles',
     /isPeerNow\s*=\s*\(\)[^=]*=>[\s\S]{0,160}!isNodeRole\(cfg\.device_role\)/.test(IX) &&
     /if \(!isPeerNow\(\)\) return;[\s\S]{0,400}pullDistributionOnce/.test(IX) &&
     /isPeer:\s*isPeerNow\b/.test(IX));
  // A600: every PC backs itself up now (a POS on its own too) — so a serving role certainly does: no role gate at all.
  ok('snapshots run on any serving role (A600: on every role)',
     // A600 follow-up: the function's own body only (standalonePos below it reads isNodeRole, for the shift-close copy).
     /export async function snapshotIfDue\(/.test(MT) && !/isNodeRole/.test(MT.slice(MT.indexOf('export async function snapshotIfDue('), MT.indexOf('\n}\n', MT.indexOf('export async function snapshotIfDue(')))));
  ok('pruning skips any serving role — it is the archive', /isNodeRole\(cfg\?\.device_role\)\) \{[\s\S]{0,150}archive/.test(MT));
  ok('branch-wide reports for any serving role',
     MR.includes("isNodeRole(cfg?.device_role) ? 'node'") && DR.includes('isNodeRole(cfg?.device_role)'));
  ok('Close Branch screen accepts office', BC.includes("role !== 'node' && role !== 'office'"));
  ok('install screen offers the third role', IP.includes("roleBtn('office'"));
}

console.log('\n3. An office machine cannot sell — refused in MAIN');
{
  ok('openShift refuses via canSell', /openShift[\s\S]{0,500}canSell\(getDeviceConfig\(\)\?\.device_role\)[\s\S]{0,200}no cash drawer/.test(SS));
  ok('createLocalOrder refuses via canSell', /createLocalOrder[\s\S]{0,400}canSell\(getDeviceConfig\(\)\?\.device_role\)[\s\S]{0,200}cannot ring sales/.test(SE));
}

console.log('\n4. The promotion lever');
{
  ok('promote is session-gated', /tech:promoteToNode[\s\S]{0,200}getActiveSession\(\)\) return \{ ok: false/.test(IH));
  ok('promote is audited with from/to', /logTechAction\('role\.promote', \{ from: before, to: 'node' \}\)/.test(IH));
  ok('promotion clears node_url and starts serving immediately',
     // A489: the pin of the old server is forgotten in between (a server pins no server).
     /saveDeviceConfig\(\{ device_role: 'node', node_url: null \}\);\s*(setTillPin\(null\);[^\n]*\s*)?startNodeServer\(\)/.test(IH));
  ok('the branch access code is returned for the tech to read', /const secret = ensureNodeSecret\(\)/.test(IH));
  // A502: no typed address any more (tech:setNodeUrl removed) — a former node steps down by joining another server through
  // Find my server, from the technician console only, and stops serving before it does.
  ok('no typed repoint left', !/handle\('tech:setNodeUrl'/.test(IH));
  ok('a former node joins another server only from the technician console',
     /rejoin && isNodeRole\(getDeviceConfig\(\)\?\.device_role\) && !getActiveSession\(\)\) throw/.test(IH));
  ok('a former node steps down AND stops serving, audited',
     /if \(wasServer\) \{ stopNodeServer\(\); logTechAction\('role\.stepdown'/.test(IH) && /\.\.\.\(wasServer \? \{ device_role: 'till' \} : \{\}\)/.test(IH));
  ok('probeNode distinguishes refused-code from no-answer',
     NC.includes('refused this POS') && NC.includes('No branch server answered'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
