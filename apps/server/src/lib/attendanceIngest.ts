/**
 * attendanceIngest.ts — A599: the device-ingest core, shared by the branch-server HTTP routes (routes/attendance.ts
 * /node/*) and the cloud-direct poller (jobs/attendanceCloudPull.ts).
 *
 * Every device punch reaches the cloud through ONE of two readers — the branch server over the LAN, or the cloud over
 * the internet (poll_mode 'cloud_direct', migration 214) — and both land here, so the matching, dedupe, device-state and
 * device-action rules are written once. Pulling the device (the ZKTeco wire) is zkteco.ts; the rules are attendanceRules.ts
 * and attendanceStore.ts. Nothing here reaches for Express req/res — the callers own the HTTP surface.
 *
 *   ingestPunches       device punches → clock_events (idempotent on the unique device punch key); numbers matched to
 *                       people only where the slot on THIS device is theirs (a device's own pre-ZapTill people stay "Not
 *                       matched"); updates the device's last pull. Needs the device's serial (the caller checks first).
 *   ingestDeviceState   the device's identity, health and user list → attendance_devices + attendance_device_users; the
 *                       diff of who-should-be-there vs who-is → write/delete actions. Refuses a serial another device has
 *                       or a swapped serial (ok:false, 409).
 *   applyActionResult   one device action's outcome → status/attempts (failed after ACTION_MAX_TRIES); on a done
 *                       write_user, the punches that arrived from that slot while the write waited become the person's.
 *
 * A supabase failure throws IngestBusy — the route maps it to 503 ATTENDANCE_BUSY; the poller logs and moves on.
 */
import { randomUUID } from 'crypto';
import { supabase } from './supabase';
import { cleanIncomingPunch, cleanAttendanceNo, deviceDiff, deviceName, type DeviceUser, type IncomingPunch } from './attendanceRules';
import { deviceClaims, type PersonRow } from './attendanceStore';

export const ACTION_MAX_TRIES = 5;
const PERSON_COLS = 'id, business_id, branch_id, user_id, name, attendance_no, active';
const nowIso = () => new Date().toISOString();

/** A transient store failure — the caller should answer 503 / try again, never drop the data. */
export class IngestBusy extends Error {
  readonly code = 'ATTENDANCE_BUSY';
  constructor(message = 'Attendance could not be stored right now - try again.') { super(message); this.name = 'IngestBusy'; }
}

/** The least a device row must carry for ingest (the branch, and the serial the punches are filed under). */
export interface IngestDevice { id: string; branch_id: string; serial: string | null; name?: string | null }

export interface PunchResult { accepted: number; duplicates: number; unmatched: number; refused: Array<{ index: number; error: string }> }

/**
 * Store a batch of device punches (≤ the caller's limit). The device's serial must already be known (the caller checks:
 * a punch is filed under the serial, so it must exist first). Idempotent: the unique (business, serial, device user, time)
 * means a resend is a duplicate, never a second row.
 */
