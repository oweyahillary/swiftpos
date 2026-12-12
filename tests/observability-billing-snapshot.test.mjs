/**
 * observability-billing-snapshot.test.mjs — #5a, the admin System page's cloud-billing snapshot
 * (apps/server/src/lib/billingSnapshotView.ts). PURE: monthly-equivalent maths + the fold into the headline tiles.
 *
 *   node --no-warnings tests/observability-billing-snapshot.test.mjs
 *
 * WHY: the MRR is an ESTIMATE. It must count money that is CURRENTLY paid (a per-branch business by its paid
 * branches, a business billed as one by its plan while its paid-until is ahead), never double-count a per-branch
 * business's business-level plan, and exclude a custom end-date plan it cannot turn into a monthly figure.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - monthlyEquivalent not dividing by the period's months      → "a yearly 36,000 plan is 3,000 a month" fails
 *   - monthlyEquivalent treating 'custom' as monthly             → "a custom period is not monthly-derivable" fails
 *   - buildBillingSnapshot counting suspended businesses         → "suspended businesses are excluded" fails
 *   - counting a branch paid-until in the past / web-off         → "only branches paid now count" fails
 *   - adding a per-branch business's business-level plan too     → "a per-branch business is billed by its branches (no double count)" fails
 *   - folding a custom branch into the estimate instead of excluding → "a custom-period plan is excluded from the estimate" fails
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let pass = 0, fail = 0;
const ok = (n, c, d = "") => { if (c) { console.log(`  ok   ${n}`); pass++; } else { console.log(`  FAIL ${n}  ${String(d).slice(0, 900)}`); fail++; } };

function requireFrom(dirs, name) {
  for (const d of dirs) { try { return createRequire(path.join(ROOT, d, "package.json"))(name); } catch { /* next */ } }
  throw new Error(`cannot resolve ${name}`);
}
const esbuild = requireFrom(["apps/server", "apps/dashboard", "apps/android"], "esbuild");
function bundle(tag, entryTs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  fs.writeFileSync(path.join(tmp, "entry.ts"), `export * from ${JSON.stringify(path.join(ROOT, entryTs))};\n`);
  esbuild.buildSync({ entryPoints: [path.join(tmp, "entry.ts")], bundle: true, format: "cjs", platform: "node",
    outfile: path.join(tmp, "out.cjs"), resolveExtensions: [".ts", ".tsx", ".js", ".json"], logLevel: "silent" });
  return createRequire(import.meta.url)(path.join(tmp, "out.cjs"));
}
const B = bundle("billing-snapshot", "apps/server/src/lib/billingSnapshotView.ts");

const now = Date.parse("2026-12-10T12:00:00Z");
const future = new Date(now + 30 * 86_400_000).toISOString();
const past = new Date(now - 86_400_000).toISOString();

