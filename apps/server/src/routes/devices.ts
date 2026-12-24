/**
 * devices.ts — Device registration management
 *
 * Routes:
 *   GET    /api/devices               — list pending/approved/rejected devices for business
 *   PATCH  /api/devices/:id/approve   — owner approves a device
 *   PATCH  /api/devices/:id/reject    — owner rejects a device
 *   DELETE /api/devices/:id           — owner revokes an approved device
 *
 * The actual device registration check lives in auth.ts (pos-login / verify-pin),
 * which inserts 'pending' rows and returns DEVICE_NOT_REGISTERED when blocked.
 */

import { safeRouter } from '../middleware/asyncHandler';
import { sendError } from '../lib/sendError';
import { requireAuth } from '../middleware/auth';
import { requirePermission, assertBranchAccess, inBranchSet } from '../middleware/rbac';
import { worksAtBranch } from '../lib/branchAccess';   // A494
import { isNodeRole } from '../lib/deviceRegistry';
import { ROLE_HANDOVER_WINDOW_MINUTES, readServingStatus, readBranchServerFingerprint, claimBranchNodeSecret } from '../lib/deviceRole';
import { supabase }    from '../lib/supabase';
import { businessLanguages, businessLanguage, wordsIn } from '../lib/noticeLanguage';   // multilingual phase 5
import { NOTICE_IN_APP_WORDS } from '@zaptill/core/words/server/notices/inApp';
import { REQUIRED_DESKTOP_SCHEMA } from '../lib/desktopSchema';

const router = safeRouter();
router.use(requireAuth);

/**
 * A494: may this caller act on (or see) this device? The owner: any of the business's. Anyone else: a till bound to their
 * branch (assertBranchAccess), or a browser with no branch whose person works at their branch (lib/branchAccess.ts —
 * the cashier asking their manager to approve their browser). Anything else is another branch's.
 */
async function deviceInReach(req: any, device: { branch_id?: string | null; user_id?: string | null }): Promise<boolean> {
  if (device.branch_id && req.pausedBranches?.has(device.branch_id)) return false;   // A612: a paused branch's POS — nobody's
  if (req.isOwner) return true;
  // A550: a partner of every branch reaches a till of any of their branches (assertBranchAccess), and a browser of anyone.
  if (req.allBranches) return device.branch_id ? assertBranchAccess(req, device.branch_id) : true;
  if (device.branch_id) return assertBranchAccess(req, device.branch_id);
  if (!device.user_id || !req.branchId) return false;
  const { data: ub, error } = await supabase.from('user_branches').select('branch_id').eq('user_id', device.user_id);
  if (error) throw new Error(`device's person: ${error.message}`);
  // A582: a partner's "All my branches" — a browser whose person works at one of their branches
  if (inBranchSet(req)) return (req.branchSet as string[]).some((b) => worksAtBranch((ub ?? []) as Array<{ branch_id: string | null }>, b));
  return worksAtBranch((ub ?? []) as Array<{ branch_id: string | null }>, req.branchId);
}
const NOT_IN_REACH = { error: 'That device is at another branch.', code: 'OTHER_BRANCH' } as const;

// ── GET /api/devices ──────────────────────────────────────────────────────────
// Returns all devices for the business, with staff name resolved.
// Query: ?status=pending|approved|rejected  (omit for all)

