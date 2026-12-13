/**
 * observability-metrics-view.test.mjs — Observability Slice A2 (docs/SCOPE-OBSERVABILITY.md §4): the PURE
 * data shaping behind the admin System page's live-metrics charts (apps/admin/src/metricsView.ts).
 *
 *   node --no-warnings tests/observability-metrics-view.test.mjs
 *
 * WHY: the charts are only as right as the numbers under them — a health colour on the wrong side of a
 * threshold, a series folded in the wrong order, or a fleet list sorted the wrong way would quietly mislead.
 * This drives the pure helpers directly and pins the wiring (the component fetches exactly the keys the specs
 * name, and the System page mounts it).
 *
 * MUTATIONS TO CONFIRM BITE (each made, seen to fail, reverted):
 *   - healthOf using `<` instead of `<=` at the good boundary → "a value on the good boundary is good" fails
 *   - bucketSeries not sorting the folded buckets         → "bucketSeries returns oldest→newest" fails
 *   - latestByDevice sorting ascending                    → "latestByDevice is worst (highest lag) first" fails
 *   - latestValue taking the last array item not max-ts   → "latestValue is by timestamp, not array order" fails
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

const V = bundle("obs-view", "apps/admin/src/metricsView.ts");
const base = Date.parse("2026-12-10T00:00:00Z");
const at = (minutes, value, device_id = null) => ({ ts: new Date(base + minutes * 60_000).toISOString(), value, device_id });

const run = () => {
  console.log("\nhealthOf (thresholds)");
  const sli = { thresholds: [60, 120] };
  ok("below good is good", V.healthOf(sli, 30) === "good");
  ok("a value on the good boundary is good", V.healthOf(sli, 60) === "good");
  ok("between good and warn is warn", V.healthOf(sli, 90) === "warn");
  ok("a value on the warn boundary is warn", V.healthOf(sli, 120) === "warn");
  ok("above warn is bad", V.healthOf(sli, 121) === "bad");
  ok("no thresholds → none", V.healthOf({}, 5) === "none");
  ok("a non-finite value → none", V.healthOf(sli, null) === "none" && V.healthOf(sli, NaN) === "none");

  console.log("\nlatestValue");
  ok("empty → null", V.latestValue([]) === null);
  ok("latestValue is by timestamp, not array order", V.latestValue([at(50, 7), at(10, 3), at(30, 5)]) === 7);
  ok("skips non-finite values and bad timestamps", V.latestValue([at(10, 3), { ts: "nope", value: 999 }, { ts: at(20, 0).ts, value: NaN }]) === 3);

  console.log("\nbucketSeries");
  ok("empty in → empty out", V.bucketSeries([]).length === 0);
  {
    const pts = [at(0, 10), at(1, 20), at(2, 30)];
    const out = V.bucketSeries(pts, 160);
    ok("fewer points than buckets → one bucket each (as {t,v})", out.length === 3 && out[0].v === 10 && out[2].v === 30);
    ok("bucketSeries returns oldest→newest", out[0].t < out[1].t && out[1].t < out[2].t);
  }
  {
    // 10 points (values 0..9, 1 min apart), folded into 3 buckets: [0,1,2]→1, [3,4,5]→4, [6,7,8,9]→7.5
    const pts = Array.from({ length: 10 }, (_, i) => at(i, i));
    const out = V.bucketSeries(pts, 3);
    ok("folds many points into ≤ buckets, averaging", out.length === 3 && out[0].v === 1 && out[1].v === 4 && out[2].v === 7.5, JSON.stringify(out));
    ok("folded buckets stay oldest→newest", out[0].t < out[1].t && out[1].t < out[2].t);
  }
  {
    const pts = [at(5, 2), at(5, 4), at(5, 6)];   // all one timestamp
    const out = V.bucketSeries(pts, 2);
    ok("all one timestamp → a single averaged bucket", out.length === 1 && out[0].v === 4);
  }

  console.log("\nlatestByDevice");
  {
    const pts = [
      at(10, 30, "till-A"), at(40, 90, "till-A"),   // A latest = 90
      at(20, 120, "till-B"), at(10, 50, "till-B"),  // B latest = 120
      at(30, 5, "till-C"),                          // C latest = 5
      at(30, 999, null),                            // the cloud-wide p95 — ignored
    ];
    const out = V.latestByDevice(pts);
    ok("one row per device (null device_id ignored)", out.length === 3);
    ok("each is the device's latest value", out.find((r) => r.device_id === "till-A").value === 90 && out.find((r) => r.device_id === "till-B").value === 120);
    ok("latestByDevice is worst (highest lag) first", out[0].device_id === "till-B" && out[0].value === 120 && out[2].value === 5);
  }

  console.log("\nMETRIC_SPECS + formatters");
  ok("the headline SLI is first, with a 60 s target and [60,120] thresholds",
    V.METRIC_SPECS[0].key === "sync.lag_p95_seconds" && V.METRIC_SPECS[0].target === 60
    && V.METRIC_SPECS[0].thresholds[0] === 60 && V.METRIC_SPECS[0].thresholds[1] === 120);
  ok("the fleet metric is sync.lag_seconds", V.FLEET_METRIC === "sync.lag_seconds");
  ok("every spec names a metric the API serves (no typos)",
    V.METRIC_SPECS.every((s) => ["sync.lag_p95_seconds", "server.p95_ms", "server.loop_lag_ms", "server.db_ping_ms", "server.errors", "server.requests"].includes(s.key)));
  const spec = (k) => V.METRIC_SPECS.find((s) => s.key === k);
  ok("seconds format: 45 → '45 s', 120 → '2.0 min', 3600 → '1.0 h'",
    spec("sync.lag_p95_seconds").format(45) === "45 s" && spec("sync.lag_p95_seconds").format(120) === "2.0 min" && spec("sync.lag_p95_seconds").format(3600) === "1.0 h");
  ok("ms format: 300 → '300 ms', 1500 → '1.5 s', 12000 → '12 s'",
    spec("server.p95_ms").format(300) === "300 ms" && spec("server.p95_ms").format(1500) === "1.5 s" && spec("server.p95_ms").format(12000) === "12 s");
  ok("count format rounds and localises", spec("server.requests").format(1000.4) === (1000).toLocaleString());
  ok("HEALTH_COLOR covers all four healths", ["good", "warn", "bad", "none"].every((h) => typeof V.HEALTH_COLOR[h] === "string"));

  console.log("\nRESOURCE_SPECS + formatters (the server/host panel that replaces the dead host gauges)");
  const RKEYS = ["server.rss_bytes", "server.heap_used_bytes", "server.uptime_seconds", "host.load1", "host.mem_used_pct"];
  ok("five resource specs, exactly the keys the sampler writes", V.RESOURCE_SPECS.length === 5 && RKEYS.every((k) => V.RESOURCE_SPECS.some((s) => s.key === k)));
  ok("every resource spec names a key the API serves (no typos)", V.RESOURCE_SPECS.every((s) => RKEYS.includes(s.key)));
  const rspec = (k) => V.RESOURCE_SPECS.find((s) => s.key === k);
  ok("bytes format: 1023 → '1023 B', 5 MiB → '5 MB', 2.5 GiB → '2.50 GB'",
    rspec("server.rss_bytes").format(1023) === "1023 B" && rspec("server.rss_bytes").format(5 * (1 << 20)) === "5 MB"
    && rspec("server.rss_bytes").format(Math.round(2.5 * (1 << 30))) === "2.50 GB");
  ok("uptime format: 90 → '2 min', 7200 → '2.0 h', 172800 → '2.0 d'",
    rspec("server.uptime_seconds").format(90) === "2 min" && rspec("server.uptime_seconds").format(7200) === "2.0 h" && rspec("server.uptime_seconds").format(172_800) === "2.0 d");
  ok("host memory is a percentage with [75,90] thresholds",
    rspec("host.mem_used_pct").format(61.5) === "62%" && rspec("host.mem_used_pct").thresholds[0] === 75 && rspec("host.mem_used_pct").thresholds[1] === 90);
  ok("the process resource specs carry no thresholds (health 'none', honest on any host)",
    !rspec("server.rss_bytes").thresholds && !rspec("server.uptime_seconds").thresholds);

  console.log("\nwiring (source pins)");
  {
    const comp = read("apps/admin/src/MetricsCharts.tsx");
    ok("the component imports the pure view module", /from "\.\/metricsView"/.test(comp));
    ok("the component draws with recharts", /from "recharts"/.test(comp));
    ok("the component fetches the series route per metric key", /\/metrics\/series\?metric=\$\{encodeURIComponent\(k\)\}&hours=\$\{hours\}/.test(comp));
    ok("the component fetches the specs' keys + the resource keys + the fleet metric",
      /\[\.\.\.METRIC_SPECS\.map\(\(s\) => s\.key\), \.\.\.RESOURCE_SPECS\.map\(\(s\) => s\.key\), FLEET_METRIC\]/.test(comp));
    ok("the component renders the resource panel (not the dead host gauges)", /RESOURCE_SPECS/.test(comp) && /ResourcePanel/.test(comp) && !/Host hardware/.test(comp));
    ok("the component handles the migration-not-applied 503", /METRICS_UNAVAILABLE|=== 503/.test(comp));
  }
  {
    const page = read("apps/admin/src/SystemPage.tsx");
    ok("the System page mounts the metrics dashboard", /<MetricsCharts req=\{req\}/.test(page) && /import MetricsCharts from "\.\/MetricsCharts"/.test(page));
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
};

run();
assert.ok(true);
