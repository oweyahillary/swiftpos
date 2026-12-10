/**
 * replay.ts — Till stage 2 (docs/designs/ANDROID-APP-DESIGN.md §4.7): drain the offline buffer when the connection returns.
 *
 * §4.7 reconnect: (3) push the queue IN CREATION ORDER, idempotent by the order uuid; (4) resolve automatically, asking a
 * person only where a sale's LINKAGE is contested (a dine-in table taken); (5) mark acknowledged rows synced. A sale is a
 * fact — a transport failure (no answer, 5xx, a session to renew) is a retry, never a drop; a permanent refusal (a 4xx
 * that is not 401) parks the row 'failed', kept and surfaced to a manager.
 *
 * The loop is pure orchestration over a BufferStore and an injected Sender, so a test drives it with an in-memory buffer
 * and a fake sender; cloudSender re-issues a captured call through the app's own cloud client (CapacitorHttp).
 */
import {
  type BufferRow, type Ack, type Conflict,
  nextBatch, pendingRows, conflictsToAsk, holdDependentsForOrder, renumberOrderRow, MAX_TRIES,
} from '@zaptill/core/tillBuffer';
import { generateOrderNumber } from '@zaptill/core/orderNumber';
import { API_URL } from '../config';
import { type BufferStore, recordAcks, setState } from './buffer';

/** The cloud URL for a captured path (the path already includes /api, as the web POS fetch used). */
function cloudUrl(path: string): string {
  const p = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  return `${API_URL}${p}`;
}

/** Re-issue one captured write and say what the cloud did with it. Must never throw — a thrown error is a retry. */
export type Sender = (row: BufferRow) => Promise<Ack>;

export interface ReplayResult {
  attempted: number;
  synced: number;
  renumbered: number;   // order rows resent under a fresh number after a 409 ORDER_NUMBER_CONFLICT
  conflicts: Conflict[];
  stuck: number;        // rows parked 'failed' at MAX_TRIES (a manager must see these)
}

export interface ReplayOpts {
  /** Mint a fresh, collision-resistant order number when the server refuses one (409 ORDER_NUMBER_CONFLICT). Defaults to
   *  the shared core minter — the SAME algorithm the selling screens mint with — so a renumbered sale is numbered as any
   *  other. Injectable so a test can drive it deterministically. */
  renumber?: () => string;
}

const nowIso = () => new Date().toISOString();

/**
 * Push the buffer until it is empty or it stops making progress (transport down, or every remaining row only retries).
 * Returns what was sent and the table-taken questions to put to a person. Safe to call again at any time.
 *
 * Two idempotency guards run each pass, both pure (@zaptill/core/tillBuffer), so the money paths stay testable:
 *   - Crack 2 (renumber): an order the server refused for a cross-client number collision (409 ORDER_NUMBER_CONFLICT) is
 *     rewritten with a fresh order_number — same idempotency_key, so still deduped — and resent. A renumber is progress,
 *     so the loop keeps going and resolves it in the same drain; MAX_TRIES bounds a pathological run.
 *   - Crack 1 (batch atomicity): a dependent (void/refund/payment/order_op) is never parked 'failed' while its own order
 *     is still in flight — holdDependentsForOrder coerces that to 'retry' so it rides the next batch after its order.
 */