// A494: devices.approve (it listed every device of the business, with names and e-mails, to anyone signed in); a
// non-owner sees their branch's (deviceInReach).
// A595 (docs/PERMISSIONS-AUDIT.md F19): seeing the POS devices, and retiring / removing / handing one over, are their own
// parts of devices.approve (devices.view, devices.retire — migration 176 gave both to every holder).
router.get('/', requirePermission('devices.view'), async (req, res) => {
  const { status } = req.query;

  let q = supabase
    .from('user_devices')
    .select(`
      id, fingerprint, device_label, ip_address, status,
      requested_at, reviewed_at, last_seen_at, app_version,
      schema_version, last_sync_at, device_id,
      branch_id, device_role, terminal_code, created_at,
      user_id,
      users!user_devices_user_id_fkey ( id, name, email,
        roles ( name )
      )
    `)
    .eq('business_id', req.businessId)
    .order('requested_at', { ascending: false });

  if (status && ['pending', 'approved', 'rejected'].includes(status as string)) {
    q = q.eq('status', status as string);
  }

  const { data, error } = await q;
  if (error) { sendError(res, error); return; }

  // A71: resolve branch names in one round-trip so the owner sees WHERE a device
  // is bound. Not embedded via PostgREST because user_devices has two FKs to
  // branches (branch_id + previous_branch_id, migration 52) — that's ambiguous.
  const rows: any[] = [];
  for (const d of (data ?? []) as any[]) if (await deviceInReach(req, d)) rows.push(d);
  const branchIds = [...new Set(rows.map((d: any) => d.branch_id).filter(Boolean))];
  let branchName: Record<string, string> = {};
  if (branchIds.length) {
    const { data: br } = await supabase.from('branches').select('id, name').in('id', branchIds);
    branchName = Object.fromEntries((br ?? []).map((b: any) => [b.id, b.name]));
  }

  res.json(rows.map((d: any) => ({
    ...d,
    branch_name: d.branch_id ? (branchName[d.branch_id] ?? null) : null,
  })));
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/devices/fleet
//
// Health of every approved terminal: which build, which schema, and — the number
// that actually matters — when it last synced.
//
// Separate from GET / because they answer different questions. That list is "who
// is allowed to sign in", an access-control view sorted by request date. This is
// "is every till healthy right now", and it needs the stale ones first.
//
// WHY last_sync_at MATTERS MORE THAN last_seen_at
//   last_seen_at is written at SIGN-IN. A till that signed in at 07:00 and has
//   silently failed to sync since 07:05 — network unplugged, or its queue wedged
//   on a rejected row — looks perfectly healthy by last_seen_at alone, and the
//   first sign of trouble is the day's takings coming up short in the cloud.
//
// The server states the facts and computes nothing subjective beyond staleness in
// hours; whether "behind" is acceptable is a judgement for whoever reads it.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/fleet', requirePermission('devices.view'), async (req, res) => {   // A595
  // A184 Tier 3 — by default the fleet is LIVE terminals only (retired ones drop
  // out of the health view and the not-syncing count). ?retired=1 shows the archive.
  const showRetired = String(req.query.retired ?? '') === '1';
  let query = supabase
    .from('user_devices')
    .select(`
      id, device_label, device_id, status, app_version, schema_version,
      last_seen_at, last_sync_at,
      terminal_code, device_role, branch_id, mac_address, retired_at, retired_by,
      disabled_at, away_state, away_since, away_last_at, away_seen,
      role_conflict_at, role_conflict_with, role_confirmed_at, role_change_allowed_until, device_secret_hash,
      users!user_devices_user_id_fkey ( name )
    `)
    .eq('business_id', req.businessId)
    .eq('status', 'approved');
  query = showRetired ? query.not('retired_at', 'is', null) : query.is('retired_at', null);
  const { data, error } = await query;

  if (error) { sendError(res, error); return; }
  // A582: a partner sees the tills of their branches only (every device of the business was listed to any key holder)
  const shown: any[] = [];
  for (const d of (data ?? []) as any[]) {
    if (d.branch_id && req.pausedBranches?.has(d.branch_id)) continue;   // A612: a paused branch's POS — nobody's
    if (!req.webPartner || await deviceInReach(req, d)) shown.push(d);
  }

  // A184 Tier 1 — resolve branch names. user_devices has two FKs to branches
  // (branch_id + previous_branch_id), so PostgREST can't embed one unambiguously;
  // a lookup map is simpler and safe.
  const branchIds = [...new Set(shown.map((d: any) => d.branch_id).filter(Boolean))];
  const branchMap: Record<string, string> = {};
  if (branchIds.length) {
    const { data: branches } = await supabase
      .from('branches').select('id, name').in('id', branchIds);
    (branches ?? []).forEach((b: any) => { branchMap[b.id] = b.name; });
  }

  // A184 Tier 2 — active session: the OPEN shift on each till (if any) and the
  // cashier who opened it. Scoped to this business's own devices by device_id.
  const deviceIds = [...new Set(shown.map((d: any) => d.device_id).filter(Boolean))];
  const shiftByDevice: Record<string, { cashier: string | null; openedAt: string | null }> = {};
  if (deviceIds.length) {
    const { data: openShifts } = await supabase
      .from('shifts')
      .select('device_id, cashier_id, opened_at')
      .in('device_id', deviceIds)
      .eq('status', 'open');
    const cashierIds = [...new Set((openShifts ?? []).map((s: any) => s.cashier_id).filter(Boolean))];
    const cashierMap: Record<string, string> = {};
    if (cashierIds.length) {
      const { data: cashiers } = await supabase
        .from('users').select('id, name').in('id', cashierIds);
      (cashiers ?? []).forEach((u: any) => { cashierMap[u.id] = u.name; });
    }
    (openShifts ?? []).forEach((s: any) => {
      // If a device somehow has two open shifts, the most recently opened wins.
      const prev = shiftByDevice[s.device_id];
      if (!prev || (s.opened_at ?? '') > (prev.openedAt ?? '')) {
        shiftByDevice[s.device_id] = { cashier: cashierMap[s.cashier_id] ?? null, openedAt: s.opened_at ?? null };
      }
    });
  }

  const now = Date.now();
  const hoursSince = (iso: string | null) =>
    iso ? Math.floor((now - new Date(iso).getTime()) / 3_600_000) : null;

  const fleet = shown.map((d: any) => ({
    id: d.id,
    deviceId: d.device_id ?? null,
    label: d.device_label ?? null,
    user: d.users?.name ?? null,
    appVersion: d.app_version ?? null,
    schemaVersion: d.schema_version ?? null,
    lastSeenAt: d.last_seen_at ?? null,
    lastSyncAt: d.last_sync_at ?? null,
    hoursSinceSync: hoursSince(d.last_sync_at ?? null),
    hoursSinceSeen: hoursSince(d.last_seen_at ?? null),
    // A184 Tier 1 — identity, so two rows for the same physical shop are tellable
    // apart (and a reinstalled duplicate is visible by its MAC).
    terminalCode: d.terminal_code ?? null,
    role:         d.device_role ?? null,
    branchName:   d.branch_id ? (branchMap[d.branch_id] ?? null) : null,
    mac:          d.mac_address ?? null,
    // A184 Tier 2 — who is on shift right now (null = no open shift).
    activeShift:  (d.device_id && shiftByDevice[d.device_id]) ? shiftByDevice[d.device_id] : null,
    // A184 Tier 3 — when this terminal was retired (null = live).
    retiredAt:    d.retired_at ?? null,
    // A22 — split-brain: this serving device's claim conflicts with another node
    // on the same branch (recorded by confirmServingRole / migration 74). Surfaced
    // here so the owner SEES two servers on one branch instead of it only hitting
    // the server console.
    servingConflict: !!d.role_conflict_at,
    conflictAt:      d.role_conflict_at ?? null,
    // SCOPE-SERVER-HANDOVER Slice D: which serving device the cloud CONFIRMS as this branch's server
    // (roleConfirmedAt set), and whether a handover window the owner opened is still running — so the
    // Fleet page can mark the server, offer "Hand over", and show the open window and its expiry.
    roleConfirmedAt: d.role_confirmed_at ?? null,
    handoverUntil:   d.role_change_allowed_until ?? null,
    // A477: a till with no device secret cannot sign itself back in if its session is ever refused (it is handed one on
    // its next renewal). Only whether it has one — never the hash.
    noDeviceSecret:  !!d.device_id && !d.device_secret_hash,
    // Branch-server bind (migration 192): the owner kill-switch and the tablet's last branch-server presence report.
    disabled:   !!d.disabled_at,
    disabledAt: d.disabled_at ?? null,
    awayState:  d.away_state ?? null,   // null | 'home' | 'away_no_server' | 'away_foreign'
    awaySince:  d.away_since ?? null,
    awayLastAt: d.away_last_at ?? null,
    awaySeen:   d.away_seen ?? null,
  }));

  // Never-synced sorts first, then longest-silent. The device needing attention
  // should not be somewhere in the middle of an alphabetical list.
  fleet.sort((a, b) => {
    if (a.hoursSinceSync === null && b.hoursSinceSync !== null) return -1;
    if (b.hoursSinceSync === null && a.hoursSinceSync !== null) return 1;
    return (b.hoursSinceSync ?? 0) - (a.hoursSinceSync ?? 0);
  });

  res.json({
    fleet,
    // Echoed so the UI compares against what the SERVER requires rather than a
    // number hardcoded in the dashboard, which would drift the moment one is
    // deployed without the other.
    requiredSchema: REQUIRED_DESKTOP_SCHEMA,
  });
});

