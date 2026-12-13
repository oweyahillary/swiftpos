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
 *   - classifyPlatform not treating a null version as web            → "no version → web" fails
 *   - classifyPlatform treating 0.x as desktop                       → "0.x → android" fails
 *   - buildFleetSummary counting dark (30-day+) or never-seen rows   → "active POS = 3 of 7" fails
 *   - buildFleetSummary's online window wider than 15 min            → "online now = 1" fails
 *   - buildVersionAdoption counting retired / dark devices           → "version adoption counts only active devices" fails
 *   - buildVersionAdoption not sorting a platform most-adopted first → "desktop versions are most-adopted first" fails
 *   - buildFleetDetail not listing active devices first              → "the active device is listed first" fails
 *   - buildFleetDetail counting another business's trading days      → "days traded counts only this business" fails
 *   - buildFleetDetail marking a dark device active                  → "only the recently-seen device is active" fails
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

  console.log("\nclassifyPlatform (by app version — the only signal user_devices carries)");
  ok("no version → web (a browser POS sends no X-App-Version)", F.classifyPlatform(null) === "web" && F.classifyPlatform("") === "web");
  ok("0.x → android (the APK versionName)", F.classifyPlatform("0.5.0") === "android");
  ok("1.x → desktop (the Electron app)", F.classifyPlatform("1.1.1") === "desktop" && F.classifyPlatform("1.0.20") === "desktop");

  console.log("\nbuildFleetSummary");
  {
    const devs = [
      { business_id: "a", last_seen_at: ago(5),   last_sync_at: null, app_version: "1.1.1", retired_at: null, status: "approved" },           // desktop, online now
      { business_id: "a", last_seen_at: ago(60),  last_sync_at: null, app_version: "0.5.0", retired_at: null, status: "approved" },           // android, active but not online
      { business_id: "b", last_seen_at: ago(120), last_sync_at: null, app_version: null,    retired_at: null, status: "approved" },           // web POS, active
      { business_id: "c", last_seen_at: ago(50 * 24 * 60), last_sync_at: null, app_version: "1.0.20", retired_at: null, status: "approved" }, // 50 days dark → not active
      { business_id: "d", last_seen_at: null,     last_sync_at: null, app_version: "1.0.0", retired_at: null, status: "approved" },           // never seen → not active
      { business_id: "e", last_seen_at: ago(1),   last_sync_at: null, app_version: "9.9.9", retired_at: ago(0), status: "approved" },         // retired → skip
      { business_id: "f", last_seen_at: ago(1),   last_sync_at: null, app_version: "9.9.9", retired_at: null, status: "pending" },            // pending → skip
    ];
    const s = F.buildFleetSummary(devs, base);
    ok("active POS = approved, non-retired, seen within 30 days (3 of 7)", s.activePos === 3, `activePos=${s.activePos}`);
    ok("online now = seen within 15 min (1)", s.onlineNow === 1, `onlineNow=${s.onlineNow}`);
    ok("businesses = distinct active clients (a, b)", s.businesses === 2, `businesses=${s.businesses}`);
    ok("device mix by app version: 1 desktop, 1 android, 1 web", s.byPlatform.desktop === 1 && s.byPlatform.android === 1 && s.byPlatform.web === 1, JSON.stringify(s.byPlatform));
    ok("the platform counts sum to active POS", s.byPlatform.desktop + s.byPlatform.android + s.byPlatform.web === s.activePos);
  }

  console.log("\nbuildVersionAdoption (#4 — the active fleet by app version, per platform)");
  {
    const vdevs = [
      { business_id: "a", last_seen_at: ago(5),  last_sync_at: null, app_version: "1.1.1",  retired_at: null, status: "approved" },   // desktop 1.1.1
      { business_id: "a", last_seen_at: ago(6),  last_sync_at: null, app_version: "1.1.1",  retired_at: null, status: "approved" },   // desktop 1.1.1 (×2)
      { business_id: "b", last_seen_at: ago(7),  last_sync_at: null, app_version: "1.0.20", retired_at: null, status: "approved" },   // desktop 1.0.20
      { business_id: "c", last_seen_at: ago(8),  last_sync_at: null, app_version: "0.5.0",  retired_at: null, status: "approved" },   // android 0.5.0
      { business_id: "d", last_seen_at: ago(9),  last_sync_at: null, app_version: null,     retired_at: null, status: "approved" },   // web browser
      { business_id: "e", last_seen_at: ago(9),  last_sync_at: null, app_version: "",       retired_at: null, status: "approved" },   // web browser (empty version)
      { business_id: "f", last_seen_at: ago(10), last_sync_at: null, app_version: "1.1.1",  retired_at: ago(0), status: "approved" }, // retired → skip
      { business_id: "g", last_seen_at: ago(50 * 24 * 60), last_sync_at: null, app_version: "1.1.1", retired_at: null, status: "approved" }, // dark → skip
    ];
    const va = F.buildVersionAdoption(vdevs, base);
    ok("version adoption counts only active devices (6 of 8 — retired and dark skipped)", va.total === 6, `total=${va.total}`);
    ok("desktop versions are most-adopted first (1.1.1 ×2 before 1.0.20 ×1)", va.byPlatform.desktop[0].version === "1.1.1" && va.byPlatform.desktop[0].count === 2 && va.byPlatform.desktop[1].version === "1.0.20", JSON.stringify(va.byPlatform.desktop));
    ok("android version counted", va.byPlatform.android.length === 1 && va.byPlatform.android[0].version === "0.5.0" && va.byPlatform.android[0].count === 1);
    ok("web devices bucket as 'browser' (no version reported)", va.byPlatform.web.length === 1 && va.byPlatform.web[0].version === "browser" && va.byPlatform.web[0].count === 2, JSON.stringify(va.byPlatform.web));
    ok("the per-platform counts sum to the total", va.byPlatform.desktop.reduce((s, r) => s + r.count, 0) + va.byPlatform.android.reduce((s, r) => s + r.count, 0) + va.byPlatform.web.reduce((s, r) => s + r.count, 0) === va.total);
  }

  console.log("\nbuildFleetDetail (#3 — one client's devices, active first)");
  {
    const ddevs = [
      { id: "dev-active",  business_id: "x", last_seen_at: ago(5), last_sync_at: ago(10), app_version: "1.1.1", retired_at: null, status: "approved" }, // active
      { id: "dev-dark",    business_id: "x", last_seen_at: ago(50 * 24 * 60), last_sync_at: null, app_version: "1.0.0", retired_at: null, status: "approved" }, // dark → inactive
      { id: "dev-retired", business_id: "x", last_seen_at: ago(1), last_sync_at: ago(1), app_version: "9.9.9", retired_at: ago(0), status: "approved" }, // retired → inactive
      { id: "",            business_id: "x", last_seen_at: ago(1), last_sync_at: ago(1), app_version: "1.1.1", retired_at: null, status: "approved" },    // no id → skip
    ];
    const ddays = [
      { business_id: "x", business_date: "2026-12-01" }, { business_id: "x", business_date: "2026-12-01" },  // dup
      { business_id: "x", business_date: "2026-12-02" }, { business_id: "y", business_date: "2026-12-03" },  // another client → ignored
    ];
    const det = F.buildFleetDetail({ id: "x", name: "Client X" }, ddevs, ddays, { desktopOnly: { is: true } }, base);
    ok("a device with no id is skipped (3 of 4)", det.devices.length === 3, `devices=${det.devices.length}`);
    ok("exactly one device is active (the dark and retired ones are not)", det.activeDevices === 1, `active=${det.activeDevices}`);
    ok("the active device is listed first", det.devices[0].deviceId === "dev-active" && det.devices[0].active === true);
    ok("only the recently-seen device is active (the dark one is inactive)", det.devices.find((d) => d.deviceId === "dev-dark").active === false);
    ok("a retired device reads retired and inactive", det.devices.find((d) => d.deviceId === "dev-retired").retired === true && det.devices.find((d) => d.deviceId === "dev-retired").active === false);
    ok("days traded counts only this business, distinct (2, not 3)", det.daysTraded === 2, `daysTraded=${det.daysTraded}`);
    ok("the plan tag comes from the standing (Desktop-only)", det.standing === "Desktop-only");
    ok("the device platform is classified (desktop 1.1.1)", det.devices[0].platform === "desktop");
  }

  console.log("\nwiring (source pins)");
  {
    const route = read("apps/server/src/routes/metricsAdmin.ts");
    ok("the /fleet route exists, super-admin gated", /router\.get\('\/fleet'/.test(route) && /requireAdmin,\s*requireSuperAdmin/.test(route));
    ok("it reads the POS devices, businesses and business_days", /\.from\('user_devices'\)/.test(route) && /\.from\('businesses'\)/.test(route) && /\.from\('business_days'\)/.test(route));
    ok("it tags with readCloudFacts of the fleet's own ids (covers desktop-only clients)", /readCloudFacts\(bizIds\)/.test(route) && /cloudStanding\(f, now\)/.test(route));
    ok("it folds with buildFleetRows", /buildFleetRows\(/.test(route));
    ok("it folds the stat-row summary from the same device rows (no extra read)", /buildFleetSummary\(devices, now\)/.test(route));
    ok("#4: it folds version adoption from the same device rows", /buildVersionAdoption\(devices, now\)/.test(route));
    ok("#3: the drill-down route exists (/fleet/:businessId), scoped to one business", /router\.get\('\/fleet\/:businessId'/.test(route) && /\.eq\('business_id', businessId\)/.test(route));
    ok("#3: it folds with buildFleetDetail and reads that business's lag series", /buildFleetDetail\(/.test(route) && /readSeries\('sync\.lag_seconds', lagSince, \{ businessId \}\)/.test(route));
  }
  {
    const metrics = read("apps/server/src/lib/metrics.ts");
    ok("#3: readSeries can filter by business_id", /opts\.businessId/.test(metrics) && /\.eq\('business_id', opts\.businessId\)/.test(metrics));
  }
  {
    const comp = read("apps/admin/src/MetricsCharts.tsx");
    ok("the dashboard fetches the fleet", /\/metrics\/fleet\?days=/.test(comp));
    ok("the dashboard renders the fleet table", /<DesktopFleetTable /.test(comp));
    ok("the dashboard renders the fleet stat row", /<FleetStats /.test(comp));
    ok("the charts use the custom dark tooltip, not recharts' default box", /content=\{<ChartTooltip spec=\{spec\} \/>\}/.test(comp));
    ok("#4: the dashboard renders version adoption", /<VersionAdoptionPanel /.test(comp));
    ok("#3: a fleet row opens the drill-down (clickable + detail panel)", /onSelect=\{/.test(comp) && /<FleetDetailPanel /.test(comp) && /\/metrics\/fleet\/\$\{encodeURIComponent\(businessId\)\}/.test(comp));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};
run();
