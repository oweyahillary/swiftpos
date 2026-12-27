#!/usr/bin/env node
/**
 * Print resilience — a wedged Windows print spooler must DEGRADE the app,
 * never freeze it. Found in the field on an XP-80: spooler wedged → the
 * settings screen sat on "Reading the printer…" forever and the printer list
 * never populated. Two distinct hang vectors, each needing its own ceiling:
 *
 *   - getPrintersAsync has no timeout of its own and blocks indefinitely on a
 *     wedged spooler.
 *   - execFile's kill can be DEFEATED: a PowerShell blocked inside a hung
 *     printer driver waits kernel-side and can be unkillable, so the callback
 *     never fires and the promise never settles.
 *
 * The rule these assertions pin: every layer owns its own ceiling — main
 * races both vectors, the renderer races the IPC anyway (belt over braces),
 * and Re-detect stays pressable during a hang because it is the escape hatch.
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
const PS = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/main/printService.ts'), 'utf8');
const HK = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/hooks/usePaperGeometry.ts'), 'utf8');
const WC = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/components/PaperWidthControl.tsx'), 'utf8');

console.log('\n1. Main owns a ceiling on both hang vectors');
{
  ok('getPrintersAsync is raced — a wedged spooler returns empty, not never',
     /Promise\.race\(\[\s*win\.webContents\.getPrintersAsync\(\),[\s\S]{0,120}6_000/.test(PS));
  ok('probeGeometry has an OUTER race over the child kill',
     /return Promise\.race\(\[\s*probeGeometryInner\(deviceName\),[\s\S]{0,140}10_000/.test(PS));
  ok('the inner path (execFile timeout + sanity checks) survives intact',
     PS.includes("{ timeout: 8_000, windowsHide: true }") && PS.includes('const plausible ='));
  ok('the unkillable-child case is documented where the fix lives',
     PS.includes('unkillable'));
}

console.log('\n2. The renderer does not trust main');
{
  ok('the hook races the IPC with its own ceiling',
     /Promise\.race\(\[\s*posApi\.print\.geometry\(device\),[\s\S]{0,140}12_000/.test(HK));
  ok('a generation counter lets a fresh attempt supersede a hung one',
     HK.includes('genRef.current') && /if \(gen !== genRef\.current\) return;/.test(HK));
  ok('a stale settle cannot clear a newer attempt\'s probing state',
     /finally \{\s*if \(gen === genRef\.current\) \{ setProbing\(false\)/.test(HK));
}

console.log('\n3. The escape hatch stays open');
{
  ok('Re-detect is NOT disabled while probing',
     !/disabled=\{disabled \|\| geo\.probing/.test(WC)
     && WC.includes('escape hatch'));
}

console.log('\n4. The old Printers tab and its two HTML printers are gone');
{
  // Deleted 2026-12-27: ManagerPage renders PrinterSetupScreen (4b guards it); the kitchen and packing tickets print
  // through shared/printing (escposBridge), whose own tests pin the owner's kitchen rule.
  for (const f of ['pages/PrintersTab.tsx', 'lib/printKOT.ts', 'lib/printDispatcher.ts'])
    ok(`${f} is deleted`, !fs.existsSync(path.join(ROOT, 'apps/desktop/src/renderer', f)));
}

// ── 4b. Interactive pickers survive re-renders, on the screen that is rendered ─
// ManagerPage renders PrinterSetupScreen for case 'printers' (register A43).
console.log('\n4b. The live printer screen has the same protection');
{
  const PS = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/screens/PrinterSetupScreen.tsx'), 'utf8');

  // The field bug in its general form: ANY component declared inside another
  // component is a new type on every render, so React unmounts and remounts its
  // subtree — an open <select> snaps shut under the status-dot probes, which on
  // site read as "stuck on Microsoft Print to PDF". PrintersTab hit this by
  // declaring PrinterPicker inline. This screen currently uses inline JSX and
  // therefore cannot, but it is one refactor away, and the refactor is the
  // obvious thing to do when the file grows.
  const body = PS.slice(PS.indexOf('export default function PrinterSetupScreen'));
  ok('no component is declared INSIDE PrinterSetupScreen',
     !/\n  (?:function|const) [A-Z][A-Za-z]*\s*[=(]/.test(body));

  // Option identity must not be positional. Keying by index means unplugging a
  // printer renumbers every option below it and React reuses the wrong DOM node
  // — the selection appears to jump to a different printer.
  ok('printer options are keyed by name, not by array index',
     /key=\{p\.name\}/.test(PS) && !/\.map\(\(p, ?i\) =>[\s\S]{0,120}key=\{i\}/.test(PS));

  // A printer saved while plugged in, then unplugged, must stay settable —
  // otherwise a manager cannot fix a mis-set target without the hardware
  // present. PrintersTab solved this with a "(saved)" entry; this screen keeps
  // a free-text target input beside the picker, which covers the same case.
  ok('a target can still be set with no printer plugged in',
     /value=\{assignment\?\.target \?\? ''\}/.test(PS),
     'The free-text input is what makes an unplugged-but-saved printer '
     + 'reachable. Without it the picker is the only route and it lists only '
     + 'what Windows can see right now.');

  // The picker is hidden when the machine reports no printers; the free-text
  // input must NOT be, or that machine has no way to set a target at all.
  ok('the free-text input is not hidden behind localPrinters.length',
     PS.indexOf("localPrinters.length > 0") < PS.indexOf("value={assignment?.target ?? ''}"));
}

console.log('\n5. Routing edits are instant; the owner kitchen rule holds');
{
  const IH = ipcHandlersSource();
  const TL = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/lib/ticketLines.ts'), 'utf8');

  // Ticking ten categories used to mean ten full-catalogue re-pulls in a row.
  {
    // Scope each check to the HANDLER BODY (up to the next handler) — a fixed
    // character window ran into the NEXT handler, whose full-catalogue refresh is
    // legitimate for a category write. D7 renamed ipcMain.handle('x' → handle('x'
    // (a validating wrapper), so match either form when locating a handler.
    const at = (from) => {
      const a = IH.indexOf(`ipcMain.handle('`, from);
      const b = IH.indexOf(`handle('`, from);
      // earliest non -1 of the two
      if (a === -1) return b;
      if (b === -1) return a;
      return Math.min(a, b);
    };
    const body = (channel) => {
      let i = IH.indexOf(`handle('${channel}'`);
      if (i === -1) i = IH.indexOf(`ipcMain.handle('${channel}'`);
      const j = at(i + 1);
      return IH.slice(i, j === -1 ? undefined : j);
    };
    const stationWrites = ['manage:createStation', 'manage:updateStation', 'manage:deleteStation', 'manage:setStationCategories'];
    // A448: a station made, changed or removed here is saved on this till first (recordTillChange touches only the
    // station tables) and works at once, offline too; routing still refreshes the two tables from the cloud.
    ok('station writes refresh ONLY the two station tables',
       stationWrites.every(c => (body(c).includes('refreshStationsLocal()') || body(c).includes('recordTillChange(')) && !body(c).includes('refreshCatalogue()')));
  }
  ok('the light refresh rewrites both tables transactionally',
     /refreshStationsLocal[\s\S]{0,900}DELETE FROM category_stations[\s\S]{0,80}DELETE FROM print_stations[\s\S]{0,700}\)\(\)/.test(IH));

  {
    // OWNER RULE, behaviorally: extract KITCHEN_NOTE_EXCLUDE
    // verbatim and run them against the real 12PCS Family Meal description.
    const rx = TL.match(/KITCHEN_NOTE_EXCLUDE =\s*(\/[^;]+\/i);/)[1];
    const EX = eval(rx);
    const kitchen = (lines) => lines.filter(l => !EX.test(l));
    const meal = ['12pc tender', '4 sauces', 'large fries', '1L soft drink'];
    const k = kitchen(meal);
    ok('OWNER RULE: sauces and soft drinks never reach the kitchen',
       k.join(',') === '12pc tender,large fries', JSON.stringify(k));
    const combo = ['5pc chicken', 'cole slaw', 'popcorn', 'medium fries', 'soft drink'];
    ok('5PC combo: kitchen sees four prep lines, drink dropped',
       kitchen(combo).length === 4 && !kitchen(combo).includes('soft drink'));
    ok('juice/soda/water/dips also excluded',
       kitchen(['mango juice', 'soda', 'water', '2 dips', 'rice']).join(',') === 'rice');
  }
  {
    // A542: the on-screen HTML receipt (components/ReceiptView.tsx) was imported by nothing since 0.6.29 (the success
    // screen replaced it; the thermal receipt is shared/printing's render.ts, pinned by its own tests) — it is deleted,
    // and its source pins here with it. What stays pinned: the two field-approved formats that still print.
    const PP = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/pages/POSPage.tsx'), 'utf8');
    ok('A542: the dead HTML receipt is gone and nothing imports it',
       !fs.existsSync(path.join(ROOT, 'apps/desktop/src/renderer/components/ReceiptView.tsx')) && !/components\/ReceiptView/.test(PP));
    ok('no zoom in the receipt printer',
       !fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/lib/printReceipt.ts'), 'utf8').includes('zoom:'));
    ok('the success modal is untouched', !PP.includes('TRUE PAPER WIDTH'));
    {
      // A542: the HTML receipt's footer-stack / header pins went with ReceiptView.tsx (the printed receipt's footer and
      // header are pinned on the real render in shared/printing/test/receipt-footer.test.ts and the receipt tests).
      ok('the branch name flows from the local branches table through pos:init',
         ipcHandlersSource()
           .includes('SELECT name FROM branches WHERE id = ?'));
    }
  }
}

console.log('\n6. The cloud is an improvement, never a requirement');
{
  const IH = ipcHandlersSource();
  const SI = fs.readFileSync(path.join(ROOT, 'apps/server/src/index.ts'), 'utf8');
  const HK2 = fs.readFileSync(path.join(ROOT, 'apps/desktop/src/renderer/hooks/usePaperGeometry.ts'), 'utf8');
  ok('PIN-screen branches come from the LOCAL table first',
     /auth:listBranches[\s\S]{0,900}SELECT id, name FROM branches/.test(IH));
  ok('a cold/rate-limited server falls back to the local answer, not an error',
     /catch \{ \/\* cold server, rate limit, no link/.test(IH));
  ok('station reads fall back to the local mirrors',
     // A411: the local copy also answers while routing saved on this till waits for the cloud
     /manage:listStations[\s\S]{0,500}catch \{ return withPendingFlags\(localStations\(\)\)/.test(IH));
  ok('category reads fall back to the local table',
     /manage:listCategories[\s\S]{0,300}SELECT \* FROM categories WHERE status/.test(IH));
  ok('rate limiter keys per DEVICE, not the branch NAT IP',
     SI.includes("req.header('x-device-id')") && SI.includes('keyGenerator: limiterKey'));
  ok('the till sends its device id on every cloud call',
     (IH.match(/'x-device-id'/g) || []).length >= 1
     && (fs.readFileSync(path.join(ROOT, 'apps/desktop/src/main/syncEngine.ts'), 'utf8').match(/'x-device-id'/g) || []).length === 2);
  ok('a persisted width detection is honoured — no re-probe on every mount',
     HK2.includes('detectedWidthMm) > 0) { setTried(true); return; }'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