// ── PATCH /api/devices/:id/label ── A72: owner gives a device a chosen name ──
// device_label is written by registration ONLY on first insert (deviceRegistry
// refresh applies `patch`, which does not touch it), so a chosen name persists
// across sign-ins and is not clobbered. Tenant-guarded — you can only rename your
// own devices.
router.patch('/:id/label', requirePermission('devices.approve'), async (req, res) => {
  const label = String(req.body?.label ?? '').trim();
  if (!label)            { res.status(400).json({ error: 'A device name is required.' }); return; }
  if (label.length > 60) { res.status(400).json({ error: 'Device name must be 60 characters or fewer.' }); return; }

  const { data: device } = await supabase
    .from('user_devices').select('id, business_id, branch_id, user_id')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices').update({ device_label: label }).eq('id', req.params.id).eq('business_id', req.businessId);
  if (error) { sendError(res, error); return; }

  res.json({ id: req.params.id, device_label: label });
});

// ── PATCH /api/devices/:id/retire ── A184 Tier 3: mark a dead terminal retired ──
// Retiring drops the till out of the fleet health view and the not-syncing banner
// but keeps all its history (orders/shifts). Reversible via /unretire. Owner-scoped.
router.patch('/:id/retire', requirePermission('devices.retire'), async (req, res) => {
  const { data: device } = await supabase
    .from('user_devices').select('id, business_id, retired_at, branch_id, user_id')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494
  if ((device as any).retired_at) { res.status(409).json({ error: 'Terminal is already retired.' }); return; }

  const { error } = await supabase
    .from('user_devices')
    .update({ retired_at: new Date().toISOString(), retired_by: req.userId })
    .eq('id', req.params.id);
  if (error) { sendError(res, error); return; }

  res.json({ id: req.params.id, retired: true });
});

