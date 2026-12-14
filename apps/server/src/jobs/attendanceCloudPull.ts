/**
 * attendanceCloudPull.ts — 214 (A599): the CLOUD reads cloud_direct attendance devices directly over the internet.
 *
 * The branch server on the shop LAN stays the PRIMARY reader (routes/attendance.ts /node/*). This job is the SECOND,
 * optional reader: a business may mark a device poll_mode='cloud_direct' (migration 214) when it would rather the cloud
 * reach the device at its public address than run a branch server. Every ~3 minutes this connects to each cloud_direct
 * device over TCP, reads it, and lands everything through the SAME ingest as the branch server (lib/attendanceIngest.ts),
 * so matching, dedupe, device state and device actions behave identically whoever did the reading.
 *
 * One device's turn (full parity with the branch server — it reads AND writes):
 *   0. only a branch that still pays for Attendance (A624) — a lapsed branch is left untouched.
 *   1. connect; serial, model, firmware, clock drift; users; record count; the punches only when the count moved.
 *   2. ingestDeviceState — identity, health, user list; the write/delete actions the device needs are queued.
 *   3. the pending actions, run on the device (enrol / remove a user), each recorded with applyActionResult.
 *   4. the new punches (idempotent on the cloud; a resend is a duplicate).
 *   Any failure for one device is caught, recorded on the device row (last_error), and the next device still runs.
 *
 * The ZKTeco wire is lib/zkteco.ts (a synced copy of the desktop's verified client). Gated by BACKGROUND_JOBS like every
 * other job (index.ts). The device-action guards below mirror the branch server's (apps/desktop/src/main/attendanceSync.ts
 * runAction) — keep them in step: a device admin's slot is never written or deleted, and a stranger's slot is never run over.
 */
import cron from 'node-cron';
import { meterJob } from '../lib/supabaseMeter';
import { supabase } from '../lib/supabase';
import { cloudFactsFor } from '../lib/cloudPlan';
import { featureBranches } from '../lib/branchBilling';
import { ingestPunches, ingestDeviceState, applyActionResult, type ActionRow } from '../lib/attendanceIngest';
import { ZkClient, ZkError, wallToDate, type ZkOptions, type ZkUser, type ZkPunch } from '../lib/zkteco';

const UTC_OFFSET_MINUTES = 180;    // Kenya UTC+3, no DST — the same fixed offset /node/config hands the branch server
const DEVICE_TIMEOUT_MS = 5_000;   // one device request
const DEVICE_BUDGET_MS = 120_000;  // a whole device's turn
const PUNCH_BATCH = 500;

export function startAttendanceCloudPullJob(): void {
  const schedule = process.env.ATTENDANCE_CLOUD_PULL_CRON ?? '*/3 * * * *';
  cron.schedule(schedule, meterJob('attendanceCloudPull', async () => {
    try { await runAttendanceCloudPull(); } catch (e: any) { console.error('[attCloud] pass failed:', e?.message ?? e); }
  }), { timezone: 'UTC' });
  console.log(`[attCloud] Scheduled: ${schedule} (cloud-direct attendance devices read over the internet)`);
}

interface CloudDevice { id: string; business_id: string; branch_id: string; name: string; ip: string; port: number; comm_key: number; serial: string | null; punches_on_device: number | null }
interface PendingAction extends ActionRow { name: string | null; overwrite: boolean }

export interface CloudPullSummary { devices: number; ok: number; sent: number; actions: number; skipped: number; errors: number }

