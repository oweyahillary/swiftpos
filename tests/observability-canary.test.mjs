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
 *   - checkDedup not comparing orderId              → "a duplicate that makes a NEW order fails dedup" fails
 *   - checkDedup ignoring the duplicate:true flag   → "a second create not flagged duplicate fails" fails
 *   - summarise ignoring a failed step              → "a failed step → status fail" fails
 *   - canaryHealth returning ok for a stale ok      → "a STALE ok is SILENT" fails
 *   - canaryHealth staleness using >= not > boundary→ "fresh at the stale boundary" fails
 *   - ageMinutes without Math.max(0, …)             → "a future timestamp reads as 0 min" fails
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildOrderBody, checkDedup, summarise } from "../scripts/ops/canaryLib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let pass = 0, fail = 0;
const ok = (n, c, d = "") => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };

// Bundle a pure admin .ts module with esbuild so we can drive it directly (same pattern as observability-metrics-view).
function requireFrom(dirs, name) {
  for (const d of dirs) { try { return createRequire(path.join(ROOT, d, "package.json"))(name); } catch { /* next */ } }
  throw new Error(`cannot resolve ${name}`);
}
function bundle(tag, entryTs) {
  const esbuild = requireFrom(["apps/admin", "apps/dashboard", "apps/server", "apps/android"], "esbuild");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  fs.writeFileSync(path.join(tmp, "entry.ts"), `export * from ${JSON.stringify(path.join(ROOT, entryTs))};\n`);
  esbuild.buildSync({
    entryPoints: [path.join(tmp, "entry.ts")], bundle: true, format: "cjs", platform: "node",
    outfile: path.join(tmp, "out.cjs"), resolveExtensions: [".ts", ".tsx", ".js", ".json"], logLevel: "silent",
  });
  return createRequire(import.meta.url)(path.join(tmp, "out.cjs"));
}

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

  console.log("\ncanaryHealth — the tile's reading (silence outranks the last status)");
  const H = bundle("canary-view", "apps/admin/src/canaryView.ts");
  const NOW = Date.parse("2026-12-13T12:00:00Z");
  const ev = (status, minsAgo, elapsed_ms) => ({ status, created_at: new Date(NOW - minsAgo * 60_000).toISOString(), details: { elapsed_ms } });
  ok("no run yet → none / muted", (() => { const h = H.canaryHealth(null, NOW); return h.state === "none" && h.tone === "muted" && h.ageMin === null; })());
  ok("fresh ok → ok / green tone, age in whole minutes", (() => { const h = H.canaryHealth(ev("ok", 3, 800), NOW); return h.state === "ok" && h.tone === "ok" && h.ageMin === 3 && h.stale === false; })());
  ok("fresh warn → slow / warn tone", (() => { const h = H.canaryHealth(ev("warn", 2, 9000), NOW); return h.state === "slow" && h.tone === "warn"; })());
  ok("fresh fail → broken / down tone", (() => { const h = H.canaryHealth(ev("fail", 1, 500), NOW); return h.state === "broken" && h.tone === "down"; })());
  ok("a STALE ok is SILENT (down) — a quiet canary tells us nothing, so it is not green", (() => { const h = H.canaryHealth(ev("ok", 90, 800), NOW); return h.state === "silent" && h.tone === "down" && h.stale === true; })());
  ok("silence outranks even a stale fail (state silent, down either way)", H.canaryHealth(ev("fail", 90, 500), NOW).state === "silent");
  ok("fresh at the stale boundary; one minute past it goes silent", (() => {
    const m = H.CANARY_STALE_MIN;
    return H.canaryHealth(ev("ok", m, 1), NOW).state === "ok" && H.canaryHealth(ev("ok", m + 1, 1), NOW).state === "silent";
  })());
  ok("a future timestamp (clock skew) reads as 0 min, never negative", H.ageMinutes(new Date(NOW + 5 * 60_000).toISOString(), NOW) === 0);
  ok("roundTripMs takes a finite elapsed_ms, else null", H.roundTripMs(ev("ok", 1, 1234)) === 1234 && H.roundTripMs(ev("ok", 1, undefined)) === null && H.roundTripMs(null) === null);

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
    ok("it posts a liveness heartbeat every steady run (source canary-heartbeat)", /record "\$STATUS" "Checkout canary heartbeat" canary-heartbeat/.test(wf));
    ok("a still-failing run posts a heartbeat too (keeps the tile fresh), not a fresh alert", /record fail "Checkout still failing" canary-heartbeat/.test(wf));
  }
  {
    const ops = read("apps/server/src/lib/opsEvents.ts");
    ok("the server allow-lists the 'canary' ops kind", /'uptime',\s*'canary'/.test(ops));
    ok("the INGEST schema also accepts 'canary' (not just OPS_KINDS) — else every canary event is a 400", /kind:\s*z\.enum\(\[[^\]]*'canary'/.test(ops));
    ok("there is a heartbeat source constant and a prune that keeps only the newest", /CANARY_HEARTBEAT_SOURCE\s*=\s*'canary-heartbeat'/.test(ops) && /export async function pruneCanaryHeartbeats/.test(ops));

    const route = read("apps/server/src/routes/opsAdmin.ts");
    ok("the History feed hides the heartbeat source (the list and all the status counts)", (route.match(/\.neq\('source', CANARY_HEARTBEAT_SOURCE\)/g) || []).length >= 2);
    ok("the summary returns the latest canary run for the tile", /latest\('canary'\)/.test(route) && /canary, traffic/.test(route));

    ok("the server does not re-alert on canary (the workflow owns canary alerting)", /ev\.kind !== 'canary'/.test(read("apps/server/src/routes/ops.ts")));
    ok("the watchdog prunes canary heartbeats hourly", /pruneCanaryHeartbeats\(\)/.test(read("apps/server/src/jobs/watchdog.ts")));

    const admin = read("apps/admin/src/SystemPage.tsx");
    ok("the System page labels the canary kind", /canary:\s*"Checkout canary"/.test(admin));
    ok("the System page mounts the Checkout-canary tile", /<CanaryCard\b/.test(admin) && /data-testid="card-canary"/.test(admin));

    ok("migration 212 adds 'canary' to the ops_events kind CHECK", /'uptime',\s*'canary'/.test(read("migrations/212_ops_events_canary.sql")));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
  assert.ok(true);
};
run();