// ── PATCH /api/devices/:id/unretire ── A184 Tier 3: bring a retired terminal back ──
router.patch('/:id/unretire', requirePermission('devices.retire'), async (req, res) => {
  const { data: device } = await supabase
    .from('user_devices').select('id, business_id, branch_id, user_id')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices')
    .update({ retired_at: null, retired_by: null })
    .eq('id', req.params.id);
  if (error) { sendError(res, error); return; }

  res.json({ id: req.params.id, retired: false });
});

// ── PATCH /api/devices/:id/disable ── Branch-server bind: the owner kill-switch ──
// Pauses a LIVE tablet (migration 192 disabled_at): every request from it is then refused (403 DEVICE_DISABLED) and it
// stops selling, until /enable clears it — no re-enrolment. Distinct from retire (decommission, keeps history out of the
// fleet): this is a reversible pause the owner flips when a tablet is operating away from its branch server (escaping the
// branch implementation fee). Owner-scoped (devices.retire), tenant-guarded. The /devices write forgets the till cache
// (index.ts forgetOnWrite), so the block takes effect on the tablet's next request.
router.patch('/:id/disable', requirePermission('devices.retire'), async (req, res) => {
  const { data: device } = await supabase
    .from('user_devices').select('id, business_id, disabled_at, branch_id, user_id')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494
  if ((device as any).disabled_at) { res.status(409).json({ error: 'Tablet is already disabled.' }); return; }

  const { error } = await supabase
    .from('user_devices')
    .update({ disabled_at: new Date().toISOString(), disabled_by: req.userId })
    .eq('id', req.params.id);
  if (error) { sendError(res, error); return; }

  res.json({ id: req.params.id, disabled: true });
});

// ── PATCH /api/devices/:id/enable ── Branch-server bind: lift the kill-switch ──
router.patch('/:id/enable', requirePermission('devices.retire'), async (req, res) => {
  const { data: device } = await supabase
    .from('user_devices').select('id, business_id, branch_id, user_id')
    .eq('id', req.params.id).eq('business_id', req.businessId).maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices')
    .update({ disabled_at: null, disabled_by: null })
    .eq('id', req.params.id);
  if (error) { sendError(res, error); return; }

  res.json({ id: req.params.id, disabled: false });
});

// ── PATCH /api/devices/:id/approve ───────────────────────────────────────────

router.patch('/:id/approve', requirePermission('devices.approve'), async (req, res) => {  // M22: was requireAuth only
  const { id } = req.params;

  const { data: device, error: fetchErr } = await supabase
    .from('user_devices')
    .select('id, user_id, business_id, status, branch_id')
    .eq('id', id)
    .eq('business_id', req.businessId)
    .maybeSingle();

  if (fetchErr || !device) {
    res.status(404).json({ error: 'Device not found' });
    return;
  }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices')
    .update({
      status:      'approved',
      reviewed_at: new Date().toISOString(),
      reviewed_by: req.userId,
    })
    .eq('id', id);

  if (error) { sendError(res, error); return; }

  // Write a notification for the cashier so they know to retry
  // Business-wide — in the business's language (multilingual phase 5).
  const dw = wordsIn(NOTICE_IN_APP_WORDS, businessLanguage(await businessLanguages(req.businessId)));
  await supabase.from('notifications').insert({
    business_id: req.businessId,
    type:        'device_approved',
    title:       dw('deviceApprovedTitle'),
    message:     dw('deviceApprovedMessage'),
    link:        '/pos',
  });

  res.json({ success: true });
});

