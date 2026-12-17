/**
 * attendance-desktop-feature.test.mjs — owner, 2026-12-16: attendance on the desktop POS.
 *
 *   (1) A TECHNICIAN adds/removes the branch's attendance device from the desktop Tech page (LAN only, no public address);
 *   (2) a MANAGER (owner/partner or attendance.view) sees a SIMPLE report for THIS branch (not all stores);
 *   (3) on the desktop it is gated by the LICENCE (the online licence) plus the attendance flag plus the right.
 *
 *   node tests/attendance-desktop-feature.test.mjs
 *
 * Runs the real pure gate (apps/server/src/lib/attendanceSurface.ts, type-stripped) and pins the wiring on source — no
 * build. The nav gating itself is in apps/desktop/test/manager-nav.test.mjs.
 *
 * MUTATIONS TO CONFIRM BITE:
 *   - desktopMayReadAttendance dropping `isTill !== true`     → "a till's own device token is never let in" fails
 *   - …allowing a non-GET method                              → "only GET" fails
 *   - …allowing /people (a write-adjacent read)               → "only /report and /access" fails
 *   - the node create not forcing poll_mode 'branch_server'   → "the node device is ALWAYS branch_server" fails
 *   - attendanceReport:get not forcing this POS's branch      → "the report is this branch only" fails
 *   - the report tab not gated by the online licence          → "ManagerPage gates the report by the licence" fails
 *   - the cloud-devices node route not filtering cloud_direct → "the cloud-devices route lists ONLY cloud_direct" fails
 *   - the cloud health read offering controls                 → "the cloud section is read-only" fails
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [maj, min] = process.versions.node.split('.').map(Number);
if ((maj < 23 || (maj === 23 && min < 6)) && !process.env.ATT_DESK_TS) {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', fileURLToPath(import.meta.url)],
    { stdio: 'inherit', env: { ...process.env, ATT_DESK_TS: '1' } });
  process.exit(r.status ?? 1);
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (n, f) => { try { f(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}\n      ${e.message}`); } };

// ── (3) the security gate: which attendance routes a desktop manager's PIN sign-in may reach ─────────────────────────
const S = await import(pathToFileURL(path.join(ROOT, 'apps/server/src/lib/attendanceSurface.ts')).href);
const d = (o) => S.desktopMayReadAttendance(o);

ok('a manager\'s PIN sign-in on a desktop POS may GET the branch report and /access', () => {
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'GET', path: '/report' }), true);
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'GET', path: '/access' }), true);
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'GET', path: '/report/' }), true, 'a trailing slash is the same route');
});
ok('a till\'s own device token is never let in (it names no person, holds every permission)', () => {
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: true, method: 'GET', path: '/report' }), false);
  assert.equal(d({ surface: 'desktop', pinSignIn: false, isTill: false, method: 'GET', path: '/report' }), false, 'the device token, not a PIN sign-in');
});
ok('only GET, and only /report and /access — never a write or another read', () => {
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'POST', path: '/report' }), false);
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'GET', path: '/people' }), false);
  assert.equal(d({ surface: 'desktop', pinSignIn: true, isTill: false, method: 'GET', path: '/devices' }), false);
});
ok('a web browser and a Shop POS go through the normal web gate (the helper does not claim them)', () => {
  assert.equal(d({ surface: 'web', pinSignIn: false, isTill: false, method: 'GET', path: '/report' }), false);
  assert.equal(d({ surface: 'android-till', pinSignIn: true, isTill: false, method: 'GET', path: '/report' }), false);
});

// ── the server route: the gate is wired, and the node device create forces branch_server (LAN, no public IP) ─────────
const routes = read('apps/server/src/routes/attendance.ts');
ok('attendance.ts: the web gate lets a desktop PIN read /report and /access, else requireWebSurface', () => {
  assert.match(routes, /if \(desktopMayReadAttendance\(\{ surface: req\.surface, pinSignIn: req\.pinSignIn, isTill: req\.isTill, method: req\.method, path: req\.path \}\)\) \{ next\(\); return; \}/);
  assert.match(routes, /requireWebSurface\(req, res, next\);/);
});
ok('attendance.ts: the TECH node route adds a device ALWAYS as poll_mode branch_server (the cloud never reaches it), one a branch', () => {
  assert.match(routes, /nodeRouter\.post\('\/devices', async \(req: NodeReq, res\) => \{/);
  assert.match(routes, /poll_mode: 'branch_server', created_by: null,/);
  assert.match(routes, /res\.status\(409\)\.json\(oneDeviceRefusal\(/, 'A614: a branch has one attendance device');
  assert.match(routes, /nodeRouter\.post\('\/devices\/:id\/remove', async \(req: NodeReq, res\) => \{/);
  assert.match(routes, /const dev = await ownDevice\(req, req\.params\.id\);/, 'own branch only');
  // the node create hard-codes branch_server and takes no poll_mode from the body — it can never be cloud_direct
  const create = routes.slice(routes.indexOf("nodeRouter.post('/devices',"), routes.indexOf("nodeRouter.post('/devices/:id/remove'"));
  assert.ok(!/cloud_direct/.test(create) && !/cleanPollMode/.test(create), 'the node create never sets cloud_direct (no public address from the desktop)');
});
ok('attendance.ts: the cloud-devices node route lists ONLY cloud_direct devices of the own branch, read-only', () => {
  assert.match(routes, /nodeRouter\.get\('\/cloud-devices', async \(req: NodeReq, res\) => \{/);
  const cloud = routes.slice(routes.indexOf("nodeRouter.get('/cloud-devices'"), routes.indexOf("router.use('/node', nodeRouter)"));
  assert.match(cloud, /\.eq\('poll_mode', 'cloud_direct'\)/, 'only cloud_direct rows');
  assert.match(cloud, /\.eq\('branch_id', req\.attBranch!\)/, 'own branch only');
  assert.ok(!/comm_key/.test(cloud), 'the comm key never leaves the cloud');
  assert.ok(!/\.update\(|\.insert\(|\.delete\(/.test(cloud), 'read-only — no writes');
});

// ── (1) the desktop main IPC: tech-gated add/remove via the node endpoint; the flag read for the nav ─────────────────
const join = read('apps/desktop/src/main/ipc/join.ts');
ok('join.ts: a tech adds the device through the node endpoint (same gate as a pull), then refreshes the list', () => {
  assert.match(join, /handle\('attendance:addDevice'/);
  assert.match(join, /const tech = attendanceGate\('add an attendance device'\);/);
  assert.match(join, /liveCloudPost\('\/api\/attendance\/node\/devices', \{ name: p\.name, ip: p\.ip, port: p\.port, comm_key: p\.comm_key \}\)/);
  assert.match(join, /handle\('attendance:removeDevice'/);
  assert.match(join, /\/api\/attendance\/node\/devices\/\$\{encodeURIComponent\(device_id\)\}\/remove/);
  assert.match(join, /handle\('attendance:enabled', async \(\) => \(\{ enabled: getAttendanceFlag\(\) \}\)\);/);
});
ok('join.ts: a tech reads cloud_direct health through the node endpoint (same visibility gate as status)', () => {
  assert.match(join, /handle\('attendance:cloudDevices'/);
  assert.match(join, /liveCloudGet\('\/api\/attendance\/node\/cloud-devices'\)/);
  assert.match(join, /if \(!attendanceJob\.visible\(\)\) return \{ visible: false as const \};/);
});

// ── (2) the manager report IPC: this POS's branch only, the right, the flag, online-only ─────────────────────────────
const rep = read('apps/desktop/src/main/ipc/attendanceReport.ts');
ok('attendanceReport.ts: the report is this POS\'s branch (not all stores), needs attendance.view and the flag', () => {
  assert.match(rep, /handle\('attendanceReport:get'/);
  assert.match(rep, /if \(!getAttendanceFlag\(\)\) return \{ ok: false, error: '[^']*', code: 'ATTENDANCE_OFF' \};/);
  assert.match(rep, /if \(!signedInCan\('attendance\.view'\)\) return/);
  assert.match(rep, /const branch = transferBranch\(\);/);
  assert.match(rep, /branch_id=\$\{encodeURIComponent\(branch\)\}/);
});

// ── the renderer: the tab is licence-gated; the Tech page gains the add/remove ───────────────────────────────────────
const mp = read('apps/desktop/src/renderer/pages/ManagerPage.tsx');
ok('ManagerPage: the nav carries attendance.view + the flag, and the report tab is gated by the online licence', () => {
  assert.match(mp, /canAttendance: has\('attendance\.view'\),/);
  assert.match(mp, /attendanceEnabled,/);
  assert.match(mp, /case 'attendance': return online \? <AttendanceReportPage currency=\{currency\} \/> : <RetailOverview currency=\{currency\} \/>;/);
  assert.match(mp, /import AttendanceReportPage from '\.\/AttendanceReportPage';/);
});
const panel = read('apps/desktop/src/renderer/components/AttendanceDevicesPanel.tsx');
ok('AttendanceDevicesPanel: a tech adds the branch\'s LAN device (shown when there is none) and can remove it', () => {
  assert.match(panel, /data-testid="attendance-add"/);
  assert.match(panel, /posApi\.attendance\.addDevice\(/);
  assert.match(panel, /posApi\.attendance\.removeDevice\(/);
});
ok('AttendanceDevicesPanel: a cloud_direct device shows read-only, and its presence hides the add form (A614)', () => {
  assert.match(panel, /posApi\.attendance\.cloudDevices\(\)/);
  assert.match(panel, /data-testid="attendance-cloud-devices"/);
  assert.match(panel, /st\.devices\.length === 0 && !hasCloud/, 'the add form is hidden when a cloud_direct device holds the one slot');
  // the read-only cloud section offers no device controls (no Test / Pull / Remove on a cloud_direct device)
  const sec = panel.slice(panel.indexOf('attendance-cloud-devices'), panel.length);
  assert.ok(!/addDevice|removeDevice|\.test\(|setTime|pullNow/.test(sec), 'the cloud section is read-only — controls stay on the web portal');
});
const pre = read('apps/desktop/src/main/preload.ts');
ok('preload exposes the new channels', () => {
  assert.match(pre, /addDevice:\s+\(input: \{ name: string; ip: string; port\?: number; comm_key\?: number \}\) => ipcRenderer\.invoke\('attendance:addDevice', input\)/);
  assert.match(pre, /report:\s+\(from: string, to: string\) => ipcRenderer\.invoke\('attendanceReport:get', \{ from, to \}\)/);
  assert.match(pre, /cloudDevices:\s+\(\)\s+=> ipcRenderer\.invoke\('attendance:cloudDevices'\)/);
});
const schemas = read('apps/desktop/src/main/ipcSchemas.ts');
ok('ipcSchemas validate the new channels at the boundary', () => {
  assert.match(schemas, /'attendance:addDevice':\s+\{ name: \{ t: 'string', min: 1 \}, ip: \{ t: 'string', min: 1 \}/);
  assert.match(schemas, /'attendanceReport:get':\s+\{ from: \{ t: 'string', min: 10 \}, to: \{ t: 'string', min: 10 \} \}/);
  assert.match(schemas, /'attendance:cloudDevices': NO_PAYLOAD,/);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
