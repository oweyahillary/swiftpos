/**
 * test-migration-210.mjs — Observability Slice A: public.metrics (the watchdog's load/sync time series).
 * Run for real against the WHOLE schema (every migration before 210 replayed into PGlite), so a column
 * type, index or default Postgres would refuse is caught before it ships.
 *
 *   node --no-warnings scripts/test-migration-210.mjs
 *
 * Checks: the table and its columns exist with the right types/nullability; both indexes exist; RLS is
 * enabled (service-role only, no policy); a cloud-wide row and a per-device row (with a real business_id)
 * both insert; the business FK cascades (deleting the business removes its device rows); 210 is idempotent.
 */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import assert from 'node:assert'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require('@electric-sql/pglite')); } catch { console.error('\n@electric-sql/pglite not installed — cannot run.\n'); process.exit(1); }
const MIG = path.join(ROOT, 'migrations');
const num = (f) => +f.split('_')[0];
const files = fs.readdirSync(MIG).filter(f => f.endsWith('.sql') && Number.isFinite(num(f))).sort((a, b) => num(a) - num(b) || a.localeCompare(b));
const BS = String.fromCharCode(92);
const sanitize = sql => sql.split('\n').filter(l => { const t = l.trim(); return !(t.startsWith(BS) || /^CREATE SCHEMA public;/i.test(t) || /set_config\('search_path'/i.test(t) || /^SET\s+search_path/i.test(t)); }).join('\n').replace(/uuid_generate_v4\(\)/gi, 'gen_random_uuid()');
const db = new PGlite();
await db.exec(`CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA IF NOT EXISTS extensions;
  DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text);
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
  CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
  CREATE OR REPLACE FUNCTION extensions.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
  CREATE OR REPLACE FUNCTION extensions.gen_random_uuid() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
  CREATE OR REPLACE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256($1::bytea) $$;`);
await db.exec('SET search_path TO public, extensions, auth;');
const THIS = '210_metrics.sql';
for (const f of files.filter((f) => num(f) < 210)) await db.exec(sanitize(fs.readFileSync(path.join(MIG, f), 'utf8')));

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); pass++; console.log(`  ok   ${n}`); } catch (e) { fail++; console.log(`  FAIL ${n}\n         ${e.message}`); } };
const q = async (s, p = []) => (await db.query(s, p)).rows;
const one = async (s, p = []) => (await q(s, p))[0];
const colsOf = new Map();
const put = async (table, rowData) => {
  if (!colsOf.has(table)) colsOf.set(table, await q(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`, [table]));
  const full = { ...rowData };
  for (const c of colsOf.get(table)) {
    if (c.is_nullable === 'YES' || c.column_default !== null || c.column_name in full) continue;
    const t = c.data_type;
    full[c.column_name] = t === 'uuid' ? crypto.randomUUID() : /int|numeric|double|real/.test(t) ? 0 : t === 'boolean' ? false
      : /timestamp/.test(t) ? '2026-11-01T10:00:00Z' : t === 'date' ? '2026-11-01' : t === 'jsonb' || t === 'json' ? '{}' : t === 'ARRAY' ? '{}' : 'x';
  }
  const k = Object.keys(full);
  await db.query(`INSERT INTO public.${table} (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`).join(',')})`, k.map((x) => full[x]));
};

console.log('\nMigration 210 (Observability Slice A: public.metrics) — PGlite, every migration\n');
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BIZ = id(0xb1);
await put('businesses', { id: BIZ, name: 'Sample Co', type: 'retail' });

const sql = fs.readFileSync(path.join(MIG, THIS), 'utf8');
await ok('210 runs', async () => { await db.exec(sanitize(sql)); });

await ok('public.metrics exists with the expected columns, types and nullability', async () => {
  const cols = Object.fromEntries((await q(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='metrics'`)).map((c) => [c.column_name, c]));
  assert.ok(cols.id, 'id column exists');
  assert.match(String(cols.ts.data_type), /timestamp/);
  assert.equal(cols.ts.is_nullable, 'NO');
  assert.equal(cols.metric.data_type, 'text');
  assert.equal(cols.metric.is_nullable, 'NO');
  assert.equal(cols.value.data_type, 'double precision');
  assert.equal(cols.value.is_nullable, 'NO');
  assert.equal(cols.business_id.data_type, 'uuid');
  assert.equal(cols.business_id.is_nullable, 'YES');
  assert.equal(cols.device_id.data_type, 'text');
  assert.equal(cols.device_id.is_nullable, 'YES');
  assert.equal(cols.labels.data_type, 'jsonb');
});

await ok('both indexes exist (metric+ts and ts)', async () => {
  const idx = (await q(`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='metrics'`)).map((r) => r.indexname);
  assert.ok(idx.includes('metrics_metric_ts'), `metrics_metric_ts present (have: ${idx.join(', ')})`);
  assert.ok(idx.includes('metrics_ts'), `metrics_ts present (have: ${idx.join(', ')})`);
});

await ok('RLS is enabled (service-role only — no policy)', async () => {
  const r = await one(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.metrics'::regclass`);
  assert.equal(r.relrowsecurity, true, 'row-level security is on');
  const pol = await q(`SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='metrics'`);
  assert.equal(pol.length, 0, 'no policy — only the service role reads/writes it');
});

await ok('a cloud-wide row and a per-device row both insert', async () => {
  await db.query(`INSERT INTO public.metrics (metric, value) VALUES ($1, $2)`, ['server.p95_ms', 142.5]);
  await db.query(`INSERT INTO public.metrics (metric, value, business_id, device_id) VALUES ($1, $2, $3, $4)`, ['sync.lag_seconds', 37, BIZ, id(0xd1)]);
  const n = await one(`SELECT count(*)::int AS n FROM public.metrics`);
  assert.equal(n.n, 2);
  const cloud = await one(`SELECT business_id, device_id, value FROM public.metrics WHERE metric='server.p95_ms'`);
  assert.equal(cloud.business_id, null);
  assert.equal(cloud.device_id, null);
  assert.equal(Number(cloud.value), 142.5);
});

await ok('the business FK cascades: deleting the business drops its device rows', async () => {
  await db.query(`DELETE FROM public.businesses WHERE id=$1`, [BIZ]);
  const left = await one(`SELECT count(*)::int AS n FROM public.metrics WHERE business_id IS NOT NULL`);
  assert.equal(left.n, 0, 'the per-device (business-scoped) row went with the business');
  const cloud = await one(`SELECT count(*)::int AS n FROM public.metrics WHERE business_id IS NULL`);
  assert.equal(cloud.n, 1, 'the cloud-wide row (business_id NULL) stays');
});

await ok('210 is idempotent (runs twice cleanly)', async () => { await db.exec(sanitize(sql)); });

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
