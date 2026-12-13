/**
 * test-migration-213.mjs — Observability Slice C: error_events gains first_release/last_release/business_ids and a
 * record_error_context() enrich RPC. Run for real against the WHOLE schema (every migration before 213 replayed into
 * PGlite), so a column or function Postgres would refuse is caught before it ships.
 *
 *   node --no-warnings scripts/test-migration-213.mjs
 *
 * Checks: the three new columns exist with the right types/nullability/default; record_error_context sets first_release
 * ONCE (COALESCE keeps the earliest) and moves last_release; the affected-business set appends, DEDUPES, caps at 50 and
 * ignores a null/blank business; a null release leaves the releases as they were; a context call for an unknown
 * fingerprint is a silent no-op; 213 is idempotent.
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
const THIS = '213_error_events_context.sql';
for (const f of files.filter((f) => num(f) < 213)) await db.exec(sanitize(fs.readFileSync(path.join(MIG, f), 'utf8')));

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); pass++; console.log(`  ok   ${n}`); } catch (e) { fail++; console.log(`  FAIL ${n}\n         ${e.message}`); } };
const q = async (s, p = []) => (await db.query(s, p)).rows;
const one = async (s, p = []) => (await q(s, p))[0];

console.log('\nMigration 213 (error_events release + affected-business context) — PGlite, every migration\n');

const sql = fs.readFileSync(path.join(MIG, THIS), 'utf8');
await ok('213 runs', async () => { await db.exec(sanitize(sql)); });

await ok('the three new columns exist with the right types/nullability/default', async () => {
  const cols = Object.fromEntries((await q(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='error_events'`)).map((c) => [c.column_name, c]));
  assert.equal(cols.first_release.data_type, 'text');
  assert.equal(cols.first_release.is_nullable, 'YES');
  assert.equal(cols.last_release.data_type, 'text');
  assert.equal(cols.last_release.is_nullable, 'YES');
  assert.equal(cols.business_ids.data_type, 'jsonb');
  assert.equal(cols.business_ids.is_nullable, 'NO', 'business_ids is NOT NULL');
  assert.match(String(cols.business_ids.column_default), /\[\]/, 'defaults to an empty array');
});

// Seed one fault row via the 211 RPC, then enrich it with 213's.
const ctx = (fp, rel, biz, at) => db.query(`SELECT public.record_error_context($1,$2,$3,$4)`, [fp, rel, biz, at]);
await ok('a new fault starts with no release and an empty business set', async () => {
  await db.query(`SELECT public.record_error_event($1,$2,$3,$4,$5,$6,$7)`, ['fp-1', 'boom', null, '/api/orders/:id', 'POST', 500, '2026-12-13T10:00:00Z']);
  const r = await one(`SELECT first_release, last_release, business_ids FROM public.error_events WHERE fingerprint='fp-1'`);
  assert.equal(r.first_release, null);
  assert.equal(r.last_release, null);
  assert.deepEqual(r.business_ids, []);
});

await ok('record_error_context sets first_release ONCE and moves last_release', async () => {
  await ctx('fp-1', 'aaaaaaaaaaaa', 'biz-1', '2026-12-13T10:00:00Z');
  await ctx('fp-1', 'bbbbbbbbbbbb', 'biz-2', '2026-12-13T11:00:00Z');
  const r = await one(`SELECT first_release, last_release, business_ids FROM public.error_events WHERE fingerprint='fp-1'`);
  assert.equal(r.first_release, 'aaaaaaaaaaaa', 'first_release kept at the earliest commit');
  assert.equal(r.last_release, 'bbbbbbbbbbbb', 'last_release moved to the newest commit');
  assert.deepEqual(r.business_ids, ['biz-1', 'biz-2'], 'both businesses recorded, in order');
});

await ok('the business set DEDUPES a repeat', async () => {
  await ctx('fp-1', 'bbbbbbbbbbbb', 'biz-1', '2026-12-13T12:00:00Z');
  const r = await one(`SELECT business_ids FROM public.error_events WHERE fingerprint='fp-1'`);
  assert.deepEqual(r.business_ids, ['biz-1', 'biz-2'], 'biz-1 not added twice');
});

await ok('a null release leaves the releases as they were; a null/blank business adds nothing', async () => {
  await ctx('fp-1', null, null, '2026-12-13T13:00:00Z');
  await ctx('fp-1', null, '', '2026-12-13T13:30:00Z');
  const r = await one(`SELECT first_release, last_release, business_ids FROM public.error_events WHERE fingerprint='fp-1'`);
  assert.equal(r.first_release, 'aaaaaaaaaaaa');
  assert.equal(r.last_release, 'bbbbbbbbbbbb', 'last_release not wiped by a null');
  assert.deepEqual(r.business_ids, ['biz-1', 'biz-2'], 'a null/blank business is ignored');
});

await ok('the business set caps at 50 distinct ids', async () => {
  await db.query(`SELECT public.record_error_event($1,$2,$3,$4,$5,$6,$7)`, ['fp-cap', 'wide', null, '/api/x', 'GET', 500, '2026-12-13T10:00:00Z']);
  for (let i = 0; i < 60; i++) await ctx('fp-cap', 'rel', `biz-${i}`, '2026-12-13T10:00:00Z');
  const r = await one(`SELECT jsonb_array_length(business_ids) AS n FROM public.error_events WHERE fingerprint='fp-cap'`);
  assert.equal(Number(r.n), 50, 'capped at 50, not unbounded');
});

await ok('a context call for an unknown fingerprint is a silent no-op', async () => {
  await ctx('fp-nope', 'rel', 'biz-9', '2026-12-13T10:00:00Z');   // must not throw
  const r = await one(`SELECT count(*)::int AS n FROM public.error_events WHERE fingerprint='fp-nope'`);
  assert.equal(r.n, 0, 'no row conjured for an unknown fault');
});

await ok('213 is idempotent (re-run changes nothing)', async () => {
  await db.exec(sanitize(sql));
  const r = await one(`SELECT first_release, last_release, business_ids FROM public.error_events WHERE fingerprint='fp-1'`);
  assert.equal(r.first_release, 'aaaaaaaaaaaa');
  assert.deepEqual(r.business_ids, ['biz-1', 'biz-2']);
});

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
