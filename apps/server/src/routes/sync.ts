import { Router, type Request, type Response } from 'express';
import { sendError } from '../lib/sendError';
import { partitionByValidId, isUuid } from '../lib/syncPush';
import { cleanVoidReason, cleanVoidNote } from '@zaptill/core/kitchenLines';
import { safeRouter } from '../middleware/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { supabase } from '../lib/supabase';
import { normaliseDeviceRole, isNodeRole } from '../lib/deviceRegistry';
import { confirmServingRole } from '../lib/deviceRole';

import { REQUIRED_DESKTOP_SCHEMA, HARD_MIN_DESKTOP_SCHEMA } from '../lib/desktopSchema';
import { cleanExpenseMethod } from '@zaptill/core/expenseMethod';
import { closesFirst } from '../lib/dayOrder';
import { chunkIn } from '../lib/pgQuery';
import { isDataError } from '../lib/orderErrors';
import { settleLateRows } from '../lib/lateRows';   // A522
import { mergeCloudClosedDays } from '../lib/tillsDays';   // A523

const router = safeRouter();
router.use(requireAuth);

// ── P1-5 / P1-6: which failures a till parks, and which it sends again ───────
// `rejected` is for rows refused ON THEIR MERITS: a Postgres data error (class 22: a bad value; class 23: a foreign key, a
// unique index, a NOT NULL, a CHECK) or this route's own validation (invalid_id, missing_shift, invalid_reason …). The till
// parks those for a person. Anything else — the network, a timeout (57014), the gateway, an unknown error — says nothing
// about the row: parking it lost a good float or expense. Those answer 503 SYNC_RETRY for the WHOLE push (every write
// here is an idempotent upsert by id, so sending the lot again is safe) and the till retries it as it retries any 5xx.
type PgErr = { code?: string; message?: string } | null | undefined;
class SyncRetry extends Error {
  constructor(public table: string, public cause: PgErr) { super(`${table}: ${cause?.message ?? 'write failed'}`); }
}
/** A row's write error → a rejection the till parks, or a SyncRetry thrown for the whole push. */
function judgeRowError(table: string, id: string, err: PgErr): { id: string; code: string; table: string; error: string } {
  if (isDataError(err)) return { id, code: String(err!.code), table, error: err!.message ?? 'refused by the database' };
  throw new SyncRetry(table, err);
}
/** 23505 on business_days: which unique index refused the day (P2-17). */
export function duplicateDayCode(err: PgErr & { details?: string }): { code: string; error: string } {
  const text = `${err?.message ?? ''} ${err?.details ?? ''}`;
  if (/business_days_till_date_uniq/.test(text)) {
    return { code: 'duplicate_business_date', error: 'This POS already has a trading day for that date on the cloud (under another id).' };
  }
  return { code: 'duplicate_open_day', error: 'This POS already has an open trading day. It must be closed before this one can sync.' };
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/sync/push
// Idempotent upsert (BY ID) of records created OFFLINE on a desktop terminal:
// business_days, shifts, float_transactions, expenses.
//
// ARM ORDER IS LOAD-BEARING — parents before children:
//     business_days  →  shifts  →  floats / expenses      (orders push separately)
// `shifts.business_day_id` references `business_days.id` (migration 41), so a
// shift upserted before its day fails 23503 and, because a non-23505 error
// returns straight away, the day it needed never gets inserted. See the note on
// the trading-days arm before moving anything.
//
// The client generates the UUIDs, so:
//   • orders.shift_id / float.shift_id / expense.shift_id resolve once the parent
//     shift is here (the client pushes shifts before its orders);
//   • a re-push after a lost response UPDATES in place instead of duplicating.
//
// Tenant safety: `business_id` is forced from the caller's token on every row
// that carries it, and we refuse to upsert onto an id that already belongs to a
// DIFFERENT business (a client must not be able to overwrite another tenant's
// row by guessing its id). Floats (no business_id column) are validated through
// their parent shift's ownership.
//
// Note: desktop tooling does not create expenses yet; that arm is here for
// forward-compatibility and is a no-op until a till-side expense flow exists.
// ─────────────────────────────────────────────────────────────────────────────
// Desktop schema expectations live in lib/desktopSchema.ts — shared with
// /api/devices/fleet so the warning and the screen can never disagree.

// A602: a named, exported handler (was inline) so the bulk history backfill (routes/backfill.ts) writes a batch's drawers,
// days, floats, expenses and kitchen voids through EXACTLY this — the same checks, the same answer.
export async function syncPushHandler(req: Request, res: Response): Promise<void> {
  const businessId = req.businessId;
  // A494: a till's push — its own session, or a person's PIN sign-in on it (the till pushes with whoever is signed in,
  // syncEngine pushAuthHeaders). A browser session (the dashboard, the web POS) never writes drawers and days here.
  if (!req.isTill && !(req.pinSignIn && req.surface === 'desktop')) {
    res.status(403).json({ error: 'Only a POS sends its drawers and days here.', code: 'TILL_ONLY' });
    return;
  }
  let shifts   = Array.isArray(req.body?.shifts)   ? req.body.shifts   : [];
  let floats   = Array.isArray(req.body?.floats)   ? req.body.floats   : [];
  let expenses = Array.isArray(req.body?.expenses) ? req.body.expenses : [];
  let businessDays = Array.isArray(req.body?.business_days) ? req.body.business_days : [];
  // 0.6.28: sent items taken back on a till (migration 112). A till before schema 60 sends none.
  let kitchenVoids = Array.isArray(req.body?.kitchen_voids) ? req.body.kitchen_voids : [];

  // 0 = a build predating the header. Treated as ancient rather than trusted.
  const clientSchema = Number(req.header('X-Schema-Version') ?? 0) || 0;
  if (clientSchema && clientSchema < HARD_MIN_DESKTOP_SCHEMA) {
    res.status(426).json({
      error: `This POS is running schema ${clientSchema}; this server needs at least ` +
             `${HARD_MIN_DESKTOP_SCHEMA}. Install the current ZapTill build on this terminal.`,
      code: 'desktop_upgrade_required',
    });
    return;
  }
  // Fleet telemetry, fire-and-forget.
  //
  // Deliberately NOT awaited and deliberately swallowing its own errors: this is
  // a diagnostic, and a till must never fail to push a day's sales because a
  // statistics column is missing or a telemetry write timed out. If migration 43
  // has not been applied this simply does nothing.
  // A duplicated header arrives JOINED WITH A COMMA. The till sent both
  // 'x-device-id' and 'X-Device-Id' — HTTP names are case-insensitive, so fetch
  // emitted the pair — and the naive `.slice(0, 64)` then chopped the joined
  // value mid-uuid. Observed in production 2026-08-09:
  //
  //   [fleet] no user_devices row for device
  //     24dbc289-ee7f-42b6-8fed-6e089095b719, 24dbc289-ee7f-42b6-8fed-6e
  //
  // `WHERE device_id = ?` can never match that. Fixed on the till, but every
  // till is updated by hand (D3) and one is always behind, so the server takes
  // the first value rather than trusting the client to send one. Slicing AFTER
  // the split, so a legitimate id is never truncated by a duplicate's length.
  const deviceId = String(req.header('X-Device-Id') ?? '').split(',')[0].trim().slice(0, 64);
  if (deviceId) {
    void supabase
      .from('user_devices')
      .update({
        last_sync_at: new Date().toISOString(),
        ...(clientSchema ? { schema_version: clientSchema } : {}),
      })
      .eq('device_id', deviceId)
      .eq('business_id', businessId)   // A494: only this business's till — never another tenant's by its id
      .select('id')
      .then(({ data, error }) => {
        if (error) {
          console.warn('[fleet] telemetry not recorded — is migration 43 applied?', error.message);
          return;
        }
        // D14. This used to be silent, and it was the common case: an UPDATE
        // that matches NO ROWS is not an error, so a till with no user_devices
        // row threw its telemetry away and said nothing. The only message that
        // ever appeared blamed migration 43 — which is applied — so the one
        // clue pointed away from the cause, and every diagnosis needed somebody
        // physically at the machine.
        //
        // Registration is now unconditional for desktop (lib/deviceRegistry.ts),
        // so this should not fire. If it does, the till is syncing without ever
        // having joined through /enrol/redeem or signed in with /verify-pin, which is worth
        // knowing on its own.
        if (!data || data.length === 0) {
          console.warn(
            `[fleet] no user_devices row for device ${deviceId} — telemetry discarded. ` +
            `Migration 43 is not the problem; the terminal has never registered.`,
          );
        }
      });

    // Migration 73 — the reported role, refreshed here as well as at sign-in,
    // because a machine is repurposed BETWEEN sign-ins: a till promoted to node
    // keeps trading on the same staff session, and the server would otherwise
    // carry a stale role until somebody signed out.
    //
    // A SEPARATE statement on purpose. Folding these columns into the update
    // above would couple all fleet telemetry to migration 73: if 73 is not
    // applied the whole statement fails, and `last_sync_at` and
    // `schema_version` are lost along with the role. That is not hypothetical —
    // migrations 68 and 72 are absent from this repository and only 20 of 66
    // migrations record themselves in `schema_migrations` (register A4), so a
    // migration being missing is the normal case here, not the exception.
    //
    // Only written when actually reported, so an older build sending no header
    // does not blank a known role.
    const reportedRole = normaliseDeviceRole(req.header('X-Device-Role'));
    if (reportedRole) {
      void supabase
        .from('user_devices')
        .update({ device_role: reportedRole, role_reported_at: new Date().toISOString() })
        .eq('device_id', deviceId)
        .eq('business_id', businessId)   // A494
        .then(({ error }) => {
          if (error) {
            console.warn(
              `[fleet] device role not recorded for ${deviceId} — is migration 73 applied? ` +
              `Sync telemetry is unaffected.`,
              error.message,
            );
            return;
          }

          // Migration 74 — the claim is recorded; now decide whether to believe
          // it. Only for SERVING roles: a plain till has nothing to confirm.
          //
          // Runs here rather than at sign-in because branch_id is bound on sync
          // (migration 52 binds on first sighting), and a serving role is
          // meaningless without a branch — the uniqueness guarantee is per
          // branch. Confirming before binding would race that.
          //
          // Also fire-and-forget: confirmation withholds CREDENTIALS when it
          // fails, never trade. A machine refused here keeps selling, keeps
          // syncing and keeps serving its own tills over the LAN.
          if (!isNodeRole(reportedRole)) return;
          // Slice B: a serving device reports its TLS certificate fingerprint (SHA-256 hex) so
          // confirmServingRole can attest it on the branch — the value a promoted node's peers
          // re-pin against. Public (the certificate is handed to anyone on /node/tls); a claim,
          // recorded only once the device is the branch's confirmed server.
          const nodeCertFp = String(req.header('X-Node-Cert-Fp') ?? '').trim().slice(0, 64) || null;
          void confirmServingRole(req.businessId as string, deviceId, reportedRole, nodeCertFp)
            .then((verdict) => {
              if (!verdict.confirmed && verdict.code === 'conflict') {
                console.warn(
                  `[deviceRole] branch server conflict — ${deviceId} refused; held by ${verdict.heldBy}. ` +
                  `If the previous machine is genuinely gone, authorise a handover.`,
                );
              }
            });
        });
    }
  }

  const schemaStatus = clientSchema < REQUIRED_DESKTOP_SCHEMA
    ? {
        behind: true,
        client: clientSchema,
        required: REQUIRED_DESKTOP_SCHEMA,
        message: `This POS is on schema ${clientSchema || 'unknown'}; current is ` +
                 `${REQUIRED_DESKTOP_SCHEMA}. It is still syncing, but install the ` +
                 `latest build when you can.`,
      }
    : { behind: false, client: clientSchema, required: REQUIRED_DESKTOP_SCHEMA };

  // kitchenVoids is always present (0.6.28): a till marks its kitchen voids synced only when it is — an older cloud's
  // answer has no such count, and the till keeps them pending until the cloud takes them.
  const upserted = { shifts: 0, floats: 0, expenses: 0, businessDays: 0, kitchenVoids: 0 };
  // Rows the database refused for a reason no retry can fix. Returned to the
  // client so it can flag them for a human rather than looping on them.
  // `table` names which table the id belongs to. Without it the client has only
  // an id and a code, and syncEngine applied every rejection to `shifts` —
  // a duplicate_open_day carries a business_days id, so that UPDATE matched
  // nothing and the day was never marked. Older builds simply ignore the field.
  const rejected: { id: string; code: string; table: string; error: string }[] = [];

  // A494: each row's branch must be one of this business's — and, for a person's sign-in, their own branch (the till's
  // own session may send any branch of its business: a branch server relays its tills). A row naming another is refused
  // alone (rejected: 'branch_not_allowed'), never written.
  {
    const named = new Set<string>();
    for (const list of [businessDays, shifts, floats, expenses, kitchenVoids]) {
      for (const r of list as any[]) if (r && typeof r.branch_id === 'string' && r.branch_id) named.add(r.branch_id);
    }
    let allowed = new Set<string>();
    if (named.size) {
      try {
        const ours = await chunkIn<{ id: string }>('branches', 'id', [...named], (q) => q.select('id').eq('business_id', businessId));
        allowed = new Set(ours.map((b) => b.id));
      } catch (e) { sendError(res, e as Error); return; }
      if (!req.isTill && !req.isOwner) allowed = new Set([...allowed].filter((b) => b === req.branchId));
    }
    const keep = (list: any[], table: string) => list.filter((r) => {
      const b = r?.branch_id;
      if (b === undefined || b === null || b === '' || allowed.has(String(b))) return true;
      rejected.push({ id: String(r?.id ?? ''), code: 'branch_not_allowed', table, error: 'its branch is not one this session may write to' });
      return false;
    });
    businessDays = keep(businessDays, 'business_days');
    shifts = keep(shifts, 'shifts');
    floats = keep(floats, 'float_transactions');
    expenses = keep(expenses, 'expenses');
    kitchenVoids = keep(kitchenVoids, 'kitchen_voids');
  }

  try {
    // ── Trading days (parent of shifts — upsert FIRST) ───────────────────────
    // Originated by the till, like shifts. Without this arm a day closed on the
    // terminal never leaves it, so the cloud shows every trading day as open
    // forever and no dashboard report can ever see a reconciled one.
    //
    // Unlike shifts, the close IS trusted from the client here. That is a
    // deliberate difference: a shift's expected_cash cannot be computed
    // server-side at push time because its orders usually have not arrived yet
    // (see the shifts note below), whereas a day's figures are the manager's own
    // physical count plus a sum over shifts the till already holds. There is no
    // server-side alternative to trust — the count only exists at the terminal.
    //
    // ── WHY THIS ARM RUNS FIRST (moved 31 Jul 2026) ─────────────────────────
    // Migration 41 added
    //     shifts.business_day_id REFERENCES business_days(id)
    // which made `shifts` a CHILD of this table. This arm nonetheless ran LAST,
    // after shifts/floats/expenses, so every shift carrying a business_day_id
    // whose day had not yet reached the cloud failed shifts_business_day_id_fkey
    // (23503) — and because any non-23505 error returns immediately, the handler
    // never reached this arm to insert the parent it was missing.
    //
    // That is a closed loop, not a transient failure: the till retried the
    // identical payload every 60s indefinitely, its orders failed
    // orders_shift_id_fkey behind the shift that never landed, and the terminal
    // showed a permanent "N failed" that no retry could clear. Observed live on
    // 31 Jul 2026, business_day_id 0d3f3fe2, ~13 minutes of identical 500s.
    //
    // Parents before children. Do not reorder these arms without checking the FK
    // graph in migrations/41_business_days_and_shift_attribution.sql.
    const syncedDayIds = new Set<string>();
    // P1-6: a non-UUID id is refused alone (it used to 22P02 the pre-check and 500 the whole push).
    const { valid: validDays, rejected: badDays } = partitionByValidId(businessDays as { id: unknown }[], 'business_days');
    for (const r of badDays) rejected.push(r);
    if (validDays.length) {
      const ids = validDays.map((d: any) => d.id);
      // chunkIn: the id list never overflows the URL, and a failed read throws (never "none of them exist").
      // A523: with the close fields — a day the web closed at once is merged, never closed twice (mergeCloudClosedDays).
      const existing = await chunkIn<{ id: string; business_id: string; status: string | null; closed_at: string | null; closed_by: string | null;
        counted_cash: unknown; expected_cash: unknown; cash_variance: unknown; notes: string | null; device_id: string | null; business_date: string | null }>(
        'business_days', 'id', ids,
        q => q.select('id, business_id, status, closed_at, closed_by, counted_cash, expected_cash, cash_variance, notes, device_id, business_date'));
      if (existing.some((r) => r.business_id !== businessId)) {
        res.status(409).json({ error: 'business_day id belongs to another business' });
        return;
      }

      const sent = validDays.map((d: any) => ({
        id:            d.id,
        business_id:   businessId,                 // forced from token
        branch_id:     d.branch_id,
        device_id:     d.device_id ?? null,
        terminal_code: d.terminal_code ?? null,
        business_date: d.business_date,
        opened_at:     d.opened_at,
        opened_by:     d.opened_by ?? null,
        closed_at:     d.closed_at ?? null,
        closed_by:     d.closed_by ?? null,
        status:        d.status === 'closed' ? 'closed' : 'open',
        // NULL, never 0. A zero variance asserts somebody counted and it
        // balanced; an unclosed day has had no count at all.
        counted_cash:  d.counted_cash ?? null,
        expected_cash: d.expected_cash ?? null,
        cash_variance: d.cash_variance ?? null,
        notes:         d.notes ?? null,
        updated_at:    new Date().toISOString(),
      }));
      // A523: a day the web closed at once (Tills & days): the till's own row for it never reopens it before the till has
      // adopted the close, and the till's close of it is the same close (the web's time and closer, the till's figures).
      const rows = await mergeCloudClosedDays(businessId, sent, existing);

      // Per-row, for the same reason as shifts: business_days_one_open_per_till
      // can reject a row, and a batch call would take the whole push down with it.
      // A363: closing days are written BEFORE open ones — an offline close-and-reopen arrives in one batch, and a new
      // open day written first would collide with yesterday's still-open row (one open day per till).
      const results: { id: string; error: any }[] = [];
      for (const group of closesFirst<(typeof rows)[number]>(rows)) {
        results.push(...await Promise.all(
          group.map(async row => {
            // business_id: forced from the token where `rows` is built above
            const { error } = await supabase.from('business_days').upsert(row, { onConflict: 'id' });
            return { id: row.id, error };
          }),
        ));
      }
      for (const r of results) {
        if (!r.error) { upserted.businessDays++; syncedDayIds.add(r.id); continue; }
        if ((r.error as { code?: string }).code === '23505') {
          // P2-17: the one-open-day index and the one-day-per-date index both raise 23505 — say which.
          rejected.push({ id: r.id, table: 'business_days', ...duplicateDayCode(r.error as PgErr & { details?: string }) });
          continue;
        }
        rejected.push(judgeRowError('business_days', r.id, r.error as PgErr));   // a data error, or SyncRetry → 503
      }
    }

    // ── Shifts ───────────────────────────────────────────────────────────────
    // Audit C6: this endpoint used to trust the client's expected_cash /
    // cash_variance / status='closed' outright — an offline till could report
    // any numbers it liked with no server check. It can't safely compute the
    // real figures here either: shifts push BEFORE their orders (see file
    // header), so this shift's cash payments usually don't exist server-side
    // yet. So this endpoint now only ever writes OPEN-shift fields. The actual
    // close — and the server-computed expected_cash/cash_variance — happens
    // through the existing POST /:id/close (same formula the online till
    // already uses), called by the sync engine once this shift's orders have
    // synced. See syncEngine.ts's reconcileClosedShifts().
    const { valid: validShifts, rejected: badShifts } = partitionByValidId(shifts as { id: unknown }[], 'shifts');   // P1-6
    for (const r of badShifts) rejected.push(r);
    if (validShifts.length) {
      const ids = validShifts.map((s: any) => s.id);
      const existing = await chunkIn<{ id: string; business_id: string; status: string }>(
        'shifts', 'id', ids, q => q.select('id, business_id, status'));
      if (existing.some(r => r.business_id !== businessId)) {
        res.status(409).json({ error: 'shift id belongs to another business' });
        return;
      }

      // A shift the server already closed (via /:id/close) must never be
      // reopened by a stale/retried push — just leave it alone.
      // F12: ANY status but 'open' is closed — a web force-close writes 'closed_unreconciled', and a till's stale open
      // push used to reopen it.
      const alreadyClosed = new Set(existing.filter(r => r.status !== 'open').map(r => r.id));
      const existingOpen = new Set(existing.filter(r => r.status === 'open').map(r => r.id));

      // ── The parent trading day must exist, or the upsert fails 23503 ────────
      // With the days arm running first, the parent is normally already in
      // `syncedDayIds`. It can still legitimately be absent: a day refused above
      // as duplicate_open_day never landed, and its shifts would then fail the FK
      // and — under the old ordering — 500 the whole push, taking floats,
      // expenses and every other row in the payload down with them.
      //
      // Report them per id instead. `rejected` is the correct bucket and a silent
      // skip is not: syncEngine marks every shift NOT in `rejected` as synced, so
      // a skipped shift would be recorded as delivered and never retried — the
      // drawer would simply disappear from the cloud with nothing reporting it.
      const candidates = validShifts.filter((s: any) => !alreadyClosed.has(s.id));
      const neededDayIds: string[] = Array.from(new Set<string>(
        candidates
          .map((s: any) => (typeof s.business_day_id === 'string' ? s.business_day_id : ''))
          .filter((id: string) => id.length > 0),
      ));
      const lookupDayIds = neededDayIds.filter(id => !syncedDayIds.has(id));
      if (lookupDayIds.length) {
        // Only UUIDs reach the query (a malformed day id would 22P02 it); a non-UUID day is simply not present.
        const presentDays = await chunkIn<{ id: string }>('business_days', 'id', lookupDayIds.filter(isUuid),
          q => q.select('id').eq('business_id', businessId));
        for (const d of presentDays) syncedDayIds.add(d.id);
      }
      const orphanedDayIds = new Set(neededDayIds.filter(id => !syncedDayIds.has(id)));

      const rows = candidates
        .filter((s: any) => {
          if (s.business_day_id && orphanedDayIds.has(s.business_day_id)) {
            rejected.push({
              id: s.id,
              code: 'missing_business_day',
              table: 'shifts',
              error: 'This shift\'s trading day is not on the server — the day was refused ' +
                     'or has not synced yet. Resolve the trading day first.',
            });
            return false;
          }
          return true;
        })
        .map((s: any) => ({
          id:            s.id,
          business_id:   businessId,                 // forced from token, not the client
          branch_id:     s.branch_id,
          cashier_id:    s.cashier_id,
          opened_at:     s.opened_at,
          status:        'open',                      // never trust a client-reported close
          opening_float: Number(s.opening_float) || 0,

          // Attribution. Safe to take from the client because these are facts
          // about the TERMINAL, not about money: which till, which trading day,
          // which physical drawer, who authorised the opening count. None of them
          // can misstate cash, which is why the status/close fields above are
          // still refused while these are trusted.
          //
          // Without them the cloud could not tell one drawer from another —
          // business_days keys its one-open-per-till index on device_id, so three
          // tills reporting NULL collapse to a single key.
          business_day_id: s.business_day_id ?? null,
          business_date:   s.business_date ?? null,
          device_id:       s.device_id ?? null,
          terminal_code:   s.terminal_code ?? null,
          drawer_label:    s.drawer_label ?? null,
          opened_by:       s.opened_by ?? null,

          updated_at:    new Date().toISOString(),
        }));
      if (rows.length) {
        // Per-row, not one batch upsert.
        //
        // A batch call fails entirely if ANY row is rejected — and it would take
        // floats and expenses down with it, because this handler returns on the
        // first error. syncEngine then retries the same payload forever, so a
        // single bad shift stops a till syncing anything at all.
        //
        // The rejection that matters is 23505 from shifts_one_open_per_cashier
        // (migration 42): a cashier already holds an open drawer elsewhere. That
        // is not a transport failure and retrying will never clear it — it needs
        // a manager to close the other shift. So it is reported back per id and
        // the client marks that shift for attention instead of looping.
        //
        // The fast path is preserved: rows are upserted concurrently, so this is
        // one round trip's worth of latency, not one per shift.
        // P2-10: a write that can never reopen a closed shift, even racing a close. An existing row is UPDATED only while
        // it is still open (.eq('status','open')); a new row is INSERTED with ON CONFLICT DO NOTHING (ignoreDuplicates),
        // so a row that appeared — and was closed — since the read above is left alone.
        const writeShift = async (row: (typeof rows)[number]): Promise<PgErr> => {
          if (existingOpen.has(row.id)) {
            const { id: _id, business_id: _b, status: _s, ...open } = row;
            const { error } = await supabase.from('shifts').update(open)
              .eq('id', row.id).eq('business_id', businessId).eq('status', 'open');
            return error;
          }
          // P0-1 (migration 133): pushed by a till — never folded into another drawer's count as a web stand-in.
          // business_id: forced from the token where `rows` is built above
          const { error } = await supabase.from('shifts').upsert({ ...row, opened_via: 'till' }, { onConflict: 'id', ignoreDuplicates: true });
          if (error && /opened_via/.test(error.message ?? '')) {   // before migration 133
            // business_id: forced from the token where `rows` is built above
            return (await supabase.from('shifts').upsert(row, { onConflict: 'id', ignoreDuplicates: true })).error;
          }
          return error;
        };
        const results = await Promise.all(
          rows.map(async row => ({ id: row.id, error: await writeShift(row) })),   // business_id: forced from the token where `rows` is built above
        );

        for (const r of results) {
          if (!r.error) { upserted.shifts++; continue; }

          if ((r.error as { code?: string }).code === '23505') {
            rejected.push({
              id: r.id,
              code: 'duplicate_open_shift',
              table: 'shifts',
              error: 'This cashier already has an open shift. It must be closed before this one can sync.',
            });
            continue;
          }

          // P1-6: any other data error (23503 shifts.cashier_id for a cashier created offline, a bad value …) is refused
          // for THIS shift alone, with its code — it used to 500 the whole push on every pass. A transport failure → 503.
          rejected.push(judgeRowError('shifts', r.id, r.error));
        }
      }
    }

    // ── Float movements — must reference a shift owned by this business, and
    //    must not overwrite a float that currently belongs to another business.
    const { valid: validFloats, rejected: badFloats } = partitionByValidId(floats as { id: unknown }[], 'float_transactions');   // P1-6
    for (const r of badFloats) rejected.push(r);
    if (validFloats.length) {
      const incomingShiftIds = [...new Set(validFloats.map((f: any) => f.shift_id))].filter(isUuid) as string[];
      const ownedShifts = await chunkIn<{ id: string; status?: string }>('shifts', 'id', incomingShiftIds,
        q => q.select('id, status').eq('business_id', businessId));
      const ownedShiftSet = new Set(ownedShifts.map(s => s.id));
      // A522: drawers already closed (on the web, while this till was off) — their figures are put right below.
      const closedShiftSet = new Set(ownedShifts.filter(s => s.status && s.status !== 'open').map(s => s.id));
      // Till sync audit (A484): the sale a pay-out was made for. float_transactions.order_id references orders, and a
      // till's float can arrive before its sale does — so the link is kept only when this business's sale is already
      // here; otherwise it is left empty rather than refusing the cash movement (a 23503 would park it for good).
      const incomingOrderIds = [...new Set(validFloats.map((f: any) => f.order_id))].filter(isUuid) as string[];
      const knownOrders = incomingOrderIds.length
        ? await chunkIn<{ id: string }>('orders', 'id', incomingOrderIds, q => q.select('id').eq('business_id', businessId))
        : [];
      const knownOrderSet = new Set(knownOrders.map(o => o.id));

      const floatIds = validFloats.map((f: any) => f.id);
      const existingFloats = await chunkIn<any>('float_transactions', 'id', floatIds,
        q => q.select('id, shifts!inner(business_id)'));
      if (existingFloats.some((r: any) => r.shifts?.business_id !== businessId)) {
        res.status(409).json({ error: 'float id belongs to another business' });
        return;
      }

      // Per-row (mirrors shifts/days), because the till marks every float NOT in
      // `rejected` as synced — so a float we skip silently is a cash-drawer
      // movement marked synced and then lost (register A85 / SS1). A float whose
      // parent shift is not present for this business gets REJECTED with
      // `missing_shift` (its only cause is a shift rejected earlier in this same
      // push, which the till parks as a conflict — the float joins it there,
      // instead of vanishing). A batch upsert is also avoided so one bad row
      // cannot fail the whole set.
      const results = await Promise.all(validFloats.map(async (f: any) => {
        if (!ownedShiftSet.has(f.shift_id)) {
          return { id: f.id, code: 'missing_shift', error: 'parent shift not synced', own: true };
        }
        const row = {
          id:         f.id,
          shift_id:   f.shift_id,
          branch_id:  f.branch_id,
          cashier_id: f.cashier_id,
          type:       f.type,
          amount:     Number(f.amount),
          reason:     f.reason ?? null,
          created_at: f.created_at,
          // 0.6.37 (A388): who approved a pay-out. Never a reason to refuse the row: a bad id is dropped, not rejected.
          approved_by:      isUuid(f.approved_by) ? String(f.approved_by) : null,
          approved_by_name: typeof f.approved_by_name === 'string' ? f.approved_by_name.slice(0, 100) : null,
          order_id:         knownOrderSet.has(f.order_id) ? String(f.order_id) : null,
        };
        const { error } = await supabase.from('float_transactions').upsert(row, { onConflict: 'id' });
        return { id: f.id, code: (error as { code?: string })?.code, error: error ? (error.message || 'write failed') : undefined, own: false, pg: error as PgErr };
      }));
      const lateFloatShifts = new Set<string>();
      for (const r of results) {
        if (!r.error) {
          upserted.floats++;
          const sid = String((validFloats.find((f: any) => f.id === r.id) as any)?.shift_id ?? '');
          if (closedShiftSet.has(sid)) lateFloatShifts.add(sid);
          continue;
        }
        // The route's own refusal (missing_shift) is parked; a database error only when it is about the data (P1-5).
        rejected.push(r.own
          ? { id: r.id, code: r.code ?? 'error', table: 'float_transactions', error: r.error }
          : judgeRowError('float_transactions', r.id, (r as { pg?: PgErr }).pg));
      }
      if (lateFloatShifts.size) await settleLateRows(businessId!, [...lateFloatShifts], 'cash in / out');
    }

    // ── Expenses (business-scoped) ───────────────────────────────────────────
    if (expenses.length) {
      // A180: a non-UUID id (A179) used to 500 the WHOLE push here — the pre-check
      // `.in('id', ids)` and the batch upsert both choke on 22P02. Reject bad ids
      // individually and per-row-upsert the rest, exactly like floats/shifts, so
      // one malformed expense can never again strand a shop's shifts/days/floats.
      const { valid: validExpenses, rejected: badIdExpenses } = partitionByValidId(expenses as { id: unknown }[], 'expenses');
      for (const r of badIdExpenses) rejected.push(r);

      if (validExpenses.length) {
        const ids = validExpenses.map((e: any) => e.id);
        const existing = await chunkIn<{ id: string; business_id: string }>('expenses', 'id', ids, q => q.select('id, business_id'));
        if (existing.some(r => r.business_id !== businessId)) {
          res.status(409).json({ error: 'expense id belongs to another business' });
          return;
        }

        const results = await Promise.all(validExpenses.map(async (e: any) => {
          const row = {
            id:                  e.id,
            business_id:         businessId,           // forced from token
            branch_id:           e.branch_id,
            expense_category_id: e.expense_category_id ?? null,
            description:         e.description,
            amount:              Number(e.amount),
            paid_by:             e.paid_by ?? null,
            // A361: who entered it. The till stamps paid_by with its signed-in staff and offers no pick, so paid_by IS
            // the recorder; an explicit recorded_by (a later till) wins.
            recorded_by:         e.recorded_by ?? e.paid_by ?? null,
            expense_date:        e.expense_date,
            shift_id:            e.shift_id ?? null,
            // 0.6.27: how it was paid — only cash leaves the drawer. A till before 59 sends none → cash.
            payment_method:      cleanExpenseMethod(e.payment_method),
            // 0.6.37 (A388): who approved it (a till before 66 sends none). A bad id is dropped, not rejected.
            approved_by:         isUuid(e.approved_by) ? String(e.approved_by) : null,
            approved_by_name:    typeof e.approved_by_name === 'string' ? e.approved_by_name.slice(0, 100) : null,
          };
          const { error } = await supabase.from('expenses').upsert(row, { onConflict: 'id' });
          return { id: e.id as string, pg: error as PgErr };
        }));
        const landed = new Set<string>();
        for (const r of results) {
          if (!r.pg) { upserted.expenses++; landed.add(r.id); continue; }
          rejected.push(judgeRowError('expenses', r.id, r.pg));   // P1-5: parked only for a data error; else 503
        }
        // A522: an expense into a drawer already closed (on the web, while this till was off) — its figures are put right.
        const expenseShiftIds = [...new Set(validExpenses.filter((e: any) => landed.has(e.id)).map((e: any) => e.shift_id).filter(isUuid))] as string[];
        if (expenseShiftIds.length) {
          const drawers = await chunkIn<{ id: string; status: string }>('shifts', 'id', expenseShiftIds,
            q => q.select('id, status').eq('business_id', businessId));
          const closed = drawers.filter((d) => d.status !== 'open').map((d) => d.id);
          if (closed.length) await settleLateRows(businessId!, closed, 'an expense');
        }
      }
    }

    // ── Kitchen voids (0.6.28, migration 112) ────────────────────────────────
    // The business is forced from the token; a reason we do not offer is refused (never stored as something else).
    if (kitchenVoids.length) {
      const { valid: validKv, rejected: badIdKv } = partitionByValidId(kitchenVoids as { id: unknown }[], 'kitchen_voids');
      for (const r of badIdKv) rejected.push(r);
      if (validKv.length) {
        const existing = await chunkIn<{ id: string; business_id: string }>('kitchen_voids', 'id', validKv.map((k: any) => k.id),
          q => q.select('id, business_id'));
        const foreign = new Set(existing.filter((r) => r.business_id !== businessId).map((r) => r.id));
        const uuidOrNull = (v: unknown) => (isUuid(v) ? String(v) : null);
        const results = await Promise.all(validKv.map(async (k: any) => {
          if (foreign.has(k.id)) return { id: k.id, code: 'forbidden', error: 'kitchen void id belongs to another business' };
          const reason = cleanVoidReason(k.reason);
          const quantity = Number(k.quantity);
          if (!reason) return { id: k.id, code: 'invalid_reason', error: `unknown kitchen void reason: ${String(k.reason ?? '')}` };
          if (!(quantity > 0)) return { id: k.id, code: 'invalid_quantity', error: 'a kitchen void needs a quantity above 0' };
          const row = {
            id:               k.id,
            business_id:      businessId,                 // forced from token
            branch_id:        uuidOrNull(k.branch_id),
            shift_id:         uuidOrNull(k.shift_id),
            order_number:     String(k.order_number ?? '').slice(0, 80),
            order_id:         uuidOrNull(k.order_id),
            product_id:       uuidOrNull(k.product_id),
            product_name:     String(k.product_name ?? 'Item').slice(0, 200),
            quantity,
            unit_price:       Math.max(0, Number(k.unit_price) || 0),
            amount:           Math.max(0, Number(k.amount) || 0),
            reason,
            note:             cleanVoidNote(k.note),
            cooked:           k.cooked === true || k.cooked === 1 || k.cooked === '1',
            cashier_id:       uuidOrNull(k.cashier_id),
            cashier_name:     k.cashier_name ? String(k.cashier_name).slice(0, 120) : null,
            approved_by:      uuidOrNull(k.approved_by),
            approved_by_name: k.approved_by_name ? String(k.approved_by_name).slice(0, 120) : null,
            device_id:        k.device_id ? String(k.device_id).slice(0, 120) : null,
            created_at:       k.created_at ?? new Date().toISOString(),
          };
          const { error } = await supabase.from('kitchen_voids').upsert(row, { onConflict: 'id' });
          return { id: k.id, code: undefined, error: undefined, pg: error as PgErr };
        }));
        for (const r of results) {
          const pg = (r as { pg?: PgErr }).pg;
          if (!r.error && !pg) { upserted.kitchenVoids++; continue; }
          // The route's own refusals (forbidden, invalid_reason, invalid_quantity) are parked as before; a database error
          // only when it is about the data — anything else answers 503 and the push is sent again (P1-5).
          rejected.push(r.error
            ? { id: r.id, code: r.code ?? 'error', table: 'kitchen_voids', error: r.error }
            : judgeRowError('kitchen_voids', r.id, pg));
        }
      }
    }

    // `rejected` is deliberately part of a 200, not an error status. These rows
    // were understood and refused on their merits; the push itself succeeded and
    // everything else in it landed. Returning 4xx would make the client retry
    // the whole payload, which is the behaviour this change exists to remove.
    res.json({ ok: true, upserted, rejected, schema: schemaStatus });
  } catch (err: any) {
    // P1-5: a write that failed for a reason other than its data (the network, a timeout, the gateway) — nothing is
    // parked; the till sends the whole push again (every write above is an idempotent upsert by id).
    if (err instanceof SyncRetry) {
      console.error(`[sync] push to retry — ${err.message}`);
      res.status(503).json({ error: 'The cloud could not save this sync just now — it will be sent again.', code: 'SYNC_RETRY', table: err.table });
      return;
    }
    // A read that failed (chunkIn throws) is just as transient: 503, never a 200 that marks rows synced.
    sendError(res, err, { status: 503, message: 'sync push failed — it will be sent again', code: 'SYNC_RETRY' });
  }
}
router.post('/push', syncPushHandler);

export default router;