const run = () => {
  console.log("\nmonthlyEquivalent");
  ok("a monthly 3,000 plan is 3,000 a month", B.monthlyEquivalent(3000, "monthly") === 3000);
  ok("a yearly 36,000 plan is 3,000 a month", B.monthlyEquivalent(36000, "12_months") === 3000, B.monthlyEquivalent(36000, "12_months"));
  ok("a 3-month 9,000 plan is 3,000 a month", B.monthlyEquivalent(9000, "3_months") === 3000);
  ok("a 6-month 18,000 plan is 3,000 a month", B.monthlyEquivalent(18000, "6_months") === 3000);
  ok("a string amount is parsed", B.monthlyEquivalent("3000", "monthly") === 3000);
  ok("a custom period is not monthly-derivable", B.monthlyEquivalent(5000, "custom") === null);
  ok("an unknown period is not monthly-derivable", B.monthlyEquivalent(3000, "weekly") === null);
  ok("a zero / missing amount is null", B.monthlyEquivalent(0, "monthly") === null && B.monthlyEquivalent(null, "monthly") === null);

  console.log("\nbuildBillingSnapshot");
  const facts = [
    { businessId: "pay-month", syncRefused: false, trial: false, desktopOnly: false, plan: { amount: 3000, period: "monthly" }, paidUntil: future, branches: [] },
    { businessId: "pay-year", syncRefused: false, trial: false, desktopOnly: false, plan: { amount: 36000, period: "12_months" }, paidUntil: future, branches: [] },
    { businessId: "trial-biz", syncRefused: false, trial: true, desktopOnly: false, plan: null, paidUntil: null, branches: [] },
    { businessId: "lapsed-biz", syncRefused: true, trial: false, desktopOnly: false, plan: { amount: 3000, period: "monthly" }, paidUntil: past, branches: [] },
    { businessId: "desktop-biz", syncRefused: false, trial: false, desktopOnly: true, plan: null, paidUntil: null, branches: [] },
    { businessId: "suspended-biz", suspended: true, syncRefused: false, trial: false, desktopOnly: false, plan: { amount: 3000, period: "monthly" }, paidUntil: future, branches: [] },
    { businessId: "branch-biz", syncRefused: false, trial: false, desktopOnly: false, plan: { amount: 9999, period: "monthly" }, paidUntil: future, branches: [
      { amount: 3000, period: "monthly", paidUntil: future, webOff: false },   // paid now → +3000
      { amount: 3000, period: "monthly", paidUntil: future, webOff: true },    // web-off → not counted
      { amount: 3000, period: "monthly", paidUntil: past, webOff: false },     // expired → not counted
      { amount: 5000, period: "custom", paidUntil: future, webOff: false },    // paid now but custom → excluded
      { amount: 3000, period: "monthly", paidUntil: null, webOff: false },     // inherits the business → not own-dated
    ] },
    { businessId: "branch-lapsed", syncRefused: false, trial: false, desktopOnly: false, plan: null, paidUntil: null, branches: [
      { amount: 3000, period: "monthly", paidUntil: past, webOff: false },     // expired → no paid branch
    ] },
  ];
  const s = B.buildBillingSnapshot(facts, now);

  ok("suspended businesses are excluded (7 of 8 counted)", s.businesses === 7, `businesses=${s.businesses}`);
  ok("paying = business-level paid + per-branch with a paid branch (3)", s.paying === 3, `paying=${s.paying}`);
  ok("trial counted (1)", s.trial === 1, `trial=${s.trial}`);
  ok("lapsed = locked + per-branch with none paid (2)", s.lapsed === 2, `lapsed=${s.lapsed}`);
  ok("desktop-only counted (1)", s.desktopOnly === 1, `desktopOnly=${s.desktopOnly}`);
  ok("the categories sum to the businesses counted", s.paying + s.trial + s.lapsed + s.desktopOnly === s.businesses);
  ok("only branches paid now count (2 paid branches: monthly + custom, not web-off/expired/inheriting)", s.paidBranches === 2, `paidBranches=${s.paidBranches}`);
  ok("per-branch businesses counted (2)", s.perBranchBusinesses === 2, `perBranch=${s.perBranchBusinesses}`);
  ok("a per-branch business is billed by its branches (no double count of its 9,999 business plan)", s.mrrKes === 9000, `mrrKes=${s.mrrKes}`);
  ok("a custom-period plan is excluded from the estimate (1)", s.customExcluded === 1, `customExcluded=${s.customExcluded}`);

  console.log("\nwiring (source pins)");
  {
    const route = read("apps/server/src/routes/billingSnapshotAdmin.ts");
    ok("the route is super-admin gated", /router\.use\(requireAdmin, requireSuperAdmin\)/.test(route));
    ok("it reads governedFacts + cloudStanding and folds with buildBillingSnapshot", /governedFacts\(now\)/.test(route) && /cloudStanding\(f, now\)/.test(route) && /buildBillingSnapshot\(/.test(route));
    ok("it answers 503 when unavailable", /BILLING_SNAPSHOT_UNAVAILABLE/.test(route) && /status\(503\)/.test(route));
  }
  {
    const idx = read("apps/server/src/routes/index.ts");
    ok("mounted at /admin/billing-snapshot before the /admin catch-all", /\/admin\/billing-snapshot/.test(idx) && idx.indexOf("/admin/billing-snapshot") < idx.indexOf("router.use('/admin',"));
  }
  {
    const page = read("apps/admin/src/SystemPage.tsx");
    ok("the System page renders the billing snapshot", /<BillingSnapshot /.test(page) && /\/billing-snapshot/.test(page));
    ok("the tile is labelled an estimate (not an invoice)", /not an invoice/.test(page));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};
run();