/** One pass over every cloud_direct device. `nowMs` is injectable for tests. */
export async function runAttendanceCloudPull(nowMs: () => number = Date.now): Promise<CloudPullSummary> {
  const out: CloudPullSummary = { devices: 0, ok: 0, sent: 0, actions: 0, skipped: 0, errors: 0 };
  const { data, error } = await supabase.from('attendance_devices')
    .select('id, business_id, branch_id, name, ip, port, comm_key, serial, punches_on_device')
    .eq('poll_mode', 'cloud_direct').is('removed_at', null);
  if (error) { console.warn('[attCloud] device list:', error.message); return out; }
  const devices = (data ?? []) as CloudDevice[];
  if (!devices.length) return out;

  // A624: only the branches that still pay for Attendance (the facts cached per business within the pass)
  const paysCache = new Map<string, string[] | null>();
  const paying = async (businessId: string): Promise<string[] | null> => {
    if (!paysCache.has(businessId)) paysCache.set(businessId, featureBranches(await cloudFactsFor(businessId).catch(() => null), 'attendance'));
    return paysCache.get(businessId) ?? null;
  };

  for (const dev of devices) {
    out.devices++;
    try {
      const pay = await paying(dev.business_id);
      if (pay && !pay.includes(dev.branch_id)) { out.skipped++; continue; }   // the branch no longer pays — left as-is
      const r = await pullOne(dev, nowMs);
      out.sent += r.sent; out.actions += r.actions;
      if (r.ok) out.ok++; else out.errors++;
    } catch (e: any) {
      out.errors++;
      await markError(dev, shortError(e, dev), nowMs).catch(() => undefined);
    }
  }
  if (out.sent || out.actions || out.errors) {
    console.log(`[attCloud] ${out.devices} device(s): ${out.ok} ok, ${out.sent} punch(es), ${out.actions} device change(s), ${out.skipped} skipped, ${out.errors} with a problem`);
  }
  return out;
}

/** Connect to one device, read it, and land state + actions + punches. Throws only when nothing could be recorded. */
async function pullOne(dev: CloudDevice, nowMs: () => number): Promise<{ ok: boolean; sent: number; actions: number }> {
  const opts: ZkOptions = { host: dev.ip, port: dev.port, commKey: dev.comm_key, timeoutMs: DEVICE_TIMEOUT_MS, utcOffsetMinutes: UTC_OFFSET_MINUTES };
  const zk = new ZkClient(opts);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; zk.destroy(); }, DEVICE_BUDGET_MS);
  try {
    await zk.connect();
    const serial = (await zk.getSerialNumber()).trim();
    if (!serial) throw new ZkError('PROTOCOL', 'the device did not give its serial number');
    const firmware = await zk.getFirmwareVersion().catch(() => '');
    const model = await zk.readOption('~DeviceName').catch(() => '');
    const wall = await zk.getTime();
    const drift = Math.round((wallToDate(wall, UTC_OFFSET_MINUTES).getTime() - nowMs()) / 1000);
    const users = await zk.readUsers();
    const sizes = await zk.getFreeSizes();
    // the punches only when the device's count moved since the last pass (same serial) — a read holds the device a moment
    const same = dev.serial === serial && dev.punches_on_device === sizes.records;
    const punches = same ? null : await zk.readAttendance();
    const records = punches ? punches.length : sizes.records;

    // 1. state — identity, health, the user list; the write/delete actions the device needs are queued
    const state = await ingestDeviceState(dev.business_id, dev, {
      serial, model: model || undefined, firmware: firmware || undefined, clock_drift_s: drift, error: null,
      users_on_device: users.length, punches_on_device: records, pulled_at: new Date(nowMs()).toISOString(),
      users: users.map((u) => ({ device_user_id: u.userId, name: u.name, privilege: u.privilege, uid: u.uid })),
    });
    if ('conflict' in state) { await markError(dev, state.conflict.error, nowMs); return { ok: false, sent: 0, actions: 0 }; }

    // 2. the actions waiting for this device — full parity: enrol / remove staff ON the device over the internet
    let actions = 0;
    const { data: pend } = await supabase.from('attendance_device_actions')
      .select('id, action, attendance_no, name, overwrite, person_id, created_at, attempts')
      .eq('business_id', dev.business_id).eq('device_id', dev.id).eq('status', 'pending').order('created_at', { ascending: true }).limit(200);
    for (const a of (pend ?? []) as PendingAction[]) {
      const res = await runDeviceAction(zk, a, users);
      await applyActionResult(dev.business_id, a, res.ok, res.error);
      actions++;
    }

    // 3. the new punches (idempotent — a resend is a duplicate, never a second row)
    const sent = punches ? await sendPunches(dev, serial, punches) : 0;
    return { ok: true, sent, actions };
  } catch (e) {
    if (timedOut) throw new ZkError('TIMEOUT', `the device took longer than ${Math.round(DEVICE_BUDGET_MS / 1000)} s`);
    throw e;
  } finally {
    clearTimeout(timer);
    await zk.disconnect().catch(() => undefined);
  }
}