// ── PATCH /api/devices/:id/reject ────────────────────────────────────────────

router.patch('/:id/reject', requirePermission('devices.approve'), async (req, res) => {  // M22: was requireAuth only
  const { id } = req.params;

  const { data: device, error: fetchErr } = await supabase
    .from('user_devices')
    .select('id, business_id, branch_id, user_id')
    .eq('id', id)
    .eq('business_id', req.businessId)
    .maybeSingle();

  if (fetchErr || !device) {
    res.status(404).json({ error: 'Device not found' });
    return;
  }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices')
    .update({
      status:      'rejected',
      reviewed_at: new Date().toISOString(),
      reviewed_by: req.userId,
    })
    .eq('id', id);

  if (error) { sendError(res, error); return; }
  res.json({ success: true });
});

// ── DELETE /api/devices/:id ───────────────────────────────────────────────────
// Revoke a previously approved device — e.g. lost/stolen or staff departure.

router.delete('/:id', requirePermission('devices.retire'), async (req, res) => {  // M22: was requireAuth only
  const { data: device, error: fetchErr } = await supabase
    .from('user_devices')
    .select('id, business_id, branch_id, user_id')
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .maybeSingle();

  if (fetchErr || !device) {
    res.status(404).json({ error: 'Device not found' });
    return;
  }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  const { error } = await supabase
    .from('user_devices')
    .delete()
    .eq('id', req.params.id);

  if (error) { sendError(res, error); return; }
  res.status(204).send();
});

// ── POST /api/devices/:id/authorise-handover ─────────────────────────────────
// Open a window during which a DIFFERENT machine may take over as this branch's
// server. Migration 74; mirrors the rebind window migration 52 gave branch
// binding, and exists for the same reason: a legitimate, occasional act should
// be possible without a developer and impossible without somebody accountable.
//
// Required for failover. When a branch server dies and a peer is promoted, the
// promoted machine claims a serving role the dead one still holds — and is
// refused, because refusing an unexpected claim is the whole point. Without this
// route the branch would recover its data and never recover its ability to
// obtain credentials.
//
// `:id` is the OUTGOING device — the one currently confirmed. Granting on the
// incumbent rather than the newcomer is deliberate: the operator names the
// machine being replaced, which is the one they can identify, and there may be
// no row yet for a replacement that has never synced.
router.post('/:id/authorise-handover', requirePermission('devices.retire'), async (req, res) => {
  const { data: device, error: fetchErr } = await supabase
    .from('user_devices')
    .select('id, device_id, device_label, branch_id, device_role, role_confirmed_at, user_id')
    .eq('id', req.params.id)
    .eq('business_id', req.businessId)
    .maybeSingle();

  if (fetchErr || !device) {
    res.status(404).json({ error: 'Device not found' });
    return;
  }
  if (!(await deviceInReach(req, device as any))) { res.status(403).json(NOT_IN_REACH); return; }   // A494

  if (!isNodeRole((device as any).device_role)) {
    res.status(400).json({
      error: 'That machine is not registered as a branch server, so there is nothing to hand over.',
      code:  'not_serving',
    });
    return;
  }

  const until = new Date(Date.now() + ROLE_HANDOVER_WINDOW_MINUTES * 60_000).toISOString();

  const { error } = await supabase
    .from('user_devices')
    .update({
      role_change_allowed_until: until,
      role_change_authorised_by: req.userId,
    })
    .eq('id', (device as any).id);

  if (error) { sendError(res, error); return; }

  console.log(
    `[deviceRole] handover authorised for branch ${(device as any).branch_id}: ` +
    `${(device as any).device_id} may be replaced until ${until} (by user ${req.userId})`,
  );

  res.json({
    success: true,
    // The operator needs to know this is time-boxed and what to do inside it,
    // or they will authorise it and walk away.
    expiresAt: until,
    windowMinutes: ROLE_HANDOVER_WINDOW_MINUTES,
    message:
      `The replacement machine must sync within ${ROLE_HANDOVER_WINDOW_MINUTES} minutes to take over as ` +
      `this branch's server. After that the window closes and the current machine keeps the role.`,
  });
});

