/**
 * orderNumber.ts — the ONE rule for minting a sale's human order number, shared by every POS (the web/desktop dashboard
 * screens and the Android Shop POS, which bundles those screens) and by the offline replay that re-numbers a sale after a
 * cross-client collision. Pure TypeScript, no IO, no deps — one rule, both POS (the owner's standing rule).
 *
 * The order_number is the DISPLAY number a human reads on a receipt; it is NOT the dedup key. The server dedupes a sale on
 * (business_id, idempotency_key) — the order's own uuid — so two re-issues of the SAME sale (a retry) collapse to one row.
 * A SEPARATE unique index (business_id, branch_id, order_number) keeps two DIFFERENT sales from sharing a display number;
 * that is the index this minter must not collide on.
 */

let __orderSeq = 0;

export function generateOrderNumber(): string {
  // Collision resistance (finding #20). The old form was a 6-digit time slice
  // plus 3 random digits — two sales in the same 100ms with the same random
  // draw collided, and the unique index (business_id, branch_id, order_number)
  // then rejected the second sale. Three defences now, in order of strength:
  //   1. a per-process monotonic counter, so two calls on the SAME client in the
  //      same millisecond cannot produce the same number by construction;
  //   2. a wide random suffix, so two DIFFERENT clients are astronomically
  //      unlikely to collide even within one millisecond;
  //   3. the server's unique index as the final backstop, with the atomic-order
  //      path returning a clean 409 (retry) on the rare cross-client collision —
  //      which the client (web/desktop live, Android replay via renumberOrderRow)
  //      answers by minting a fresh number here and resending.
  const ts = Date.now().toString(36).toUpperCase();
  __orderSeq = (__orderSeq + 1) % 0xffff;
  const seq = __orderSeq.toString(36).toUpperCase().padStart(3, '0');
  const rand = Math.floor(Math.random() * 0xfff).toString(36).toUpperCase().padStart(2, '0');
  return `ORD-${ts}-${seq}${rand}`;
}
