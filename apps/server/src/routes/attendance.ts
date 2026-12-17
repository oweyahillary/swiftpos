/**
 * attendance.ts — A599: Attendance (premium), /api/attendance/*.
 *
 * Owner, 2026-10-27/28: punches come ONLY from a ZKTeco device (K90 Pro first), for everyone; the branch server pulls them
 * and sends them here; fingerprints never leave the device. Premium: the business's 'attendance' feature flag (set by
 * ZapTill in the admin portal) — OFF: every route here answers 403 { code: 'ATTENDANCE_OFF' } and the dashboard shows
 * nothing attendance-related. The rules (pairing, business day, hours, numbers) are lib/attendanceRules.ts.
 *
 * THE WEB (the dashboard; requireWebSurface): who may do what —
 *   attendance.view     GET /access, GET /report, GET /people
 *   attendance.edit     POST /punches (add), POST /punches/:id/move, POST /punches/:id/remove — each with a REQUIRED reason,
 *                       the original kept (voided, with who / when / why); GET /unmatched, POST /unmatched/link
 *   attendance.devices  GET/POST/PATCH/DELETE /devices, POST/PATCH /people (numbers, attendance-only people),
 *                       GET /device-users ("New on the device"), POST /device-users/link
 *   The owner and a partner (A550 web dashboard access) hold all three whatever their role; anyone else by their keys.
 *   Pay (hours × users.hourly_rate) is in the report only for the owner or a holder of staff.pay — else no pay field at all.
 *   Branches: the owner names one (?branch_id, else X-Branch-Id) or sees all; anyone else their own (rbac.branchFilter).
 *
 * THE BRANCH SERVER (/node/*): a confirmed branch server of the business (lib/branchDrawers.ts serverBranch — the device's
 * own session, role node/office confirmed, approved, not retired), for ITS branch only (the device's branch on the cloud,
 * never one it names):
 *   GET  /node/config                 → { branch_id, utc_offset_minutes, devices: [{ id, name, ip, port, comm_key, serial }],
 *                                         people: [{ person_id, attendance_no, name }], actions: [{ id, device_id, action,
 *                                         attendance_no, name, overwrite }] }  — one call a beat: what to pull from and what
 *                                         to do. overwrite false: write only onto an empty slot or the same name; a delete
 *                                         removes the user only if it still carries that name.
 *   POST /node/punches                { device_id, punches: [{ device_user_id, at (ISO), status?, punch?, uid? }] } (≤ 500)
 *                                     → { accepted, duplicates, unmatched, refused: [{ index, error }] }. Idempotent: the
 *                                       unique (business, device serial, device user id, time) — a resend is a duplicate.
 *   POST /node/devices/:id/state      { serial?, model?, firmware?, clock_drift_s?, error?, users_on_device?,
 *                                       punches_on_device?, pulled_at?, users?: [{ device_user_id, name, privilege, uid }] }
 *                                     → { ok, queued } — the device's identity, health and user list; what is missing on
 *                                       the device (or should go) is queued as actions.
 *   POST /node/actions/:id/ack        { ok: boolean, error? } → { ok, status } — done, or failed after 5 tries.
 *   POST /node/devices                { name, ip, port?, comm_key? } → the created device. The TECHNICIAN adds the branch's
 *                                     attendance device from the desktop Tech page, so a client need never open the web
 *                                     portal; ALWAYS poll_mode 'branch_server' (LAN, no public address). One device a branch
 *                                     (A614). POST /node/devices/:id/remove retires it (to replace a wrong one).
 *
 * THE DESKTOP POS branch report: a manager's PIN sign-in on a desktop POS may GET /report and /access (lib/attendanceSurface.ts),
 * the same rule as the monthly pack — their attendance.view is still checked, their own branch; nothing else on the web
 * router is theirs. The desktop screen is licence-gated there too (the online licence).
 */
import type { Request, Response, NextFunction } from 'express';
import { safeRouter } from '../middleware/asyncHandler';
import { requireAuth, requireWebSurface } from '../middleware/auth';
import { desktopMayReadAttendance } from '../lib/attendanceSurface';   // desktop: a manager's PIN reads the branch report
import { can, branchFilter, byBranch, assertBranchAccess, rowInBranches, NO_BRANCH, type BranchFilter } from '../middleware/rbac';
import { supabase } from '../lib/supabase';
import { getDayCutoff } from '../lib/dayCutoff';
import { businessRangeEAT, businessDateEAT } from '@zaptill/core/businessDay';
import { serverBranch } from '../lib/branchDrawers';
import { traffic } from '../lib/trafficStats';
import {
  ATTENDANCE_OFF_MESSAGE, MAX_SHIFT_HOURS, INGEST_MAX, rangeError, personPeriod, estimatePay, nextFreeNumber,
  cleanAttendanceNo, cleanPersonName, newOnDevice, datesBetween, deviceName, workDate,
  cleanShift, type Punch, type Correction, type DeviceUser, type WorkShift,
} from '../lib/attendanceRules';
import { queuePersonOnDevices, queueOnDevices, branchDevices, importDeviceUsers, takenNumbers, nextNumber, deviceClaims, type PersonRow } from '../lib/attendanceStore';
import { ingestPunches, ingestDeviceState, applyActionResult, IngestBusy } from '../lib/attendanceIngest';   // 214: shared by /node/* and jobs/attendanceCloudPull.ts
import { cloudFactsFor } from '../lib/cloudPlan';                 // A612
import { featureBranches } from '../lib/branchBilling';           // A612: premium per branch

const router = safeRouter();
router.use(requireAuth);

/** An id as it can be looked up (uuids in the database; anything else simply finds nothing). */
const UUID = /^[0-9A-Za-z-]{1,64}$/;
const PERSON_COLS = 'id, business_id, branch_id, user_id, name, attendance_no, active';
const PUNCH_COLS = 'id, staff_id, person_id, branch_id, event_type, recorded_at, source, device_id, attendance_no, device_user_id, reason, created_by, corrects_id, voided_at, voided_by, void_reason, created_at';
const off = (res: Response) => res.status(403).json({ error: ATTENDANCE_OFF_MESSAGE, code: 'ATTENDANCE_OFF' });
/** A612 phase 4 (premium per branch): billed per branch, the branches that pay for Attendance (premium or the package);
 *  null: billed as one — the business's flag alone, as before. */
const attendanceBranches = async (businessId: string | null | undefined): Promise<string[] | null> =>
  (businessId ? featureBranches(await cloudFactsFor(businessId).catch(() => null), 'attendance') : null);
const nowIso = () => new Date().toISOString();

// ── Shifts (A616, migration 184) ───────────────────────────────────────────────────────────────────────────────────
interface ShiftRow extends WorkShift { business_id: string; branch_id: string; active: boolean }
const SHIFT_COLS = 'id, business_id, branch_id, name, start_min, end_min, grace_min, active';
/** The business's shifts (ended ones too, for their names). Unreadable (migration 184 not run yet): none — the report
 *  pairs as with no shifts, never fails. */
async function readShifts(businessId: string | null | undefined): Promise<ShiftRow[]> {
  if (!businessId) return [];
  const { data, error } = await supabase.from('attendance_shifts').select(SHIFT_COLS).eq('business_id', businessId).order('start_min', { ascending: true });
  if (error) { console.warn(`[attendance] shifts: ${error.message}`); return []; }
  return (data ?? []) as ShiftRow[];
}
/** person id → their pinned shift id. Unreadable: none pinned. */
async function readPins(businessId: string | null | undefined): Promise<Map<string, string>> {
  if (!businessId) return new Map();
  const { data, error } = await supabase.from('attendance_people').select('id, shift_id').eq('business_id', businessId).not('shift_id', 'is', null);
  if (error) { console.warn(`[attendance] pinned shifts: ${error.message}`); return new Map(); }
  return new Map(((data ?? []) as Array<{ id: string; shift_id: string }>).map((r) => [r.id, r.shift_id]));
}
const shiftOut = (s: ShiftRow) => ({ id: s.id, branch_id: s.branch_id, name: s.name, start_min: s.start_min, end_min: s.end_min, grace_min: s.grace_min });

// ── The branch server ──────────────────────────────────────────────────────────────────────────────────────────────
type NodeReq = Request & { attBranch?: string };
async function nodeGate(req: NodeReq, res: Response, next: NextFunction): Promise<void> {
  const who = await serverBranch({ businessId: req.businessId, deviceId: req.deviceId ?? null, isTill: !!req.isTill, surface: req.surface ?? null });
  if ('status' in who) { res.status(who.status).json({ error: who.error, code: who.code }); return; }
  // A624: premium per branch is the sole gate — a branch that does not pay for Attendance reads no device.
  const paying = await attendanceBranches(req.businessId);
  if (paying && !paying.includes(who.branchId)) { off(res); return; }
  req.attBranch = who.branchId;
  next();
}
const nodeRouter = safeRouter();
nodeRouter.use(nodeGate);

/** A branch-server device of the server's own branch (not removed), or null. A cloud_direct device is the cloud's to
 *  pull (214) and is never handed to a branch server. */
async function ownDevice(req: NodeReq, id: string): Promise<any | null> {
  if (!UUID.test(id)) return null;
  const { data } = await supabase.from('attendance_devices').select('id, branch_id, serial, name')
    .eq('id', id).eq('business_id', req.businessId).eq('branch_id', req.attBranch!).eq('poll_mode', 'branch_server').is('removed_at', null).maybeSingle();
  return data ?? null;
}

