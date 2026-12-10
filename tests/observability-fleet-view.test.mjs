/**
 * observability-fleet-view.test.mjs — Observability Slice A2, the desktop/POS fleet (owner, 2026-12-10: "can I also get
 * desktop app usage even when the client has not subscribed to web?"). PURE shaping of the admin fleet table
 * (apps/server/src/lib/fleetView.ts).
 *
 *   node --no-warnings tests/observability-fleet-view.test.mjs
 *
 * WHY: a desktop-only client (no web licence) still signs in, so its last_seen_at moves even though its sales never
 * reach the cloud. The fold must count its devices, carry its last-seen, tag it 'Desktop-only' (not 'Unknown'), and
 * not credit it sales it never sent. This drives the pure helpers and pins the endpoint + dashboard wiring.
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - buildFleetRows counting retired / non-approved devices        → "retired and pending devices are not counted" fails
 *   - appVersion taken from any device, not the most-recently-seen  → "app version is the most-recently-seen device's" fails
 *   - fleetStandingLabel returning Web before checking desktopOnly   → "a desktop-only client tags Desktop-only" fails
 *   - buildFleetRows sorting least-recent first                      → "most-recently-seen client is first" fails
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
const F = bundle("fleet-view", "apps/server/src/lib/fleetView.ts");

const base = Date.parse("2026-12-10T12:00:00Z");
const ago = (min) => new Date(base - min * 60_000).toISOString();

const run = () => {
  console.log("\nfleetStandingLabel");
  ok("null → Unknown", F.fleetStandingLabel(null) === "Unknown");
  ok("plain governed → Web", F.fleetStandingLabel({}) === "Web");
  ok("a trial → Trial", F.fleetStandingLabel({ trial: true }) === "Trial");
  ok("a desktop-only client tags Desktop-only", F.fleetStandingLabel({ desktopOnly: { is: true } }) === "Desktop-only");
  ok("locked beats everything", F.fleetStandingLabel({ syncRefused: true, trial: true, desktopOnly: { is: true } }) === "Locked");

  console.log("\nbuildFleetRows");
  const businesses = [{ id: "web", name: "Web Co" }, { id: "dk", name: "Desk Co" }, { id: "idle", name: "Idle Co" }];
  const devices = [
    { business_id: "web", last_seen_at: ago(10), last_sync_at: ago(20), app_version: "1.0.22", retired_at: null, status: "approved" },
    { business_id: "web", last_seen_at: ago(5), last_sync_at: ago(15), app_version: "1.0.23", retired_at: null, status: "approved" },   // most recent
    { business_id: "web", last_seen_at: ago(1), last_sync_at: ago(1), app_version: "9.9.9", retired_at: ago(0), status: "approved" },   // retired → skip
    { business_id: "web", last_seen_at: ago(1), last_sync_at: ago(1), app_version: "9.9.9", retired_at: null, status: "pending" },      // pending → skip
    { business_id: "dk", last_seen_at: ago(120), last_sync_at: null, app_version: "1.0.20", retired_at: null, status: "approved" },     // desktop-only, never synced
  ];
  const days = [
    { business_id: "web", business_date: "2026-12-01" }, { business_id: "web", business_date: "2026-12-02" },
    { business_id: "web", business_date: "2026-12-02" }, { business_id: "web", business_date: "2026-12-03" },   // dup → distinct 3
  ];
  const standings = new Map([["web", {}], ["dk", { desktopOnly: { is: true } }]]);   // idle: not governed → Unknown
  const rows = F.buildFleetRows(businesses, devices, days, standings);
  const by = Object.fromEntries(rows.map((r) => [r.businessId, r]));

  ok("one row per business", rows.length === 3);
  ok("retired and pending devices are not counted", by.web.devices === 2, `web devices=${by.web.devices}`);
  ok("last seen is the most recent across devices", by.web.lastSeenAt === ago(5));
  ok("last sync is the most recent across devices", by.web.lastSyncAt === ago(15));
  ok("app version is the most-recently-seen device's (not the retired 9.9.9)", by.web.appVersion === "1.0.23", by.web.appVersion);
  ok("days traded = distinct business_date in the window", by.web.daysTraded === 3, `web daysTraded=${by.web.daysTraded}`);
  ok("web tags Web", by.web.standing === "Web");
  ok("a desktop-only, never-synced client: counted, last-seen kept, last-sync null, no days traded", by.dk.devices === 1 && by.dk.lastSeenAt === ago(120) && by.dk.lastSyncAt === null && by.dk.daysTraded === 0);
  ok("the desktop-only client tags Desktop-only", by.dk.standing === "Desktop-only");
  ok("a client with no governed standing tags Unknown", by.idle.standing === "Unknown");
  ok("a client with no devices: 0 devices, never seen", by.idle.devices === 0 && by.idle.lastSeenAt === null);
  ok("most-recently-seen client is first; a never-seen one is last", rows[0].businessId === "web" && rows[rows.length - 1].businessId === "idle");

  console.log("\nwiring (source pins)");
  {
    const route = read("apps/server/src/routes/metricsAdmin.ts");
    ok("the /fleet route exists, super-admin gated", /router\.get\('\/fleet'/.test(route) && /requireAdmin,\s*requireSuperAdmin/.test(route));
    ok("it reads the POS devices, businesses and business_days", /\.from\('user_devices'\)/.test(route) && /\.from\('businesses'\)/.test(route) && /\.from\('business_days'\)/.test(route));
    ok("it tags with readCloudFacts of the fleet's own ids (covers desktop-only clients)", /readCloudFacts\(bizIds\)/.test(route) && /cloudStanding\(f, now\)/.test(route));
    ok("it folds with buildFleetRows", /buildFleetRows\(/.test(route));
  }
  {
    const comp = read("apps/admin/src/MetricsCharts.tsx");
    ok("the dashboard fetches the fleet", /\/metrics\/fleet\?days=/.test(comp));
    ok("the dashboard renders the fleet table", /<DesktopFleetTable /.test(comp));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};
run();