// ── GET /api/devices/serving-status ───────────────────────────────────────────
// SCOPE-SERVER-HANDOVER Slice A, gate 3. A desktop branch server polls this to learn whether the
// cloud still names IT as this branch's server. When a DIFFERENT device now holds the role (a peer
// was promoted while this one was gone) and no handover window is open, the caller stands itself
// down — stops serving, drops its beacon, becomes a plain till (apps/desktop/src/main/
// nodeSelfDemote.ts) — instead of fighting the new server (split-brain). It composes with the A22
// promote-time guard: that stops a SECOND promotion while the old box answers on the LAN; this is
// how the old box itself yields once it can reach the cloud again.
//
// Self-scoped and READ-ONLY: the branch and role are read from the caller's OWN device row (by its
// X-Device-Id, as the sync path confirms serving roles), never from the request, and it reveals
// only this branch's confirmed-server device id plus whether a handover is in flight. No
// `requirePermission` — a branch server authenticates with its signed-in session, not an owner
// grant. Fails closed to "nothing known", so a blip never demotes a lone server.
router.get('/serving-status', async (req, res) => {
  const deviceId = String(req.header('X-Device-Id') ?? '').split(',')[0].trim().slice(0, 64);
  const status = deviceId
    ? await readServingStatus(req.businessId as string, deviceId)
    : { branchId: null, confirmedServerDeviceId: null, handoverWindowOpen: false };
  res.json(status);
});

// ── GET /api/devices/branch-server-fingerprint ────────────────────────────────
// SCOPE-SERVER-HANDOVER Slice B. The branch's cloud-attested server-certificate fingerprint. A peer
// whose branch server starts presenting a NEW certificate (a promoted machine after a failover)
// reads this and re-pins by itself ONLY if that server's actual certificate hashes to this value
// (apps/desktop/src/main/nodeFollow.ts) — cloud-attested TOFU in place of a hand re-pin. With the
// cloud unreachable the peer gets nothing and keeps today's behaviour (refuse the new certificate),
// so this can never make it trust a wrong one.
//
// Self-scoped and READ-ONLY: the branch is read from the caller's OWN device row (by X-Device-Id),
// never the request; the fingerprint is public (the certificate is served to anyone on /node/tls).
// A peer calls this DIRECTLY over HTTPS (not through the branch-server gateway) — see
// syncEngine.fetchBranchServerFingerprint — because it needs the answer exactly when its own server
// is unreachable; HTTPS to the cloud's own domain makes a LAN man-in-the-middle unable to forge it.
router.get('/branch-server-fingerprint', async (req, res) => {
  const deviceId = String(req.header('X-Device-Id') ?? '').split(',')[0].trim().slice(0, 64);
  const fp = deviceId
    ? await readBranchServerFingerprint(req.businessId as string, deviceId)
    : { fingerprint: null, generation: 0 };
  res.json(fp);
});

// ── POST /api/devices/branch-node-secret ───────────────────────────────────────
// SCOPE-SERVER-HANDOVER Slice C. The branch's shared LAN access code (X-Node-Secret) as a
// cloud-held, establish-ONCE branch fact. A server calls this at start (syncEngine.
// reconcileBranchNodeSecret) with its own local code:
//   - the branch already holds a code → it is returned, and the caller ADOPTS it, so a promoted or
//     brand-new replacement server uses the branch's existing code and the tills need no re-key.
//   - the branch holds none and the caller is a serving device → the presented code is established
//     (first-writer-wins) and returned.
// Self-scoped: the branch and the caller's role are read from the caller's OWN device row (by
// X-Device-Id), never the request. Establish-only — it never rotates a code already set (that would
// strand every peer mid-trade). Fails closed to {secret:null}: the server keeps its own code, which
// is exactly today's behaviour, so this can never lock a branch out worse than today.
router.post('/branch-node-secret', async (req, res) => {
  const deviceId = String(req.header('X-Device-Id') ?? '').split(',')[0].trim().slice(0, 64);
  const presented = typeof req.body?.secret === 'string' ? req.body.secret : null;
  const out = deviceId
    ? await claimBranchNodeSecret(req.businessId as string, deviceId, presented)
    : { secret: null };
  res.json(out);
});

export default router;