nodeRouter.get('/config', async (req: NodeReq, res) => {
  traffic.count('attendance.node_config');
  const b = req.attBranch!;
  const [devices, people, actions] = await Promise.all([
    // 214: only the branch_server devices — a cloud_direct device is pulled by the cloud (jobs/attendanceCloudPull.ts),
    // so the branch server never learns of it and the two never both poll one device.
    supabase.from('attendance_devices').select('id, name, ip, port, comm_key, serial').eq('business_id', req.businessId).eq('branch_id', b).eq('poll_mode', 'branch_server').is('removed_at', null),
    supabase.from('attendance_people').select('id, attendance_no, name').eq('business_id', req.businessId).eq('branch_id', b).eq('active', true),
    supabase.from('attendance_device_actions').select('id, device_id, action, attendance_no, name, overwrite, created_at').eq('business_id', req.businessId).eq('branch_id', b)
      .eq('status', 'pending').order('created_at', { ascending: true }).limit(200),
  ]);
  const err = devices.error ?? people.error ?? actions.error;
  if (err) { res.status(503).json({ error: 'Attendance could not be read right now - the branch server asks again shortly.', code: 'ATTENDANCE_BUSY' }); return; }
  res.set('Cache-Control', 'no-store');
  res.json({
    branch_id: b, utc_offset_minutes: 180,
    devices: devices.data ?? [],
    people: ((people.data ?? []) as any[]).map((p) => ({ person_id: p.id, attendance_no: p.attendance_no, name: p.name })),
    actions: actions.data ?? [],
  });
});

nodeRouter.post('/punches', async (req: NodeReq, res) => {
  const body = req.body ?? {};
  const dev = await ownDevice(req, String(body.device_id ?? ''));
  if (!dev) { res.status(404).json({ error: 'That device is not one of this branch\'s attendance devices.', code: 'DEVICE_NOT_FOUND' }); return; }
  if (!dev.serial) { res.status(409).json({ error: 'Report the device\'s state (its serial number) before its punches.', code: 'DEVICE_SERIAL_UNKNOWN' }); return; }
  const list = Array.isArray(body.punches) ? body.punches : null;
  if (!list) { res.status(400).json({ error: 'punches must be a list.', code: 'BAD_PUNCHES' }); return; }
  if (list.length > INGEST_MAX) { res.status(413).json({ error: `At most ${INGEST_MAX} punches a call.`, code: 'TOO_MANY_PUNCHES' }); return; }
  try {
    const r = await ingestPunches(req.businessId!, dev, list);   // 214: shared with the cloud-direct poller
    traffic.count('attendance.punches', r.accepted);
    res.json(r);
  } catch (e) {
    if (e instanceof IngestBusy) { res.status(503).json({ error: 'The punches could not be stored right now - send them again.', code: 'ATTENDANCE_BUSY' }); return; }
    throw e;
  }
});

nodeRouter.post('/devices/:id/state', async (req: NodeReq, res) => {
  const dev = await ownDevice(req, req.params.id);
  if (!dev) { res.status(404).json({ error: 'That device is not one of this branch\'s attendance devices.', code: 'DEVICE_NOT_FOUND' }); return; }
  try {
    const r = await ingestDeviceState(req.businessId!, dev, req.body ?? {});   // 214: shared with the cloud-direct poller
    if ('conflict' in r) { res.status(r.conflict.status).json({ error: r.conflict.error, code: r.conflict.code }); return; }
    res.json({ ok: true, queued: r.queued, clashes: r.clashes });
  } catch (e) {
    if (e instanceof IngestBusy) { res.status(503).json({ error: e.message, code: 'ATTENDANCE_BUSY' }); return; }
    throw e;
  }
});

nodeRouter.post('/actions/:id/ack', async (req: NodeReq, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Action not found.', code: 'ACTION_NOT_FOUND' }); return; }
  const { data: a } = await supabase.from('attendance_device_actions').select('id, status, attempts, action, device_id, attendance_no, person_id, created_at')
    .eq('id', req.params.id).eq('business_id', req.businessId).eq('branch_id', req.attBranch!).maybeSingle();
  if (!a) { res.status(404).json({ error: 'Action not found.', code: 'ACTION_NOT_FOUND' }); return; }
  if ((a as any).status !== 'pending') { res.json({ ok: true, status: (a as any).status }); return; }
  // 214: the attempts/status ladder and the post-write "the slot is theirs now" assignment are shared with the poller
  const r = await applyActionResult(req.businessId!, a as any, req.body?.ok === true, req.body?.error);
  res.json({ ok: true, status: r.status });
});