export async function runReplay(store: BufferStore, send: Sender, at: string = nowIso(), opts: ReplayOpts = {}): Promise<ReplayResult> {
  const renumber = opts.renumber ?? generateOrderNumber;
  let attempted = 0, synced = 0, renumbered = 0;
  const conflicts: Conflict[] = [];
  for (let guard = 0; guard < 10_000; guard++) {
    const rows = await store.all();
    const batch = nextBatch(rows);
    if (batch.length === 0) break;
    const before = pendingRows(rows).length;

    await setState(store, batch.map((r) => r.id), 'syncing');
    const acks: Ack[] = [];
    for (const row of batch) {
      attempted++;
      try { acks.push(await send(row)); }
      catch { acks.push({ orderUuid: row.orderUuid, id: row.id, result: 'retry' }); }
    }

    // Crack 2: pull out the order rows the server asked us to renumber (409). They are rewritten with a fresh number and
    // resent on the next pass; applyAcks never sees a 'renumber' (it has no minter). A row that has run out of tries is
    // parked 'failed' instead, so a stuck collision still surfaces rather than spinning.
    const byId = new Map(batch.map((r) => [r.id, r] as const));
    const plainAcks: Ack[] = [];
    const rewrites: BufferRow[] = [];
    for (const a of acks) {
      if (a.result !== 'renumber') { plainAcks.push(a); continue; }
      const row = a.id ? byId.get(a.id) : undefined;
      if (!row || row.kind !== 'order') { plainAcks.push({ ...a, result: 'retry' }); continue; }  // only an order carries a number
      if (row.tries + 1 >= MAX_TRIES) { plainAcks.push({ ...a, result: 'failed' }); continue; }   // give up: park it
      rewrites.push(renumberOrderRow(row, renumber()));
      renumbered++;
    }

    // Crack 1: don't strand a dependent whose order has not reached the server yet.
    const held = holdDependentsForOrder(rows, plainAcks);

    const next = await recordAcks(store, held, at);
    if (rewrites.length) await store.putMany(rewrites);
    for (const c of conflictsToAsk(held)) conflicts.push(c);
    synced += held.filter((a) => a.result === 'ok' || a.result === 'conflict').length;

    // A renumber IS progress (a row changed and will resend differently), so only stop when nothing moved AND nothing was
    // renumbered. recordAcks's `next` predates the rewrites, so re-read the store when a rewrite happened.
    if (rewrites.length === 0 && pendingRows(next).length >= before) break;   // no progress — try again on the next reconnect
  }
  const finalRows = await store.all();
  const stuck = finalRows.filter((r) => r.state === 'failed' && r.tries >= MAX_TRIES).length;
  return { attempted, synced, renumbered, conflicts, stuck };
}

/**
 * Map a cloud HTTP outcome to an ack. Pure, so it is tested directly:
 *   2xx                                   → ok (idempotent upsert; a replay of a synced order is a no-op server-side)
 *   409 + ORDER_NUMBER_CONFLICT (order)   → renumber (two DIFFERENT sales drew the same display number; resend ours under
 *                                           a fresh number — same idempotency_key, so still deduped; routes/orders.ts)
 *   0 / OFFLINE / 5xx / 408               → retry (transport; the sale is kept and goes next time)
 *   401                                   → retry (the POS session must renew first; never a refusal of the sale)
 *   429                                   → retry (rate-limited)
 *   other 4xx                             → failed (a permanent refusal — a validation error; parked and surfaced)
 * A future server signal can add 'conflict' here (a dine-in table taken); until then a table clash is detected on the
 * next pull, not in this answer, and the sale is always accepted.
 */
export function ackFromStatus(row: BufferRow, status: number, code?: string | null): Ack {
  if (status >= 200 && status < 300) return { orderUuid: row.orderUuid, id: row.id, result: 'ok', at: nowIso() };
  if (status === 409 && code === 'ORDER_NUMBER_CONFLICT' && row.kind === 'order') return { orderUuid: row.orderUuid, id: row.id, result: 'renumber' };
  if (status === 0 || status === 408 || status === 401 || status === 429 || status >= 500) return { orderUuid: row.orderUuid, id: row.id, result: 'retry' };
  return { orderUuid: row.orderUuid, id: row.id, result: 'failed' };
}

/**
 * The real sender: re-issue the captured call through CapacitorHttp with the POS's fresh token. `getToken` is
 * tillSession.tillToken (renewed as needed); the x-device-id header names this POS, as the online call did.
 */
export function cloudSender(getToken: () => Promise<{ token: string; deviceId: string }>): Sender {
  return async (row: BufferRow): Promise<Ack> => {
    let status = 0;
    let code: string | null | undefined;
    try {
      const { token, deviceId } = await getToken();
      const { CapacitorHttp } = await import('@capacitor/core');
      const res = await CapacitorHttp.request({
        method: row.req.method as 'POST' | 'PUT' | 'PATCH',
        url: cloudUrl(row.req.path),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-device-id': deviceId },
        data: row.req.body, connectTimeout: 15_000, readTimeout: 20_000,
      });
      status = res.status;
      // CapacitorHttp parses a JSON body into res.data; the server's 409 carries { code: 'ORDER_NUMBER_CONFLICT' }.
      const data = res.data as unknown;
      if (data && typeof data === 'object') code = (data as Record<string, unknown>).code as string | undefined;
    } catch { status = 0; }                 // no answer → retry
    return ackFromStatus(row, status, code);
  };
}