export async function ingestPunches(businessId: string, dev: IngestDevice, list: unknown[]): Promise<PunchResult> {
  const refused: Array<{ index: number; error: string }> = [];
  const clean: IncomingPunch[] = [];
  list.forEach((raw, index) => {
    const c = cleanIncomingPunch(raw);
    if ('error' in c) refused.push({ index, error: c.error }); else clean.push(c);
  });
  // the numbers → people (one read); a number nobody has is kept with its number ("Not matched")
  const nos = [...new Set(clean.map((c) => cleanAttendanceNo(c.device_user_id)).filter((n): n is number => n !== null))];
  const byNo = new Map<number, PersonRow>();
  if (nos.length) {
    const { data, error } = await supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', businessId).in('attendance_no', nos);
    if (error) throw new IngestBusy();
    for (const p of (data ?? []) as PersonRow[]) byNo.set(p.attendance_no, p);
  }
  // …and only where the slot on THIS device is theirs (written or linked by this system). A device's own people from
  // before ZapTill share numbers with ours (a real K40: 138 people from 1) — their punches stay "Not matched".
  let claims = new Map<number, string | null>();
  if (byNo.size) {
    try { claims = (await deviceClaims(businessId, [dev.id], [...byNo.keys()])).get(dev.id) ?? claims; }
    catch { throw new IngestBusy(); }
  }
  // one row per key (a batch may carry the same punch twice)
  const seen = new Set<string>();
  const rows: any[] = [];
  for (const c of clean) {
    const k = `${c.device_user_id}|${c.at}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const no = cleanAttendanceNo(c.device_user_id);
    const cand = no !== null ? byNo.get(no) : undefined;
    const person = cand && claims.get(no!) === cand.id ? cand : undefined;
    rows.push({
      id: randomUUID(),   // the dedupe is the unique (business, serial, device user, time), never the id
      business_id: businessId, branch_id: dev.branch_id, staff_id: person?.user_id ?? null, person_id: person?.id ?? null,
      event_type: 'punch', recorded_at: c.at, source: 'device', device_id: dev.id, device_serial: dev.serial,
      device_user_id: c.device_user_id, attendance_no: no, raw_status: c.status, raw_punch: c.punch,
    });
  }
  let accepted = 0;
  if (rows.length) {
    const { data, error } = await supabase.from('clock_events')
      .upsert(rows, { onConflict: 'business_id,device_serial,device_user_id,recorded_at', ignoreDuplicates: true })
      .select('id, person_id');
    if (error) { console.warn(`[attendance] punches: ${error.message}`); throw new IngestBusy(); }
    accepted = (data ?? []).length;
  }
  await supabase.from('attendance_devices').update({ last_pull_at: nowIso(), updated_at: nowIso() }).eq('id', dev.id).eq('business_id', businessId);
  return { accepted, duplicates: clean.length - accepted, unmatched: rows.filter((r) => !r.person_id).length, refused };
}

/** Either the counts, or a `conflict` the caller must relay (serial taken / swapped) — `'conflict' in r` narrows it. */
export type StateResult = { queued: number; clashes: number } | { conflict: { status: number; code: string; error: string } };

/**
 * The device's identity, health and (optionally) its user list. Returns ok:false with a 409 when the serial belongs to
 * another of the business's devices, or the device was swapped (a different serial from the one set up here) — the caller
 * must not then send its punches (they would be filed under the wrong device).
 */
export async function ingestDeviceState(businessId: string, dev: IngestDevice, body: Record<string, unknown>): Promise<StateResult> {
  const b = body ?? {};
  const text = (v: unknown, max = 64) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const int = (v: unknown) => (Number.isInteger(v) && Math.abs(v as number) < 1e9 ? (v as number) : undefined);
  const upd: Record<string, unknown> = { updated_at: nowIso() };
  const serial = text(b.serial);
  if (serial) {
    // a serial another of the business's devices already has is refused (two rows must never share a dedupe key)
    const { data: twin } = await supabase.from('attendance_devices').select('id').eq('business_id', businessId).eq('serial', serial).is('removed_at', null).neq('id', dev.id).maybeSingle();
    if (twin) return { conflict: { status: 409, code: 'SERIAL_TAKEN', error: 'Another attendance device of this business has that serial number.' } };
    if (dev.serial && dev.serial !== serial) return { conflict: { status: 409, code: 'SERIAL_CHANGED', error: 'This is a different device from the one set up here - set it up again on the web.' } };
    upd.serial = serial;
  }
  for (const k of ['model', 'firmware'] as const) { const v = text(b[k]); if (v) upd[k] = v; }
  for (const k of ['clock_drift_s', 'users_on_device', 'punches_on_device'] as const) { const v = int(b[k]); if (v !== undefined) upd[k] = v; }
  if (typeof b.error === 'string' && b.error.trim()) { upd.last_error = b.error.trim().slice(0, 300); upd.last_error_at = nowIso(); }
  else if (b.error === null) upd.last_error = null;
  if (typeof b.pulled_at === 'string' && Number.isFinite(Date.parse(b.pulled_at as string))) upd.last_pull_at = new Date(b.pulled_at as string).toISOString();
  const { error } = await supabase.from('attendance_devices').update(upd).eq('id', dev.id).eq('business_id', businessId);
  if (error) throw new IngestBusy('The device could not be updated right now.');

  let queued = 0, clashes = 0;
  if (Array.isArray(b.users)) {
    const users: DeviceUser[] = (b.users as any[]).slice(0, 5000).map((u) => ({
      device_user_id: typeof u?.device_user_id === 'number' ? String(u.device_user_id) : String(u?.device_user_id ?? u?.user_id ?? '').trim(),
      name: typeof u?.name === 'string' ? u.name.slice(0, 60) : null,
      privilege: Number.isInteger(u?.privilege) ? u.privilege : 0,
      uid: Number.isInteger(u?.uid) ? u.uid : null,
    })).filter((u) => /^[0-9A-Za-z]{1,9}$/.test(u.device_user_id));
    await supabase.from('attendance_device_users').delete().eq('device_id', dev.id).eq('business_id', businessId);
    if (users.length) {
      const { error: e2 } = await supabase.from('attendance_device_users').insert(users.map((u) => ({
        business_id: businessId, device_id: dev.id, device_user_id: u.device_user_id, device_uid: u.uid, name: u.name, privilege: u.privilege ?? 0, seen_at: nowIso(),
      })));
      if (e2) console.warn(`[attendance] device users: ${e2.message}`);
    }
    // what the device should hold against what it holds → actions (not already pending)
    const { data: ppl } = await supabase.from('attendance_people').select(PERSON_COLS).eq('business_id', businessId);
    const all = (ppl ?? []) as PersonRow[];
    // A628 roaming: a person belongs to the business, not a device. This reconcile auto-enrols only the device branch's
    // own (home) people — a person who roams to another branch is enrolled there on demand (POST /people/:id/enroll).
    // It NEVER removes anyone for being "from" another branch: `retired` is only the people who have LEFT (deactivated),
    // so a roaming person's slot (and their fingerprint on it) is never auto-kicked. Removal on leaving is business-wide
    // because `all` is business-wide — the person's number is retired from every branch's device at its next poll.
    const want = all.filter((p) => p.active && p.branch_id === dev.branch_id).map((p) => ({ attendance_no: p.attendance_no, name: p.name, id: p.id }));
    const retired = all.filter((p) => !p.active).map((p) => p.attendance_no);
    const claims = (await deviceClaims(businessId, [dev.id])).get(dev.id) ?? new Map();
    const diff = deviceDiff(want, users, retired, claims);
    clashes = diff.clashes.length;
    // an automatic write queued while the slot looked free, which now holds someone else: cancelled (never run over them)
    const clashNos = diff.clashes.map((c) => c.attendance_no);
    if (clashNos.length) {
      await supabase.from('attendance_device_actions').update({ status: 'cancelled', done_at: nowIso(), last_error: 'that number on the device is someone else' })
        .eq('business_id', businessId).eq('device_id', dev.id).eq('status', 'pending').eq('action', 'write_user').eq('overwrite', false).in('attendance_no', clashNos);
    }
    const { data: pend } = await supabase.from('attendance_device_actions').select('attendance_no, action').eq('business_id', businessId).eq('device_id', dev.id).eq('status', 'pending');
    const pending = new Set(((pend ?? []) as any[]).map((a) => `${a.action}|${a.attendance_no}`));
    const rows = [
      ...diff.write.filter((p) => !pending.has(`write_user|${p.attendance_no}`)).map((p) => ({ action: 'write_user', attendance_no: p.attendance_no, name: deviceName(p.name), person_id: p.id ?? null,
        overwrite: p.id !== undefined && (claims.get(p.attendance_no) ?? null) === p.id })),
      ...diff.remove.filter((n) => !pending.has(`delete_user|${n}`)).map((n) => { const who = all.find((p) => p.attendance_no === n);
        return { action: 'delete_user', attendance_no: n, name: who ? deviceName(who.name) : null, person_id: who?.id ?? null, overwrite: false }; }),
    ].map((r) => ({ ...r, business_id: businessId, branch_id: dev.branch_id, device_id: dev.id, status: 'pending' }));
    if (rows.length) {
      const { error: e3 } = await supabase.from('attendance_device_actions').insert(rows);
      if (!e3) queued = rows.length;
    }
  }
  return { queued, clashes };
}

/** One device action the reader carried out (or 'done' already elsewhere). Needs its id, attempts and, for a write, the person. */
export interface ActionRow { id: string; attempts: number | null; action: string; device_id: string; attendance_no: number; person_id: string | null; created_at: string | null }

/**
 * Record a device action's outcome: done, or failed after ACTION_MAX_TRIES (otherwise it stays pending for the next run).
 * On a done write_user the slot is theirs now, so the punches from that slot since the write was queued become the person's
 * (a lost outcome is repeated next run — writing the same user twice is harmless).
 */
export async function applyActionResult(businessId: string, a: ActionRow, ok: boolean, error?: string): Promise<{ status: string }> {
  const attempts = (a.attempts ?? 0) + 1;
  const status = ok ? 'done' : attempts >= ACTION_MAX_TRIES ? 'failed' : 'pending';
  const lastError = ok ? null : String(error ?? 'failed').slice(0, 300);
  await supabase.from('attendance_device_actions').update({ status, attempts, last_error: lastError, done_at: status === 'pending' ? null : nowIso() })
    .eq('id', a.id).eq('business_id', businessId);
  if (ok && a.action === 'write_user' && a.person_id) {
    const { data: p } = await supabase.from('attendance_people').select('id, user_id').eq('id', a.person_id).eq('business_id', businessId).maybeSingle();
    if (p) {
      let q = supabase.from('clock_events').update({ person_id: (p as any).id, staff_id: (p as any).user_id ?? null })
        .eq('business_id', businessId).eq('source', 'device').eq('device_id', a.device_id).eq('attendance_no', a.attendance_no).is('person_id', null);
      if (a.created_at) q = q.gte('recorded_at', a.created_at);
      await q;
    }
  }
  return { status };
}