// Desktop (owner, 2026-12-16): a TECHNICIAN sets up the branch's attendance device from the desktop Tech page, so a client
// need never open the web portal — and never a public address. A device added here is ALWAYS poll_mode 'branch_server' (the
// branch server on the shop LAN reads it; the cloud never reaches it). The cloud stays the one device list, and the web
// portal still adds / edits / removes too. Same one-device-per-branch rule as the web (A614); the Tech page is the gate for
// "a tech alone" — this route is the branch server's own session (nodeGate), its own branch only.
nodeRouter.post('/devices', async (req: NodeReq, res) => {
  const b = req.body ?? {};
  const name = cleanPersonName(b.name), ip = cleanIp(b.ip);
  const port = b.port === undefined || b.port === null || b.port === '' ? 4370 : Number(b.port);
  const key = b.comm_key === undefined || b.comm_key === null || b.comm_key === '' ? 0 : Number(b.comm_key);
  if (!name) { res.status(400).json({ error: 'Give the device a name.', code: 'BAD_NAME' }); return; }
  if (!ip) { res.status(400).json({ error: 'The device\'s address (for example 192.168.1.201) is needed.', code: 'BAD_IP' }); return; }
  if (!Number.isInteger(port) || port < 1 || port > 65535) { res.status(400).json({ error: 'The port is a number from 1 to 65535 (usually 4370).', code: 'BAD_PORT' }); return; }
  if (!Number.isInteger(key) || key < 0 || key > 999999) { res.status(400).json({ error: 'The communication key is a number from 0 to 999999.', code: 'BAD_KEY' }); return; }
  const branchId = req.attBranch!;
  // A614: a branch has one attendance device (migration 183's unique index holds it in the database too).
  const { data: has, error: hasErr } = await supabase.from('attendance_devices').select('id, name')
    .eq('business_id', req.businessId).eq('branch_id', branchId).is('removed_at', null).limit(1);
  if (hasErr) { res.status(503).json({ error: 'The device could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  if ((has ?? []).length) { res.status(409).json(oneDeviceRefusal((has as Array<{ name: string }>)[0].name)); return; }
  const { data, error } = await supabase.from('attendance_devices').insert({
    business_id: req.businessId, branch_id: branchId, name, ip, port, comm_key: key, poll_mode: 'branch_server', created_by: null,
  }).select('id, name, ip, port, serial, poll_mode').single();
  if (error && (error as { code?: string }).code === '23505') { res.status(409).json(oneDeviceRefusal(null)); return; }
  if (error) { res.status(503).json({ error: 'The device could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  // everyone already at the branch goes onto the new device (same as the web)
  const { data: ppl } = await supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', req.businessId).eq('branch_id', branchId).eq('active', true);
  const rows = ((ppl ?? []) as PersonRow[]).map((p) => ({ business_id: req.businessId, branch_id: branchId, device_id: (data as any).id, action: 'write_user',
    person_id: p.id, attendance_no: p.attendance_no, name: p.name, status: 'pending', created_by: null }));
  if (rows.length) await supabase.from('attendance_device_actions').insert(rows);
  res.status(201).json({ ...(data as any), queued: rows.length });
});

// Desktop: the technician removes the branch_server device they added (to replace a wrong one — a branch has one device).
// The device is retired (its punches stay); what was waiting for it is cancelled. Own branch only (ownDevice).
nodeRouter.post('/devices/:id/remove', async (req: NodeReq, res) => {
  const dev = await ownDevice(req, req.params.id);
  if (!dev) { res.status(404).json({ error: 'That device is not one of this branch\'s attendance devices.', code: 'DEVICE_NOT_FOUND' }); return; }
  await supabase.from('attendance_devices').update({ removed_at: nowIso(), updated_at: nowIso() }).eq('id', dev.id).eq('business_id', req.businessId);
  await supabase.from('attendance_device_actions').update({ status: 'cancelled', done_at: nowIso() }).eq('device_id', dev.id).eq('business_id', req.businessId).eq('status', 'pending');
  res.json({ ok: true });
});

// Desktop Tech panel (owner, 2026-12-16): READ-ONLY health of the branch's cloud_direct device(s) — the ones the CLOUD reads
// over the internet (214, jobs/attendanceCloudPull.ts). The branch server never pulls these (so they are not in /node/config),
// but the technician should still SEE them on the Tech page. No controls here — a cloud_direct device is tested / pulled /
// removed on the web portal. Own branch only; the comm key never leaves the cloud.
nodeRouter.get('/cloud-devices', async (req: NodeReq, res) => {
  const { data, error } = await supabase.from('attendance_devices')
    .select('id, name, ip, serial, model, firmware, last_pull_at, last_error, last_error_at, clock_drift_s, users_on_device, punches_on_device')
    .eq('business_id', req.businessId).eq('branch_id', req.attBranch!).eq('poll_mode', 'cloud_direct').is('removed_at', null)
    .order('created_at', { ascending: true });
  if (error) { res.status(503).json({ error: 'The attendance devices could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.set('Cache-Control', 'no-store');
  res.json({ devices: data ?? [] });
});

router.use('/node', nodeRouter);

// ── The web (and the desktop POS's branch report) ────────────────────────────────────────────────────────────────────
// Normally a web-portal surface. Desktop (owner, 2026-12-16): a manager's PIN sign-in on a desktop POS may GET the branch
// report (/report, /access) — like the monthly pack (reports-monthly.ts) — their attendance.view still checked below, their
// own branch. Every other attendance route stays web-portal-only; a till's own device token is never a person.
router.use((req, res, next) => {
  if (desktopMayReadAttendance({ surface: req.surface, pinSignIn: req.pinSignIn, isTill: req.isTill, method: req.method, path: req.path })) { next(); return; }
  requireWebSurface(req, res, next);
});
router.use(async (req, res, next) => {
  // A624: premium per branch is the sole gate — only the branches that pay for Attendance (none: off).
  const paying = await attendanceBranches(req.businessId);
  if (paying && !paying.length) { off(res); return; }
  (req as { attendanceBranches?: string[] | null }).attendanceBranches = paying;
  next();
});

type Right = 'attendance.view' | 'attendance.edit' | 'attendance.devices';
/** The owner and a partner hold all three (owner decision, A599); anyone else by their keys. */
export function mayAttendance(req: Request, key: Right): boolean {
  return req.isOwner === true || req.webPartner === true || can(req, key);
}
/** Pay figures: the owner, or a holder of staff.pay. */
export const maySeePay = (req: Request): boolean => req.isOwner === true || can(req, 'staff.pay');
const need = (key: Right) => (req: Request, res: Response, next: NextFunction) => {
  if (mayAttendance(req, key)) { next(); return; }
  res.status(403).json({ error: 'Forbidden', detail: `Missing permission: ${key}` });
};

/** The branches a read covers: the owner names one (?branch_id first — the page's own picker — then X-Branch-Id) or all. */
function readScope(req: Request): BranchFilter {
  const f = readScopeBefore(req);
  // A612: billed per branch — the branches that pay for Attendance only
  const paying = (req as { attendanceBranches?: string[] | null }).attendanceBranches;
  if (!paying) return f;
  if (f.kind === 'one') return paying.includes(f.id) ? f : { kind: 'one', id: NO_BRANCH };
  const ids = (f.kind === 'set' ? f.ids : paying).filter((b) => paying.includes(b) && !req.pausedBranches?.has(b));
  return ids.length ? { kind: 'set', ids } : { kind: 'one', id: NO_BRANCH };
}
function readScopeBefore(req: Request): BranchFilter {
  if (req.isOwner) {
    const q = typeof req.query.branch_id === 'string' ? req.query.branch_id.trim() : '';
    const h = String(req.headers['x-branch-id'] ?? '').trim();
    const one = q && q !== 'all' ? q : !q && h && h !== 'all' && h !== 'mine' ? h : '';
    // A612: a paused branch named is nobody's (NO_BRANCH); none named while some are paused — the open ones (branchFilter).
    if (one) return { kind: 'one', id: req.pausedBranches?.has(one) ? NO_BRANCH : one };
    return req.pausedBranches?.size ? branchFilter(req) : { kind: 'all' };
  }
  return branchFilter(req);
}
const reason = (v: unknown): string | null => (typeof v === 'string' && v.trim().length >= 3 ? v.trim().slice(0, 300) : null);

async function readPages<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, max = 20_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

router.get('/access', need('attendance.view'), (req, res) => {
  res.json({
    enabled: true,
    view: true, edit: mayAttendance(req, 'attendance.edit'), devices: mayAttendance(req, 'attendance.devices'), pay: maySeePay(req),
  });
});

// ── The report ─────────────────────────────────────────────────────────────────────────────────────────────────────
interface Who { key: string; personId: string | null; userId: string | null; name: string; attendanceNo: number | null; branchId: string | null; attendanceOnly: boolean; active: boolean; rate: unknown }

router.get('/report', need('attendance.view'), async (req, res) => {
  const from = req.query.from, to = req.query.to;
  const bad = rangeError(from, to);
  if (bad) { res.status(400).json(bad); return; }
  const scope = readScope(req);
  const oneBranch = scope.kind === 'one' ? scope.id : null;
  const cutoff = await getDayCutoff(req.businessId, oneBranch);
  const { start, end } = businessRangeEAT(from as string, to as string, cutoff);
  // a day either side: a work day may start up to 18 h after midnight (6 h before a shift), or before it (A616)
  const readFrom = new Date(Date.parse(start) - 24 * 3_600_000).toISOString();
  const readTo = new Date(Date.parse(end) + 24 * 3_600_000).toISOString();
  const wantPerson = typeof req.query.person === 'string' ? req.query.person : null;
  const allDays = req.query.days === 'all';   // the Excel export wants every person's per-day times (check-in/out), not just one

  let people: PersonRow[], users: any[], events: any[], branches: any[], shifts: ShiftRow[], pins: Map<string, string>;
  try {
    [people, users, events, branches, shifts, pins] = await Promise.all([
      readPages<PersonRow>((a, b) => supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', req.businessId).range(a, b)),
      readPages<any>((a, b) => supabase.from('users').select('id, name, status, hourly_rate, user_branches ( branch_id )').eq('business_id', req.businessId).range(a, b)),
      readPages<any>((a, b) => supabase.from('clock_events').select(PUNCH_COLS).eq('business_id', req.businessId)
        .gte('recorded_at', readFrom).lte('recorded_at', readTo).order('recorded_at', { ascending: true }).range(a, b), 50_000),
      readPages<any>((a, b) => supabase.from('branches').select('id, name').eq('business_id', req.businessId).range(a, b)),
      readShifts(req.businessId), readPins(req.businessId),
    ]);
  } catch (e) {
    console.warn(`[attendance] report: ${(e as Error).message}`);
    res.status(503).json({ error: 'The attendance report could not be read right now - try again.', code: 'ATTENDANCE_BUSY' }); return;
  }
  const userById = new Map(users.map((u) => [u.id, u]));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const personById = new Map(people.map((p) => [p.id, p]));
  const personByUser = new Map(people.filter((p) => p.user_id).map((p) => [p.user_id as string, p]));
  const whoOf = new Map<string, Who>();
  const keyOfPerson = (p: PersonRow): string => {
    const k = `p:${p.id}`;
    if (!whoOf.has(k)) {
      const u = p.user_id ? userById.get(p.user_id) : null;
      whoOf.set(k, { key: k, personId: p.id, userId: p.user_id, name: u?.name || p.name, attendanceNo: p.attendance_no, branchId: p.branch_id,
        attendanceOnly: !p.user_id, active: p.active && (!u || u.status === 'active'), rate: u?.hourly_rate ?? null });
    }
    return k;
  };
  const keyOfUser = (id: string): string | null => {
    const p = personByUser.get(id);
    if (p) return keyOfPerson(p);
    const u = userById.get(id);
    if (!u) return null;
    const k = `u:${id}`;
    if (!whoOf.has(k)) whoOf.set(k, { key: k, personId: null, userId: id, name: u.name || 'Unnamed staff', attendanceNo: null,
      branchId: u.user_branches?.[0]?.branch_id ?? null, attendanceOnly: false, active: u.status === 'active', rate: u.hourly_rate ?? null });
    return k;
  };
  for (const p of people) keyOfPerson(p);

  const punchesOf = new Map<string, Punch[]>();
  const correctionsOf = new Map<string, Correction[]>();
  // A628 roaming: each person's device punches with the branch the device sits in (clock_events.branch_id = where the
  // punch physically happened) — so the report can show which branch they were at each day, home or elsewhere.
  const devBranchOf = new Map<string, Array<{ at: string; branchId: string | null }>>();
  const byId = new Map(events.map((e) => [e.id, e]));
  const movedFrom = new Set(events.filter((e) => e.corrects_id).map((e) => e.corrects_id));
  const nameOf = (id: string | null) => (id ? userById.get(id)?.name ?? null : null);
  for (const e of events) {
    const k = e.person_id && personById.has(e.person_id) ? keyOfPerson(personById.get(e.person_id)!) : e.staff_id ? keyOfUser(e.staff_id) : null;
    if (!k) continue;   // a device punch nobody has: "Not matched"
    if (!e.voided_at) {
      (punchesOf.get(k) ?? punchesOf.set(k, []).get(k)!).push({ id: e.id, at: e.recorded_at, source: e.source, reason: e.reason });
      if (e.source === 'device') (devBranchOf.get(k) ?? devBranchOf.set(k, []).get(k)!).push({ at: e.recorded_at, branchId: e.branch_id ?? null });
    }
    const list = correctionsOf.get(k) ?? correctionsOf.set(k, []).get(k)!;
    if (e.source === 'correction') {
      const was = e.corrects_id ? byId.get(e.corrects_id)?.recorded_at ?? null : null;
      list.push({ id: e.id, kind: e.corrects_id ? 'moved' : 'added', at: e.recorded_at, was, reason: e.reason, by: e.created_by, byName: nameOf(e.created_by), when: e.created_at });
    } else if (e.voided_at && !movedFrom.has(e.id)) {
      list.push({ id: e.id, kind: 'removed', at: null, was: e.recorded_at, reason: e.void_reason, by: e.voided_by, byName: nameOf(e.voided_by), when: e.voided_at });
    }
  }
  const pay = maySeePay(req);
  const dates = datesBetween(from as string, to as string);
  const live = shifts.filter((s) => s.active);
  const shiftById = new Map(live.map((s) => [s.id, s]));
  const optsOf = (w: Who) => {
    const pin = w.personId ? shiftById.get(pins.get(w.personId) ?? '') : undefined;
    return { shifts: live.filter((s) => s.branch_id === w.branchId), pinned: pin && pin.branch_id === w.branchId ? pin : null };
  };
  // A628 roaming: which branch each day's device punches came from, keyed to the same work days the hours use.
  const refBranches = new Set<string>();
  const dayBranchesOf = (key: string, dayStart: number): Map<string, Map<string | null, number>> => {
    const byDay = new Map<string, Map<string | null, number>>();
    for (const p of devBranchOf.get(key) ?? []) {
      const date = workDate(p.at, dayStart);
      if (date < (from as string) || date > (to as string)) continue;
      const m = byDay.get(date) ?? byDay.set(date, new Map()).get(date)!;
      m.set(p.branchId, (m.get(p.branchId) ?? 0) + 1);
    }
    return byDay;
  };
  const primaryBranch = (counts: Map<string | null, number>): string | null => {
    let id: string | null = null, best = -1;
    for (const [b, c] of counts) if (b && c > best) { best = c; id = b; }
    return id;
  };
  const out: any[] = [];
  for (const w of whoOf.values()) {
    if (!rowInBranches(scope, w.branchId)) continue;
    const opts = optsOf(w);
    const period = personPeriod(punchesOf.get(w.key) ?? [], from as string, to as string, opts, correctionsOf.get(w.key) ?? []);
    if (!period.days.length && !w.active) continue;   // someone gone, with nothing in the period
    if (!w.personId && !period.days.length) continue; // staff with no number and nothing recorded: listed under People
    const daily: Record<string, number> = {};
    for (const d of period.days) if (d.hours) daily[d.date] = d.hours;
    // the branch each day's punches came from (device branch), and the days away from their home branch
    const byDay = dayBranchesOf(w.key, period.dayStart);
    const dailyBranch: Record<string, string> = {};
    const away: string[] = [];
    for (const [date, counts] of byDay) {
      const b = primaryBranch(counts);
      if (!b) continue;
      dailyBranch[date] = b; refBranches.add(b);
      if (b !== w.branchId) away.push(date);
    }
    away.sort();
    if (w.branchId) refBranches.add(w.branchId);
    const row: any = {
      key: w.key, person_id: w.personId, user_id: w.userId, name: w.name, attendance_no: w.attendanceNo, attendance_only: w.attendanceOnly,
      active: w.active, branch_id: w.branchId, branch_name: w.branchId ? branchName.get(w.branchId) ?? null : null,
      totals: period.totals, daily, daily_branch: dailyBranch, away, missing: period.days.filter((d) => d.missingOut).map((d) => d.date),
      late: period.days.filter((d) => (d.lateMin ?? 0) > 0).map((d) => d.date), shift_id: opts.pinned?.id ?? null,
    };
    if (pay) { row.hourly_rate = w.rate ?? null; row.pay = estimatePay(period.totals.hours, w.rate); }
    if (allDays || (wantPerson && (wantPerson === w.key || wantPerson === w.personId || wantPerson === w.userId))) {
      row.days = period.days.map((d) => ({ ...d, branches: [...(byDay.get(d.date)?.entries() ?? [])].filter(([b]) => b)
        .sort((a, b) => b[1] - a[1]).map(([id, punches]) => ({ id, name: branchName.get(id!) ?? null, punches })) }));
    }
    out.push(row);
  }
  out.sort((a, b) => b.totals.hours - a.totals.hours || a.name.localeCompare(b.name));
  const team: any = { hours: Math.round(out.reduce((s, r) => s + r.totals.hours, 0) * 100) / 100, people: out.filter((r) => r.totals.daysWorked > 0).length,
    missedOuts: out.reduce((s, r) => s + r.totals.missedOuts, 0), corrections: out.reduce((s, r) => s + r.totals.corrections, 0),
    lateDays: out.reduce((s, r) => s + r.totals.lateDays, 0), lateMinutes: out.reduce((s, r) => s + r.totals.lateMinutes, 0) };
  if (pay) team.pay = Math.round(out.reduce((s, r) => s + (r.pay ?? 0), 0) * 100) / 100;
  res.set('Cache-Control', 'no-store');
  res.json({ from, to, cutoff, dates, today: businessDateEAT(new Date(), cutoff), branch_id: oneBranch, payVisible: pay, people: out, team,
    // A628: the names of every branch the report refers to (home or roamed-to) — the page need not know them all itself
    branches: branches.filter((b) => refBranches.has(b.id)).map((b) => ({ id: b.id, name: b.name })),
    shifts: live.filter((s) => rowInBranches(scope, s.branch_id)).map(shiftOut) });
});

// ── People and numbers ─────────────────────────────────────────────────────────────────────────────────────────────
router.get('/people', need('attendance.view'), async (req, res) => {
  const scope = readScope(req);
  const [ppl, usr, pins] = await Promise.all([
    supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', req.businessId).order('attendance_no', { ascending: true }),
    supabase.from('users').select('id, name, status, user_branches ( branch_id )').eq('business_id', req.businessId).eq('status', 'active'),
    readPins(req.businessId),
  ]);
  if (ppl.error || usr.error) { res.status(503).json({ error: 'People could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  const people = (ppl.data ?? []) as PersonRow[];
  const has = new Set(people.map((p) => p.user_id).filter(Boolean));
  const without = ((usr.data ?? []) as any[]).filter((u) => !has.has(u.id))
    .map((u) => ({ user_id: u.id, name: u.name, branch_id: u.user_branches?.[0]?.branch_id ?? null }))
    .filter((u) => rowInBranches(scope, u.branch_id, true));
  res.json({
    people: people.filter((p) => rowInBranches(scope, p.branch_id, true)).map((p) => ({ ...p, attendance_only: !p.user_id, shift_id: pins.get(p.id) ?? null })),
    staff_without_number: without,
    next_number: await nextNumber(req.businessId),
  });
});

/** POST /people — give a member of staff a number ({ user_id, attendance_no?, branch_id? }), or make an attendance-only
 *  person ({ name, branch_id, attendance_no? }). The number defaults to the next free one. */
router.post('/people', need('attendance.devices'), async (req, res) => {
  const made = await makePerson(req, req.body ?? {});
  if ('status' in made) { res.status(made.status).json(made.body); return; }
  res.status(201).json(made.person);
});

type Made = { person: PersonRow } | { status: number; body: { error: string; code: string } };
async function makePerson(req: Request, b: any, forcedNo?: number): Promise<Made> {
  const userId = typeof b.user_id === 'string' && UUID.test(b.user_id) ? b.user_id : null;
  let name = cleanPersonName(b.name);
  let branchId: string | null = typeof b.branch_id === 'string' && UUID.test(b.branch_id) ? b.branch_id : null;
  if (userId) {
    const { data: u } = await supabase.from('users').select('id, name, status, user_branches ( branch_id )').eq('id', userId).eq('business_id', req.businessId).maybeSingle();
    if (!u) return { status: 404, body: { error: 'Staff member not found.', code: 'STAFF_NOT_FOUND' } };
    name = cleanPersonName((u as any).name) ?? 'Staff';
    branchId = branchId ?? (u as any).user_branches?.[0]?.branch_id ?? null;
    const { data: had } = await supabase.from('attendance_people').select('id').eq('business_id', req.businessId).eq('user_id', userId).maybeSingle();
    if (had) return { status: 409, body: { error: 'This staff member already has a device number.', code: 'HAS_NUMBER' } };
  } else if (!name) {
    return { status: 400, body: { error: 'A name (1-60 characters) is required for a person without a sign-in.', code: 'BAD_NAME' } };
  }
  if (!branchId) return { status: 400, body: { error: 'Choose their home branch (where they usually work).', code: 'BRANCH_REQUIRED' } };
  if (!assertBranchAccess(req, branchId)) return { status: 403, body: { error: 'You can only add people at your own branch.', code: 'BRANCH_SCOPE' } };
  const { data: br } = await supabase.from('branches').select('id').eq('id', branchId).eq('business_id', req.businessId).maybeSingle();
  if (!br) return { status: 404, body: { error: 'Branch not found.', code: 'BRANCH_NOT_FOUND' } };
  const taken = await takenNumbers(req.businessId);
  const typed = b.attendance_no !== undefined && b.attendance_no !== null && b.attendance_no !== '';
  const asked = forcedNo ?? (typed ? cleanAttendanceNo(b.attendance_no) : await nextNumber(req.businessId));
  if (asked === null) return { status: 400, body: { error: 'A device number is a whole number from 1.', code: 'BAD_NUMBER' } };
  if (taken.includes(asked)) return { status: 409, body: { error: `Number ${asked} is already someone's.`, code: 'NUMBER_TAKEN' } };
  const { data: row, error } = await supabase.from('attendance_people').insert({
    business_id: req.businessId, branch_id: branchId, user_id: userId, name, attendance_no: asked, active: true, created_by: req.userId ?? null,
  }).select(PERSON_COLS).single();
  if (error) {
    if ((error as any).code === '23505') return { status: 409, body: { error: `Number ${asked} is already someone's.`, code: 'NUMBER_TAKEN' } };
    return { status: 503, body: { error: 'The person could not be saved right now.', code: 'ATTENDANCE_BUSY' } };
  }
  await queuePersonOnDevices(req.businessId, row as PersonRow, null, req.userId ?? null, forcedNo !== undefined || typed);
  return { person: row as PersonRow };
}

/** PATCH /people/:id — { name?, branch_id?, attendance_no?, active? }. A staff member's name follows their staff record. */
router.patch('/people/:id', need('attendance.devices'), async (req, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  const { data: had } = await supabase.from('attendance_people').select(PERSON_COLS).eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!had) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  const before = had as PersonRow;
  if (!assertBranchAccess(req, before.branch_id) && !req.isOwner) { res.status(403).json({ error: 'You can only change people at your own branch.', code: 'BRANCH_SCOPE' }); return; }
  const b = req.body ?? {};
  const after: PersonRow = { ...before };
  if (b.name !== undefined) {
    if (before.user_id) { res.status(400).json({ error: 'A staff member\'s name is changed on their staff record.', code: 'NAME_FROM_STAFF' }); return; }
    const n = cleanPersonName(b.name);
    if (!n) { res.status(400).json({ error: 'A name is 1-60 characters.', code: 'BAD_NAME' }); return; }
    after.name = n;
  }
  if (b.branch_id !== undefined) {
    if (typeof b.branch_id !== 'string' || !UUID.test(b.branch_id) || !assertBranchAccess(req, b.branch_id)) { res.status(403).json({ error: 'You can only move people to your own branch.', code: 'BRANCH_SCOPE' }); return; }
    const { data: br } = await supabase.from('branches').select('id').eq('id', b.branch_id).eq('business_id', req.businessId).maybeSingle();
    if (!br) { res.status(404).json({ error: 'Branch not found.', code: 'BRANCH_NOT_FOUND' }); return; }
    after.branch_id = b.branch_id;
  }
  if (b.attendance_no !== undefined) {
    const n = cleanAttendanceNo(b.attendance_no);
    if (n === null) { res.status(400).json({ error: 'A device number is a whole number from 1.', code: 'BAD_NUMBER' }); return; }
    if (n !== before.attendance_no && (await takenNumbers(req.businessId)).includes(n)) { res.status(409).json({ error: `Number ${n} is already someone's.`, code: 'NUMBER_TAKEN' }); return; }
    after.attendance_no = n;
  }
  if (b.active !== undefined) after.active = b.active === true;
  const upd: Record<string, unknown> = { name: after.name, branch_id: after.branch_id, attendance_no: after.attendance_no, active: after.active, updated_at: nowIso() };
  if (after.active !== before.active) upd.deactivated_at = after.active ? null : nowIso();
  const { error } = await supabase.from('attendance_people').update(upd).eq('id', before.id).eq('business_id', req.businessId);
  if (error) {
    if ((error as any).code === '23505') { res.status(409).json({ error: `Number ${after.attendance_no} is already someone's.`, code: 'NUMBER_TAKEN' }); return; }
    res.status(503).json({ error: 'The person could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return;
  }
  // a new number: the punches nobody had under it are theirs now (as linking does)
  if (after.attendance_no !== before.attendance_no) await assignUnmatched(req.businessId, after);
  await queuePersonOnDevices(req.businessId, after, before, req.userId ?? null, after.attendance_no !== before.attendance_no);
  res.json({ ...after, attendance_only: !after.user_id });
});

/**
 * POST /people/:id/enroll { branch_id } — A628 roaming: enrol this person onto ANOTHER branch's attendance device so
 * their punches there are recognised (e.g. they were moved to another branch abruptly). Queues a write_user (number +
 * name) for that branch's device; the fingerprint is still registered once at the device itself (we never move
 * fingerprints). Safe: a slot already held by someone else on that device is left alone — resolve it under "New on the
 * device" — and with roaming the person is never auto-removed from their home branch's device.
 */
router.post('/people/:id/enroll', need('attendance.devices'), async (req, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  const { data: had } = await supabase.from('attendance_people').select(PERSON_COLS).eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  const person = (had ?? null) as PersonRow | null;
  if (!person) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  if (!person.active) { res.status(409).json({ error: 'This person is not active.', code: 'PERSON_INACTIVE' }); return; }
  const branchId = typeof req.body?.branch_id === 'string' && UUID.test(req.body.branch_id) ? req.body.branch_id : null;
  if (!branchId || !assertBranchAccess(req, branchId)) { res.status(403).json({ error: 'Choose one of your branches.', code: 'BRANCH_SCOPE' }); return; }
  const { data: br } = await supabase.from('branches').select('id').eq('id', branchId).eq('business_id', req.businessId).maybeSingle();
  if (!br) { res.status(404).json({ error: 'Branch not found.', code: 'BRANCH_NOT_FOUND' }); return; }
  // A624: the branch must pay for Attendance
  const paying = (req as { attendanceBranches?: string[] | null }).attendanceBranches;
  if (paying && !paying.includes(branchId)) { res.status(403).json({ error: 'This branch does not have Attendance. ZapTill turns it on per branch.', code: 'ATTENDANCE_OFF' }); return; }
  const devs = await branchDevices(req.businessId!, branchId);
  if (!devs.length) { res.status(409).json({ error: 'That branch has no attendance device yet.', code: 'NO_DEVICE' }); return; }
  const queued = await queueOnDevices(req.businessId!, branchId, 'write_user', person.attendance_no, person.name, person.id, req.userId ?? null, false);
  if (!queued) { res.status(409).json({ error: 'That number is used by someone else on that branch\'s device — resolve it under "New on the device" first.', code: 'SLOT_BUSY' }); return; }
  res.json({ ok: true, queued, branch_id: branchId });
});

// ── Shifts (A616) ──────────────────────────────────────────────────────────────────────────────────────────────────
// Owner, 2026-10-31: shifts per branch (copyable from another); each day the shift nearest a person's first punch, or the
// one pinned to them; the report shows late arrivals. Set up by whoever corrects attendance (attendance.edit).
const SHIFTS_BUSY = { error: 'Shifts could not be saved right now - try again.', code: 'ATTENDANCE_BUSY' };
async function ownBranch(req: Request, branchId: unknown): Promise<string | null> {
  if (typeof branchId !== 'string' || !UUID.test(branchId) || !assertBranchAccess(req, branchId)) return null;
  const { data } = await supabase.from('branches').select('id').eq('id', branchId).eq('business_id', req.businessId).maybeSingle();
  return data ? branchId : null;
}
async function ownShift(req: Request, id: string): Promise<ShiftRow | null> {
  if (!UUID.test(id)) return null;
  const { data } = await supabase.from('attendance_shifts').select(SHIFT_COLS).eq('id', id).eq('business_id', req.businessId).eq('active', true).maybeSingle();
  const s = (data ?? null) as ShiftRow | null;
  return s && assertBranchAccess(req, s.branch_id) ? s : null;
}
const nameTaken = (e: unknown) => (e as { code?: string } | null)?.code === '23505';

router.get('/shifts', need('attendance.view'), async (req, res) => {
  const scope = readScope(req);
  const { data, error } = await supabase.from('attendance_shifts').select(SHIFT_COLS).eq('business_id', req.businessId).eq('active', true).order('start_min', { ascending: true });
  if (error) { res.status(503).json({ error: 'Shifts could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.json({ shifts: ((data ?? []) as ShiftRow[]).filter((s) => rowInBranches(scope, s.branch_id)).map(shiftOut) });
});

/** POST /shifts — { branch_id, name, start: "09:00", end: "17:00", grace?: 10 }. */
router.post('/shifts', need('attendance.edit'), async (req, res) => {
  const b = req.body ?? {};
  const branchId = await ownBranch(req, b.branch_id);
  if (!branchId) { res.status(403).json({ error: 'Choose one of your branches.', code: 'BRANCH_SCOPE' }); return; }
  const s = cleanShift(b);
  if ('error' in s) { res.status(400).json({ error: s.error, code: 'BAD_SHIFT' }); return; }
  const { data, error } = await supabase.from('attendance_shifts').insert({ business_id: req.businessId, branch_id: branchId, ...s, active: true, created_by: req.userId ?? null })
    .select(SHIFT_COLS).single();
  if (error) { res.status(nameTaken(error) ? 409 : 503).json(nameTaken(error) ? { error: `This branch already has a shift called ${s.name}.`, code: 'SHIFT_NAME_TAKEN' } : SHIFTS_BUSY); return; }
  res.status(201).json(shiftOut(data as ShiftRow));
});

/** PATCH /shifts/:id — { name?, start?, end?, grace? }. */
router.patch('/shifts/:id', need('attendance.edit'), async (req, res) => {
  const had = await ownShift(req, req.params.id);
  if (!had) { res.status(404).json({ error: 'Shift not found.', code: 'SHIFT_NOT_FOUND' }); return; }
  const b = req.body ?? {};
  const s = cleanShift({ name: b.name ?? had.name, start: b.start ?? had.start_min, end: b.end ?? had.end_min, grace: b.grace ?? had.grace_min });
  if ('error' in s) { res.status(400).json({ error: s.error, code: 'BAD_SHIFT' }); return; }
  const { data, error } = await supabase.from('attendance_shifts').update({ ...s, updated_at: nowIso() }).eq('id', had.id).eq('business_id', req.businessId)
    .select(SHIFT_COLS).single();
  if (error) { res.status(nameTaken(error) ? 409 : 503).json(nameTaken(error) ? { error: `This branch already has a shift called ${s.name}.`, code: 'SHIFT_NAME_TAKEN' } : SHIFTS_BUSY); return; }
  res.json(shiftOut(data as ShiftRow));
});

/** DELETE /shifts/:id — the shift ends (kept for old reports' names); the people pinned to it go back to the nearest shift. */
router.delete('/shifts/:id', need('attendance.edit'), async (req, res) => {
  const had = await ownShift(req, req.params.id);
  if (!had) { res.status(404).json({ error: 'Shift not found.', code: 'SHIFT_NOT_FOUND' }); return; }
  const { error } = await supabase.from('attendance_shifts').update({ active: false, updated_at: nowIso() }).eq('id', had.id).eq('business_id', req.businessId);
  if (error) { res.status(503).json(SHIFTS_BUSY); return; }
  await supabase.from('attendance_people').update({ shift_id: null, updated_at: nowIso() }).eq('business_id', req.businessId).eq('shift_id', had.id);
  res.json({ ended: had.id });
});

/** POST /shifts/copy — { from_branch_id, to_branch_id }: the other branch's shifts the branch has no shift of that name for. */
router.post('/shifts/copy', need('attendance.edit'), async (req, res) => {
  const b = req.body ?? {};
  const [fromId, toId] = await Promise.all([ownBranch(req, b.from_branch_id), ownBranch(req, b.to_branch_id)]);
  if (!fromId || !toId || fromId === toId) { res.status(403).json({ error: 'Choose two of your branches.', code: 'BRANCH_SCOPE' }); return; }
  const all = (await readShifts(req.businessId)).filter((s) => s.active);
  const have = new Set(all.filter((s) => s.branch_id === toId).map((s) => s.name.toLowerCase()));
  const rows = all.filter((s) => s.branch_id === fromId && !have.has(s.name.toLowerCase()))
    .map((s) => ({ business_id: req.businessId, branch_id: toId, name: s.name, start_min: s.start_min, end_min: s.end_min, grace_min: s.grace_min, active: true, created_by: req.userId ?? null }));
  if (!rows.length) { res.json({ copied: 0 }); return; }
  const { error } = await supabase.from('attendance_shifts').insert(rows);
  if (error) { res.status(503).json(SHIFTS_BUSY); return; }
  res.json({ copied: rows.length });
});

/** PUT /people/:id/shift — { shift_id }: pin a shift of the person's branch to them; null: the nearest shift each day. */
router.put('/people/:id/shift', need('attendance.edit'), async (req, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  const { data: had } = await supabase.from('attendance_people').select(PERSON_COLS).eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  const person = had as PersonRow | null;
  if (!person || !assertBranchAccess(req, person.branch_id)) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  const want = req.body?.shift_id ?? null;
  if (want !== null) {
    const s = typeof want === 'string' ? await ownShift(req, want) : null;
    if (!s || s.branch_id !== person.branch_id) { res.status(400).json({ error: 'Choose a shift of their branch.', code: 'BAD_SHIFT' }); return; }
  }
  const { error } = await supabase.from('attendance_people').update({ shift_id: want, updated_at: nowIso() }).eq('id', person.id).eq('business_id', req.businessId);
  if (error) { res.status(503).json(SHIFTS_BUSY); return; }
  res.json({ person_id: person.id, shift_id: want });
});

/** The punches of a number nobody had → this person (retroactively, every date). */
async function assignUnmatched(businessId: string, p: PersonRow): Promise<number> {
  const { data, error } = await supabase.from('clock_events').update({ person_id: p.id, staff_id: p.user_id })
    .eq('business_id', businessId).eq('attendance_no', p.attendance_no).eq('source', 'device').is('person_id', null).select('id');
  if (error) throw new Error(error.message);
  return (data ?? []).length;
}

/**
 * Link a number (seen in punches nobody had, or on a device) to someone: an existing attendance person (person_id), a
 * member of staff (user_id — their attendance person is made, or renumbered), or a new attendance-only person ({ name,
 * branch_id }). The number becomes theirs; the punches under it are assigned to them.
 */
async function linkNumber(req: Request, res: Response): Promise<void> {
  const b = req.body ?? {};
  const no = cleanAttendanceNo(b.attendance_no ?? b.device_user_id);
  if (no === null) { res.status(400).json({ error: 'Only a numeric device user can be linked (a number from 1).', code: 'BAD_NUMBER' }); return; }
  const { data: owner } = await supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', req.businessId).eq('attendance_no', no).maybeSingle();
  if (owner) { res.status(409).json({ error: `Number ${no} is already ${(owner as any).name}'s.`, code: 'NUMBER_TAKEN' }); return; }
  let person: PersonRow | null = null;
  const pid = typeof b.person_id === 'string' && UUID.test(b.person_id) ? b.person_id : null;
  const uid = typeof b.user_id === 'string' && UUID.test(b.user_id) ? b.user_id : null;
  const existing = pid
    ? (await supabase.from('attendance_people').select(PERSON_COLS).eq('id', pid).eq('business_id', req.businessId).maybeSingle()).data
    : uid ? (await supabase.from('attendance_people').select(PERSON_COLS).eq('user_id', uid).eq('business_id', req.businessId).maybeSingle()).data : null;
  if (pid && !existing) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  if (existing) {
    const before = existing as PersonRow;
    if (!assertBranchAccess(req, before.branch_id) && !req.isOwner) { res.status(403).json({ error: 'You can only link people at your own branch.', code: 'BRANCH_SCOPE' }); return; }
    const after = { ...before, attendance_no: no };
    const { error } = await supabase.from('attendance_people').update({ attendance_no: no, updated_at: nowIso() }).eq('id', before.id).eq('business_id', req.businessId);
    if (error) { res.status((error as any).code === '23505' ? 409 : 503).json({ error: 'The number could not be linked right now.', code: 'LINK_FAILED' }); return; }
    await queuePersonOnDevices(req.businessId, after, before, req.userId ?? null, true);
    person = after;
  } else {
    const made = await makePerson(req, { user_id: uid, name: b.name, branch_id: b.branch_id }, no);
    if ('status' in made) { res.status(made.status).json(made.body); return; }
    person = made.person;
  }
  const assigned = await assignUnmatched(req.businessId, person);
  res.json({ person: { ...person, attendance_only: !person.user_id }, assigned });
}

// ── Not matched (punches of a number nobody has) ───────────────────────────────────────────────────────────────────
router.get('/unmatched', need('attendance.edit'), async (req, res) => {
  const scope = readScope(req);
  let q = supabase.from('clock_events').select('attendance_no, device_user_id, device_id, branch_id, recorded_at')
    .eq('business_id', req.businessId).eq('source', 'device').is('person_id', null).is('voided_at', null).order('recorded_at', { ascending: false }).limit(5000);
  q = byBranch(q, scope);
  const [{ data, error }, devs] = await Promise.all([q, supabase.from('attendance_devices').select('id, name').eq('business_id', req.businessId)]);
  if (error) { res.status(503).json({ error: 'Could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  const devName = new Map(((devs.data ?? []) as any[]).map((d) => [d.id, d.name]));
  const { data: du } = await supabase.from('attendance_device_users').select('device_user_id, name').eq('business_id', req.businessId);
  const onDevice = new Map(((du ?? []) as any[]).map((u) => [u.device_user_id, u.name]));
  const groups = new Map<string, any>();
  for (const r of (data ?? []) as any[]) {
    const k = r.device_user_id;
    const g = groups.get(k) ?? { device_user_id: k, attendance_no: r.attendance_no, punches: 0, first: r.recorded_at, last: r.recorded_at, devices: [] as string[], name_on_device: onDevice.get(k) ?? null };
    g.punches++; if (r.recorded_at < g.first) g.first = r.recorded_at; if (r.recorded_at > g.last) g.last = r.recorded_at;
    const dn = devName.get(r.device_id); if (dn && !g.devices.includes(dn)) g.devices.push(dn);
    groups.set(k, g);
  }
  res.json({ unmatched: [...groups.values()].sort((a, b) => (b.last > a.last ? 1 : -1)) });
});
router.post('/unmatched/link', need('attendance.edit'), linkNumber);

// ── New on the device ──────────────────────────────────────────────────────────────────────────────────────────────
router.get('/device-users', need('attendance.devices'), async (req, res) => {
  const scope = readScope(req);
  let dq = supabase.from('attendance_devices').select('id, name, branch_id').eq('business_id', req.businessId).is('removed_at', null);
  dq = byBranch(dq, scope);
  const [{ data: devs }, { data: du }, { data: ppl }] = await Promise.all([
    dq,
    supabase.from('attendance_device_users').select('device_id, device_user_id, name, privilege').eq('business_id', req.businessId),
    supabase.from('attendance_people').select('id, attendance_no, name, branch_id, active').eq('business_id', req.businessId),
  ]);
  const devices = new Map(((devs ?? []) as any[]).map((d) => [d.id, d]));
  const users = ((du ?? []) as any[]).filter((u) => devices.has(u.device_id))
    .map((u) => ({ device_user_id: u.device_user_id, name: u.name, privilege: u.privilege, uid: null, device_id: u.device_id }));
  const people = (ppl ?? []) as any[];
  const fresh = newOnDevice(users, people) as Array<DeviceUser & { device_id: string }>;
  // A number on a device that one of our people has, but the device's user there is someone else (a device bought before
  // ZapTill keeps its own people, numbered from 1): never overwritten, its punches "Not matched" — the manager gives
  // the person the number they really have on the device (or a new one).
  let claims = new Map<string, Map<number, string | null>>();
  try { claims = await deviceClaims(req.businessId, [...devices.keys()]); } catch { /* no claims read: every slot shows as a clash, nothing is written */ }
  const byNo = new Map(people.filter((p) => p.active).map((p) => [p.attendance_no, p]));
  const clashes = users.flatMap((u) => {
    const n = cleanAttendanceNo(u.device_user_id);
    const p = n !== null ? byNo.get(n) : undefined;
    const dev = devices.get(u.device_id);
    if (!p || !dev || p.branch_id !== dev.branch_id || claims.get(u.device_id)?.get(n!) === p.id) return [];
    if ((u.privilege ?? 0) === 0 && (u.name ?? '') === deviceName(p.name)) return [];   // the same name: it is them (claimed at the next pull)
    return [{ device_id: u.device_id, device_name: dev.name ?? null, device_user_id: u.device_user_id, name_on_device: u.name ?? null,
      admin: (u.privilege ?? 0) !== 0, person_id: p.id, person_name: p.name }];
  });
  res.json({
    new_on_device: fresh.map((u) => ({ ...u, device_name: devices.get(u.device_id)?.name ?? null, admin: (u.privilege ?? 0) !== 0, linkable: cleanAttendanceNo(u.device_user_id) !== null })),
    clashes,
  });
});
router.post('/device-users/link', need('attendance.devices'), linkNumber);

/** POST /device-users/import — A628: bring in EVERY new device user on the branch's device(s) as an attendance-only
 *  person (name + number from the device), so a client with a device full of pre-enrolled staff is not linked one by one.
 *  Admins, non-numeric ids and nameless users are skipped and reported; a number already someone's is never touched. */
router.post('/device-users/import', need('attendance.devices'), async (req, res) => {
  const scope = readScope(req);
  let dq = supabase.from('attendance_devices').select('id, branch_id').eq('business_id', req.businessId).is('removed_at', null);
  dq = byBranch(dq, scope);
  const { data: devs, error } = await dq;
  if (error) { res.status(503).json({ error: 'Could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  const only = typeof req.body?.device_id === 'string' && UUID.test(req.body.device_id) ? req.body.device_id : null;
  const paying = (req as { attendanceBranches?: string[] | null }).attendanceBranches;
  const devices = ((devs ?? []) as any[]).map((d) => ({ id: d.id as string, branch_id: d.branch_id as string }))
    .filter((d) => (!only || d.id === only) && assertBranchAccess(req, d.branch_id) && (!paying || paying.includes(d.branch_id)));
  if (!devices.length) { res.json({ imported: 0, skipped: [] }); return; }
  try {
    const r = await importDeviceUsers(req.businessId!, devices, req.userId ?? null);
    res.json({ imported: r.imported, skipped: r.skipped });
  } catch (e) {
    console.warn(`[attendance] import: ${(e as Error).message}`);
    res.status(503).json({ error: 'The people could not be brought in right now - try again.', code: 'ATTENDANCE_BUSY' });
  }
});

// ── Corrections ────────────────────────────────────────────────────────────────────────────────────────────────────
/** The person a correction is for: { person_id } or { user_id } (a member of staff with no number yet). */
async function correctionTarget(req: Request, b: any): Promise<{ personId: string | null; staffId: string | null; branchId: string | null } | null> {
  if (typeof b.person_id === 'string' && UUID.test(b.person_id)) {
    const { data } = await supabase.from('attendance_people').select(PERSON_COLS).eq('id', b.person_id).eq('business_id', req.businessId).maybeSingle();
    return data ? { personId: (data as any).id, staffId: (data as any).user_id, branchId: (data as any).branch_id } : null;
  }
  if (typeof b.user_id === 'string' && UUID.test(b.user_id)) {
    const { data } = await supabase.from('users').select('id, user_branches ( branch_id )').eq('id', b.user_id).eq('business_id', req.businessId).maybeSingle();
    return data ? { personId: null, staffId: (data as any).id, branchId: (data as any).user_branches?.[0]?.branch_id ?? null } : null;
  }
  return null;
}
const punchTime = (v: unknown): string | null => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t) || t > Date.now() + 5 * 60_000 || t < Date.UTC(2015, 0, 1)) return null;
  return new Date(Math.floor(t / 1000) * 1000).toISOString();
};

router.post('/punches', need('attendance.edit'), async (req, res) => {
  const b = req.body ?? {};
  const why = reason(b.reason);
  if (!why) { res.status(400).json({ error: 'Say why (at least 3 characters).', code: 'REASON_REQUIRED' }); return; }
  const at = punchTime(b.at);
  if (!at) { res.status(400).json({ error: 'at must be a time, not in the future.', code: 'BAD_TIME' }); return; }
  const who = await correctionTarget(req, b);
  if (!who) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  if (!req.isOwner && !assertBranchAccess(req, who.branchId)) { res.status(403).json({ error: 'You can only correct attendance at your own branch.', code: 'BRANCH_SCOPE' }); return; }
  const { data, error } = await supabase.from('clock_events').insert({
    business_id: req.businessId, staff_id: who.staffId, person_id: who.personId, branch_id: who.branchId, event_type: 'punch',
    recorded_at: at, source: 'correction', reason: why, created_by: req.userId ?? null,
  }).select('id, recorded_at, source, reason').single();
  if (error) { res.status(503).json({ error: 'The punch could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.status(201).json(data);
});

async function punchFor(req: Request, id: string): Promise<any | null> {
  if (!UUID.test(id)) return null;
  const { data } = await supabase.from('clock_events').select(PUNCH_COLS).eq('id', id).eq('business_id', req.businessId).maybeSingle();
  return data ?? null;
}
async function personBranch(req: Request, e: any): Promise<string | null> {
  if (e.person_id) {
    const { data } = await supabase.from('attendance_people').select('branch_id').eq('id', e.person_id).eq('business_id', req.businessId).maybeSingle();
    if (data) return (data as any).branch_id ?? null;
  }
  return e.branch_id ?? null;
}

/** POST /punches/:id/move { at, reason } — the original kept (voided, with the reason); a correction at the new time. */
router.post('/punches/:id/move', need('attendance.edit'), async (req, res) => {
  const why = reason(req.body?.reason);
  if (!why) { res.status(400).json({ error: 'Say why (at least 3 characters).', code: 'REASON_REQUIRED' }); return; }
  const at = punchTime(req.body?.at);
  if (!at) { res.status(400).json({ error: 'at must be a time, not in the future.', code: 'BAD_TIME' }); return; }
  const e = await punchFor(req, req.params.id);
  if (!e) { res.status(404).json({ error: 'Punch not found.', code: 'PUNCH_NOT_FOUND' }); return; }
  if (e.voided_at) { res.status(409).json({ error: 'This punch was already corrected.', code: 'ALREADY_CORRECTED' }); return; }
  if (!e.person_id && !e.staff_id) { res.status(409).json({ error: 'Link this number to someone first.', code: 'NOT_MATCHED' }); return; }
  if (!req.isOwner && !assertBranchAccess(req, await personBranch(req, e))) { res.status(403).json({ error: 'You can only correct attendance at your own branch.', code: 'BRANCH_SCOPE' }); return; }
  const { data: made, error } = await supabase.from('clock_events').insert({
    business_id: req.businessId, staff_id: e.staff_id, person_id: e.person_id, branch_id: e.branch_id, event_type: 'punch',
    recorded_at: at, source: 'correction', reason: why, created_by: req.userId ?? null, corrects_id: e.id,
  }).select('id, recorded_at, source, reason, corrects_id').single();
  if (error) { res.status(503).json({ error: 'The punch could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  const { error: e2 } = await supabase.from('clock_events').update({ voided_at: nowIso(), voided_by: req.userId ?? null, void_reason: why })
    .eq('id', e.id).eq('business_id', req.businessId).is('voided_at', null);
  if (e2) {
    await supabase.from('clock_events').delete().eq('id', (made as any).id).eq('business_id', req.businessId);   // never two punches for one
    res.status(503).json({ error: 'The punch could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return;
  }
  res.json(made);
});

/** POST /punches/:id/remove { reason } — the punch stays, voided (who, when, why); it no longer counts. */
router.post('/punches/:id/remove', need('attendance.edit'), async (req, res) => {
  const why = reason(req.body?.reason);
  if (!why) { res.status(400).json({ error: 'Say why (at least 3 characters).', code: 'REASON_REQUIRED' }); return; }
  const e = await punchFor(req, req.params.id);
  if (!e) { res.status(404).json({ error: 'Punch not found.', code: 'PUNCH_NOT_FOUND' }); return; }
  if (e.voided_at) { res.status(409).json({ error: 'This punch was already corrected.', code: 'ALREADY_CORRECTED' }); return; }
  if (!req.isOwner && !assertBranchAccess(req, await personBranch(req, e))) { res.status(403).json({ error: 'You can only correct attendance at your own branch.', code: 'BRANCH_SCOPE' }); return; }
  const { error } = await supabase.from('clock_events').update({ voided_at: nowIso(), voided_by: req.userId ?? null, void_reason: why })
    .eq('id', e.id).eq('business_id', req.businessId).is('voided_at', null);
  if (error) { res.status(503).json({ error: 'The punch could not be removed right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.json({ ok: true, id: e.id });
});

/** GET /punches?person=&date= — one person's punches of one business day, for the correction dialog (voided ones too). */
router.get('/punches', need('attendance.view'), async (req, res) => {
  const date = typeof req.query.date === 'string' ? req.query.date : '';
  if (rangeError(date, date)) { res.status(400).json({ error: 'date must be YYYY-MM-DD.', code: 'BAD_RANGE' }); return; }
  const who = await correctionTarget(req, { person_id: req.query.person, user_id: req.query.user });
  if (!who) { res.status(404).json({ error: 'Person not found.', code: 'PERSON_NOT_FOUND' }); return; }
  if (!rowInBranches(readScope(req), who.branchId, true)) { res.status(403).json({ error: 'You can see your own branch only.', code: 'BRANCH_SCOPE' }); return; }
  const cutoff = await getDayCutoff(req.businessId, who.branchId);
  const { start, end } = businessRangeEAT(date, date, cutoff);
  let q = supabase.from('clock_events').select(PUNCH_COLS).eq('business_id', req.businessId)
    .gte('recorded_at', new Date(Date.parse(start) - 6 * 3_600_000).toISOString()).lte('recorded_at', new Date(Date.parse(end) + MAX_SHIFT_HOURS * 3_600_000).toISOString())
    .order('recorded_at', { ascending: true });
  q = who.personId ? q.eq('person_id', who.personId) : q.eq('staff_id', who.staffId as string);
  const { data, error } = await q;
  if (error) { res.status(503).json({ error: 'Could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.json({ punches: data ?? [] });
});

// ── Devices ────────────────────────────────────────────────────────────────────────────────────────────────────────
const DEVICE_WEB_COLS = 'id, branch_id, name, ip, port, serial, model, firmware, last_pull_at, last_error, last_error_at, clock_drift_s, users_on_device, punches_on_device, poll_mode, created_at';
const cleanIp = (v: unknown) => (typeof v === 'string' && /^[0-9A-Za-z.:-]{1,64}$/.test(v.trim()) ? v.trim() : null);
// 214: how the device is read — branch_server (default, on the shop LAN) or cloud_direct (the cloud over its public IP).
const cleanPollMode = (v: unknown): 'branch_server' | 'cloud_direct' | null =>
  v === undefined || v === null || v === '' || v === 'branch_server' ? 'branch_server' : v === 'cloud_direct' ? 'cloud_direct' : null;

router.get('/devices', need('attendance.devices'), async (req, res) => {
  let q = supabase.from('attendance_devices').select(DEVICE_WEB_COLS + ', comm_key').eq('business_id', req.businessId).is('removed_at', null).order('created_at', { ascending: true });
  q = byBranch(q, readScope(req));
  const { data, error } = await q;
  if (error) { res.status(503).json({ error: 'Could not be read right now.', code: 'ATTENDANCE_BUSY' }); return; }
  const { data: pend } = await supabase.from('attendance_device_actions').select('device_id, status').eq('business_id', req.businessId).in('status', ['pending', 'failed']);
  const count = (id: string, s: string) => ((pend ?? []) as any[]).filter((a) => a.device_id === id && a.status === s).length;
  // the comm key never leaves the cloud for the web — only whether one is set
  res.json({ devices: ((data ?? []) as any[]).map(({ comm_key, ...d }) => ({ ...d, comm_key_set: Number(comm_key) > 0, pending_actions: count(d.id, 'pending'), failed_actions: count(d.id, 'failed') })) });
});

/** A614: a branch has one attendance device — the words when a second is added. */
export const oneDeviceRefusal = (existing: string | null) => ({
  error: `This branch already has its attendance device${existing ? ` (${existing})` : ''}. A branch has one device — remove it first to put another in its place.`,
  code: 'BRANCH_HAS_DEVICE',
});

router.post('/devices', need('attendance.devices'), async (req, res) => {
  const b = req.body ?? {};
  const name = cleanPersonName(b.name), ip = cleanIp(b.ip);
  const port = b.port === undefined || b.port === null || b.port === '' ? 4370 : Number(b.port);
  const key = b.comm_key === undefined || b.comm_key === null || b.comm_key === '' ? 0 : Number(b.comm_key);
  const pollMode = cleanPollMode(b.poll_mode);
  if (!name) { res.status(400).json({ error: 'Give the device a name.', code: 'BAD_NAME' }); return; }
  if (!ip) { res.status(400).json({ error: 'The device\'s address (for example 192.168.1.201) is needed.', code: 'BAD_IP' }); return; }
  if (!Number.isInteger(port) || port < 1 || port > 65535) { res.status(400).json({ error: 'The port is a number from 1 to 65535 (usually 4370).', code: 'BAD_PORT' }); return; }
  if (!Number.isInteger(key) || key < 0 || key > 999999) { res.status(400).json({ error: 'The communication key is a number from 0 to 999999.', code: 'BAD_KEY' }); return; }
  if (!pollMode) { res.status(400).json({ error: 'How the device is read must be "branch_server" or "cloud_direct".', code: 'BAD_POLL_MODE' }); return; }
  const branchId = typeof b.branch_id === 'string' && UUID.test(b.branch_id) ? b.branch_id : null;
  if (!branchId || !assertBranchAccess(req, branchId)) { res.status(403).json({ error: 'Choose one of your branches.', code: 'BRANCH_SCOPE' }); return; }
  const { data: br } = await supabase.from('branches').select('id').eq('id', branchId).eq('business_id', req.businessId).maybeSingle();
  if (!br) { res.status(404).json({ error: 'Branch not found.', code: 'BRANCH_NOT_FOUND' }); return; }
  // A612: a device goes only to a branch that pays for Attendance
  const paying = (req as { attendanceBranches?: string[] | null }).attendanceBranches;
  if (paying && !paying.includes(branchId)) { res.status(403).json({ error: 'This branch does not have Attendance. ZapTill turns it on per branch.', code: 'ATTENDANCE_OFF' }); return; }
  // A614 (owner, 2026-10-30): "we bind an attendance device to a branch and a branch can never have two attendance device".
  // The web is the one place a device is added (the desktop reads its branch's device from here); migration 183's unique
  // index holds it in the database too (a second insert racing this check: 23505, answered the same).
  const { data: has, error: hasErr } = await supabase.from('attendance_devices').select('id, name')
    .eq('business_id', req.businessId).eq('branch_id', branchId).is('removed_at', null).limit(1);
  if (hasErr) { res.status(503).json({ error: 'The device could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  if ((has ?? []).length) { res.status(409).json(oneDeviceRefusal((has as Array<{ name: string }>)[0].name)); return; }
  const { data, error } = await supabase.from('attendance_devices').insert({
    business_id: req.businessId, branch_id: branchId, name, ip, port, comm_key: key, poll_mode: pollMode, created_by: req.userId ?? null,
  }).select(DEVICE_WEB_COLS).single();
  if (error && (error as { code?: string }).code === '23505') { res.status(409).json(oneDeviceRefusal(null)); return; }
  if (error) { res.status(503).json({ error: 'The device could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  // everyone already at the branch goes onto the new device
  const { data: ppl } = await supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', req.businessId).eq('branch_id', branchId).eq('active', true);
  const rows = ((ppl ?? []) as PersonRow[]).map((p) => ({ business_id: req.businessId, branch_id: branchId, device_id: (data as any).id, action: 'write_user',
    person_id: p.id, attendance_no: p.attendance_no, name: p.name, status: 'pending', created_by: req.userId ?? null }));
  if (rows.length) await supabase.from('attendance_device_actions').insert(rows);
  res.status(201).json({ ...(data as any), queued: rows.length });
});

router.patch('/devices/:id', need('attendance.devices'), async (req, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Device not found.', code: 'DEVICE_NOT_FOUND' }); return; }
  const { data: d } = await supabase.from('attendance_devices').select('id, branch_id').eq('id', req.params.id).eq('business_id', req.businessId).is('removed_at', null).maybeSingle();
  if (!d || !assertBranchAccess(req, (d as any).branch_id)) { res.status(404).json({ error: 'Device not found.', code: 'DEVICE_NOT_FOUND' }); return; }
  const b = req.body ?? {};
  const upd: Record<string, unknown> = { updated_at: nowIso() };
  if (b.name !== undefined) { const n = cleanPersonName(b.name); if (!n) { res.status(400).json({ error: 'Give the device a name.', code: 'BAD_NAME' }); return; } upd.name = n; }
  if (b.ip !== undefined) { const ip = cleanIp(b.ip); if (!ip) { res.status(400).json({ error: 'That is not a device address.', code: 'BAD_IP' }); return; } upd.ip = ip; }
  if (b.port !== undefined) { const p = Number(b.port); if (!Number.isInteger(p) || p < 1 || p > 65535) { res.status(400).json({ error: 'The port is a number from 1 to 65535.', code: 'BAD_PORT' }); return; } upd.port = p; }
  if (b.comm_key !== undefined) { const k = Number(b.comm_key); if (!Number.isInteger(k) || k < 0 || k > 999999) { res.status(400).json({ error: 'The communication key is a number from 0 to 999999.', code: 'BAD_KEY' }); return; } upd.comm_key = k; }
  if (b.poll_mode !== undefined) { const m = cleanPollMode(b.poll_mode); if (!m) { res.status(400).json({ error: 'How the device is read must be "branch_server" or "cloud_direct".', code: 'BAD_POLL_MODE' }); return; } upd.poll_mode = m; }
  const { data, error } = await supabase.from('attendance_devices').update(upd).eq('id', (d as any).id).eq('business_id', req.businessId).select(DEVICE_WEB_COLS).single();
  if (error) { res.status(503).json({ error: 'The device could not be saved right now.', code: 'ATTENDANCE_BUSY' }); return; }
  res.json(data);
});

/** DELETE /devices/:id — the device is retired (its punches stay); what was waiting for it is cancelled. */
router.delete('/devices/:id', need('attendance.devices'), async (req, res) => {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'Device not found.', code: 'DEVICE_NOT_FOUND' }); return; }
  const { data: d } = await supabase.from('attendance_devices').select('id, branch_id').eq('id', req.params.id).eq('business_id', req.businessId).is('removed_at', null).maybeSingle();
  if (!d || !assertBranchAccess(req, (d as any).branch_id)) { res.status(404).json({ error: 'Device not found.', code: 'DEVICE_NOT_FOUND' }); return; }
  await supabase.from('attendance_devices').update({ removed_at: nowIso(), updated_at: nowIso() }).eq('id', (d as any).id).eq('business_id', req.businessId);
  await supabase.from('attendance_device_actions').update({ status: 'cancelled', done_at: nowIso() }).eq('device_id', (d as any).id).eq('business_id', req.businessId).eq('status', 'pending');
  res.json({ ok: true });
});

export default router;