/** New punches from the device's log, batched. Sends only from the last count sent (idempotent covers any mismatch). */
async function sendPunches(dev: CloudDevice, serial: string, punches: ZkPunch[]): Promise<number> {
  const at = punches.map((p) => wallToDate(p.wall, UTC_OFFSET_MINUTES).toISOString());
  const start = (dev.serial === serial && typeof dev.punches_on_device === 'number' && dev.punches_on_device >= 0 && dev.punches_on_device <= punches.length)
    ? dev.punches_on_device : 0;
  const ingestDev = { id: dev.id, branch_id: dev.branch_id, serial, name: dev.name };
  let sent = 0;
  for (let i = start; i < punches.length; i += PUNCH_BATCH) {
    const end = Math.min(i + PUNCH_BATCH, punches.length);
    const batch = punches.slice(i, end).map((p, k) => ({ device_user_id: p.userId, at: at[i + k], status: p.status, punch: p.punch, uid: p.uid }));
    const r = await ingestPunches(dev.business_id, ingestDev, batch);
    sent += r.accepted;
  }
  return sent;
}

/**
 * One waiting action on the device. Never throws (a dropped connection is reported as the action's error). Mirrors the
 * branch server's runAction (apps/desktop/src/main/attendanceSync.ts): always a normal user (privilege 0); a device admin's
 * slot is never written or deleted; a slot someone else holds is written only when the cloud says it may be (overwrite); a
 * delete removes only the user still carrying that name.
 */
async function runDeviceAction(zk: ZkClient, a: PendingAction, users: ZkUser[]): Promise<{ ok: boolean; error?: string }> {
  try {
    if (a.attendance_no === null || a.attendance_no < 1) return { ok: false, error: 'the action has no device number' };
    const userId = String(a.attendance_no);
    const held = users.find((x) => x.userId === userId);
    const name = (a.name ?? '').trim();
    if (a.action === 'write_user') {
      if (held && held.privilege !== 0) return { ok: false, error: `number ${userId} on the device is a device admin - never written from here` };
      if (held && !a.overwrite && held.name !== name) return { ok: false, error: `number ${userId} on the device is someone else (${held.name || 'no name'})`.slice(0, 120) };
      await zk.writeUser({ userId, name, privilege: 0 });
      return { ok: true };
    }
    if (a.action === 'delete_user') {
      if (!held) return { ok: true };   // not on the device: already as asked
      if (a.name && held.name !== a.name) return { ok: true };   // someone else holds the number now — left alone
      await zk.deleteUser(held.uid);
      return { ok: true };
    }
    return { ok: false, error: `unknown action ${a.action}`.slice(0, 100) };
  } catch (e) {
    return { ok: false, error: shortError(e) };
  }
}

async function markError(dev: CloudDevice, msg: string, nowMs: () => number): Promise<void> {
  const iso = new Date(nowMs()).toISOString();
  await supabase.from('attendance_devices').update({ last_error: msg.slice(0, 300), last_error_at: iso, updated_at: iso })
    .eq('id', dev.id).eq('business_id', dev.business_id);
}

/** A short, plain reason for the device row. Never the comm key (zkteco.ts never puts it in an error). */
function shortError(e: unknown, dev?: { ip: string; port: number }): string {
  const where = dev ? `${dev.ip}:${dev.port}` : 'the device';
  if (e instanceof ZkError) {
    switch (e.code) {
      case 'TIMEOUT': return `No answer from the device at ${where} - check it is on and reachable over the internet (port ${dev?.port ?? 4370} open).`;
      case 'REFUSED': return `The device at ${where} refused the connection - check the address, the port, and that it is open to the internet.`;
      case 'UNAUTH': return 'The device asks for a different comm key - check the comm key on the web portal and on the device.';
      case 'CLOSED': return `The device at ${where} closed the connection (${e.message}).`.slice(0, 200);
      case 'FORBIDDEN': return e.message.slice(0, 200);
      default: return `The device at ${where} answered something unexpected (${e.message}).`.slice(0, 200);
    }
  }
  return String((e as any)?.message ?? e).slice(0, 200);
}
