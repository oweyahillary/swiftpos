// scripts/ops/canaryLib.mjs — the PURE parts of the checkout canary (docs/SCOPE-OBSERVABILITY.md §4, Slice B): build
// the test-order payload, judge the idempotent-dedup result, and summarise a run. No I/O, so the offline test drives
// them directly (tests/observability-canary.test.mjs). The HTTP lives in canary.mjs.

/**
 * The tiny test order. CASH only — it never touches M-Pesa STK or a card, so no money moves — total KES 1, and a
 * NON-CATALOGUE line (product: null) so the canary business needs no product set up (the server trusts the client
 * price for a non-catalogue item, as tests/suites/orders.mjs relies on).
 */
export function buildOrderBody({ branchId, shiftId, orderNumber }) {
  const total = 1;
  const vatAmount = Math.round((total - total / 1.16) * 100) / 100;   // 0.14 — VAT-inclusive, as the till computes it
  return {
    branch_id: branchId,
    order_number: orderNumber,
    order_type: 'retail',
    subtotal: total,
    vat_amount: vatAmount,
    total,
    discount_amount: 0,
    shift_id: shiftId ?? null,
    items: [{ product: null, product_name: 'Checkout canary', category_name: 'Canary', quantity: 1, unitPrice: total, lineTotal: total, selectedVariants: [], selectedModifiers: [] }],
    payments: [{ method: 'cash', amount: total }],
  };
}

/**
 * The idempotent-dedup assertion — the heart of the canary. The second POST of the SAME idempotency key must return the
 * SAME order, flagged duplicate, and NOT a new one. A new order here means the dedup the whole reliability thread
 * hardened (#3/#4) is broken.
 */
export function checkDedup(first, second) {
  if (!first || !first.orderId) return { ok: false, why: 'the first create returned no orderId' };
  if (!second) return { ok: false, why: 'the duplicate create returned nothing' };
  if (second.orderId !== first.orderId) return { ok: false, why: `the duplicate made a NEW order (${second.orderId} != ${first.orderId}) — idempotent dedup is broken` };
  if (second.duplicate !== true) return { ok: false, why: 'the duplicate was not flagged duplicate:true' };
  return { ok: true, why: 'same order, flagged duplicate' };
}

/**
 * Judge a completed run from its ordered hard steps ({ name, ok, detail }) and elapsed time. A failed step → fail; a
 * working-but-slow run → warn (recorded, does not page); otherwise ok. Returns an ops-event-shaped result.
 */
export function summarise(steps, elapsedMs, slowMs = 4000) {
  const failed = steps.find((s) => !s.ok);
  if (failed) return { status: 'fail', ok: false, elapsedMs, line: `checkout canary FAILED at "${failed.name}": ${failed.detail ?? ''}`.trim() };
  if (Number.isFinite(elapsedMs) && elapsedMs > slowMs) return { status: 'warn', ok: true, elapsedMs, line: `checkout canary ok but SLOW: ${elapsedMs} ms (over ${slowMs} ms)` };
  return { status: 'ok', ok: true, elapsedMs, line: `checkout canary ok in ${elapsedMs} ms` };
}
