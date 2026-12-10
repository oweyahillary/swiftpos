/**
 * observability-canary.test.mjs — Observability Slice B, the checkout canary (docs/SCOPE-OBSERVABILITY.md §4). Drives
 * the PURE parts (scripts/ops/canaryLib.mjs) and pins the runner + workflow + surfaces.
 *
 *   node --no-warnings tests/observability-canary.test.mjs
 *
 * WHY: the canary's whole job is to prove a sale can go through AND that a retry does not double it. The dedup judgement
 * is the heart of it — a wrong verdict would either miss a broken idempotency (the thing #3/#4 hardened) or page on a
 * working one. The order payload must be cash-only and payment-free of external rails, or the canary would move money.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - checkDedup not comparing orderId            → "a duplicate that makes a NEW order fails dedup" fails
 *   - checkDedup ignoring the duplicate:true flag → "a second create not flagged duplicate fails" fails
 *   - summarise ignoring a failed step            → "a failed step → status fail" fails
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";
import { fileURLToPath } from "node:url";
import { buildOrderBody, checkDedup, summarise } from "../scripts/ops/canaryLib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let pass = 0, fail = 0;
const ok = (n, c, d = "") => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };

const run = () => {
  console.log("\nbuildOrderBody — tiny, cash-only, non-catalogue");
  const body = buildOrderBody({ branchId: "br-1", shiftId: "sh-1", orderNumber: "CANARY-1" });
  ok("total is KES 1 (tiny, below any alert threshold)", body.total === 1 && body.subtotal === 1);
  ok("VAT is the inclusive 0.14", body.vat_amount === 0.14, String(body.vat_amount));
  ok("one non-catalogue line (product: null → no product setup needed)", body.items.length === 1 && body.items[0].product === null && body.items[0].lineTotal === 1);
  ok("cash only — never M-Pesa/STK or card (no money moves)", body.payments.length === 1 && body.payments[0].method === "cash" && body.payments[0].amount === 1);
  ok("carries the branch, shift and order number", body.branch_id === "br-1" && body.shift_id === "sh-1" && body.order_number === "CANARY-1");
  ok("a null shift is allowed", buildOrderBody({ branchId: "br-1", orderNumber: "X" }).shift_id === null);

  console.log("\ncheckDedup — the heart of the canary");
  ok("same order, flagged duplicate → ok", checkDedup({ orderId: "o1" }, { orderId: "o1", duplicate: true }).ok === true);
  ok("a duplicate that makes a NEW order fails dedup", checkDedup({ orderId: "o1" }, { orderId: "o2", duplicate: true }).ok === false);
  ok("a second create not flagged duplicate fails", checkDedup({ orderId: "o1" }, { orderId: "o1", duplicate: false }).ok === false);
  ok("no first orderId → fail", checkDedup({}, { orderId: "o1", duplicate: true }).ok === false);
  ok("no second response → fail", checkDedup({ orderId: "o1" }, null).ok === false);

  console.log("\nsummarise — ok / slow / fail");
  const good = [{ name: "login", ok: true }, { name: "create", ok: true }, { name: "dedup", ok: true }];
  ok("all steps ok, fast → status ok", summarise(good, 800, 4000).status === "ok");
  ok("all steps ok, slow → status warn (recorded, does not page)", summarise(good, 9000, 4000).status === "warn");
  {
    const r = summarise([{ name: "login", ok: true }, { name: "dedup", ok: false, detail: "new order" }], 500, 4000);
    ok("a failed step → status fail, names the step", r.status === "fail" && r.ok === false && /dedup/.test(r.line));
  }

  console.log("\nwiring (source pins)");
  {
    const runner = read("scripts/ops/canary.mjs");
    ok("the runner signs in and drives the real order API", /\/api\/auth\/login/.test(runner) && /\/api\/orders/.test(runner) && /\/void/.test(runner));
    ok("it sends the same idempotency key on both creates", /X-Idempotency-Key/.test(runner) && /idem/.test(runner));
    ok("it uses the pure canaryLib (buildOrderBody/checkDedup/summarise)", /from '\.\/canaryLib\.mjs'/.test(runner));
    ok("the void is best-effort (soft) and never a hard failure", /soft: true/.test(runner));
  }
  {
    const wf = read(".github/workflows/canary.yml");
    ok("the workflow runs the canary on a schedule", /scripts\/ops\/canary\.mjs/.test(wf) && /schedule:/.test(wf));
    ok("it is environment-agnostic (CANARY_API_URL)", /CANARY_API_URL/.test(wf));
    ok("it records a 'canary' ops event", /kind:"canary"/.test(wf));
  }
  {
    ok("the server allow-lists the 'canary' ops kind", /'uptime',\s*'canary'/.test(read("apps/server/src/lib/opsEvents.ts")));
    ok("the System page labels the canary kind", /canary:\s*"Checkout canary"/.test(read("apps/admin/src/SystemPage.tsx")));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
  assert.ok(true);
};
run();
