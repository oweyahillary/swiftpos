/**
 * admin-deps-view.test.mjs — A525 follow-up: the PURE shaping behind the System page's Dependencies panel
 * (apps/admin/src/depsView.ts).
 *
 *   node --no-warnings tests/admin-deps-view.test.mjs
 *
 * WHY: the panel's whole point is to stop reading a build-tool critical as a production fire. That honesty lives
 * entirely in these pure helpers — which app counts as Runtime vs Build-time, how a raw `fixAvailable` becomes a
 * plain one-line instruction, and the worst-first ordering of the fix list. A wrong tier, a mislabelled fix, or a
 * sort that buried a critical would quietly mislead. This drives the helpers directly and pins the component wiring.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - appTier defaulting unknown apps to "runtime"      → "an unknown app is build-time (cautious default)" fails
 *   - fixSummary dropping the isSemVerMajor branch       → "a major upgrade is flagged to test first" fails
 *   - splitTotals counting errored apps                  → "an app that could not be scanned is skipped" fails
 *   - sortPkgs comparing severity ascending              → "worst severity first" fails
 *   - sortPkgs ignoring isDirect within a severity       → "direct deps come before transitive at equal severity" fails
 *   - sortPkgs mutating its input                        → "sortPkgs does not mutate its input" fails
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert";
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
const esbuild = requireFrom(["apps/admin", "apps/dashboard", "apps/server", "apps/android"], "esbuild");

function bundle(tag, entryTs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  fs.writeFileSync(path.join(tmp, "entry.ts"), `export * from ${JSON.stringify(path.join(ROOT, entryTs))};\n`);
  esbuild.buildSync({
    entryPoints: [path.join(tmp, "entry.ts")], bundle: true, format: "cjs", platform: "node",
    outfile: path.join(tmp, "out.cjs"), resolveExtensions: [".ts", ".tsx", ".js", ".json"], logLevel: "silent",
  });
  return createRequire(import.meta.url)(path.join(tmp, "out.cjs"));
}

const V = bundle("deps-view", "apps/admin/src/depsView.ts");

const run = () => {
  console.log("\nappTier");
  ok("the server runs in production → runtime", V.appTier("server") === "runtime");
  ok("the dashboard ships to the browser → runtime", V.appTier("dashboard") === "runtime");
  ok("the admin portal is a build toolchain → build", V.appTier("admin") === "build");
  ok("the desktop app is a build toolchain → build", V.appTier("desktop") === "build");
  ok("an unknown app is build-time (cautious default)", V.appTier("website") === "build" && V.appTier("") === "build");

  console.log("\nfixSummary");
  {
    const minor = V.fixSummary({ name: "ws", version: "8.17.1", isSemVerMajor: false });
    ok("a non-breaking named upgrade", minor.kind === "non-breaking" && minor.target === "ws@8.17.1" && /non-breaking/.test(minor.label));
    const major = V.fixSummary({ name: "vite", version: "6.0.0", isSemVerMajor: true });
    ok("a major upgrade is flagged to test first", major.kind === "major" && major.target === "vite@6.0.0" && /test before release/.test(major.label));
    const audit = V.fixSummary(true);
    ok("true → a non-breaking npm audit fix with no named target", audit.kind === "non-breaking" && audit.target === null);
    const none = V.fixSummary(false);
    ok("false → no fix available yet", none.kind === "none" && none.target === null);
  }

  console.log("\nsplitTotals");
  {
    const apps = {
      server: { counts: { critical: 1, high: 2, moderate: 0, low: 0 } },
      dashboard: { counts: { critical: 0, high: 1, moderate: 3, low: 0 } },
      admin: { counts: { critical: 1, high: 0, moderate: 0, low: 4 } },
      desktop: { counts: { critical: 0, high: 0, moderate: 2, low: 0 } },
      website: { error: "npm audit failed" },        // errored → skipped
      extra: { },                                      // no counts → skipped
    };
    const s = V.splitTotals(apps);
    ok("runtime = server + dashboard", s.runtime.critical === 1 && s.runtime.high === 3 && s.runtime.moderate === 3 && s.runtime.low === 0);
    ok("build = admin + desktop", s.build.critical === 1 && s.build.high === 0 && s.build.moderate === 2 && s.build.low === 4);
    ok("an app that could not be scanned is skipped", V.splitTotals({ x: { error: "boom", counts: { critical: 9 } } }).runtime.critical === 0 && V.splitTotals({ x: { error: "boom", counts: { critical: 9 } } }).build.critical === 0);
    ok("null/undefined apps → all zero", V.splitTotals(null).runtime.critical === 0 && V.splitTotals(undefined).build.low === 0);
  }

  console.log("\nhasSevere / countsLabel");
  ok("a critical is severe", V.hasSevere({ critical: 1, high: 0 }));
  ok("a high is severe", V.hasSevere({ critical: 0, high: 1 }));
  ok("only moderate/low is NOT severe", !V.hasSevere({ critical: 0, high: 0, moderate: 9, low: 9 }));
  ok("null → not severe", !V.hasSevere(null));
  ok("countsLabel lists non-zero worst-first", V.countsLabel({ critical: 1, high: 7, moderate: 0, low: 2 }) === "1 critical, 7 high, 2 low");
  ok("countsLabel of nothing → clean", V.countsLabel({ critical: 0, high: 0, moderate: 0, low: 0 }) === "clean" && V.countsLabel(null) === "clean");

  console.log("\nseverityRank / sortPkgs");
  ok("severity order is critical<high<moderate<low", V.severityRank("critical") < V.severityRank("high") && V.severityRank("high") < V.severityRank("moderate") && V.severityRank("moderate") < V.severityRank("low"));
  ok("an unknown severity sorts last", V.severityRank("bogus") >= V.severityRank("low"));
  {
    const pkgs = [
      { name: "low-indirect", severity: "low", isDirect: false },
      { name: "high-direct", severity: "high", isDirect: true },
      { name: "critical-indirect", severity: "critical", isDirect: false },
      { name: "high-indirect", severity: "high", isDirect: false },
      { name: "moderate-direct", severity: "moderate", isDirect: true },
    ];
    const frozen = JSON.stringify(pkgs);
    const out = V.sortPkgs(pkgs);
    ok("worst severity first", out.map((p) => p.severity).join(",") === "critical,high,high,moderate,low", out.map((p) => p.severity).join(","));
    ok("direct deps come before transitive at equal severity", out[1].name === "high-direct" && out[2].name === "high-indirect");
    ok("sortPkgs does not mutate its input", JSON.stringify(pkgs) === frozen);
    ok("empty in → empty out", V.sortPkgs([]).length === 0);
  }

  console.log("\nwiring (source pins)");
  {
    const page = read("apps/admin/src/SystemPage.tsx");
    ok("the System page imports the pure view module", /from "\.\/depsView"/.test(page));
    ok("the deps card splits totals into Runtime / Build-time", /splitTotals\(scanApps\)/.test(page) && /<TierLine tier="runtime"/.test(page) && /<TierLine tier="build"/.test(page));
    ok("each scanned app gets a tier badge", /<TierBadge tier=\{appTier\(app\)\}/.test(page) || /const tier = appTier\(app\)/.test(page));
    ok("the fix list is sorted worst-first", /sortPkgs\(s\.packages/.test(page));
    ok("a package's fix uses fixSummary", /function fixText/.test(page) && /fixSummary\(f\)/.test(page));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};

run();
assert.ok(true);
