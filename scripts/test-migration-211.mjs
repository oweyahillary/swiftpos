/**
 * test-migration-211.mjs — in-house error details: public.error_events + record_error_event() RPC.
 * Run for real against the WHOLE schema (every migration before 211 replayed into PGlite), so a column
 * type, index, default or function Postgres would refuse is caught before it ships.
 *
 *   node --no-warnings scripts/test-migration-211.mjs
 *
 * Checks: the table and its columns exist with the right types/nullability; the last_seen index exists; RLS is
 * enabled (service-role only, no policy); the RPC inserts a new fingerprint at count 1 and, on the SAME
 * fingerprint, increments the count and moves last_seen (keeping first_seen); 211 is idempotent.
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
const THIS = '211_error_events.sql';
for (const f of files.filter((f) => num(f) < 211)) await db.exec(sanitize(fs.readFileSync(path.join(MIG, f), 'utf8')));

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); pass++; console.log(`  ok   ${n}`); } catch (e) { fail++; console.log(`  FAIL ${n}\n         ${e.message}`); } };
const q = async (s, p = []) => (await db.query(s, p)).rows;
const one = async (s, p = []) => (await q(s, p))[0];

console.log('\nMigration 211 (in-house error details: public.error_events) — PGlite, every migration\n');

const sql = fs.readFileSync(path.join(MIG, THIS), 'utf8');
await ok('211 runs', async () => { await db.exec(sanitize(sql)); });

await ok('public.error_events exists with the expected columns, types and nullability', async () => {
  const cols = Object.fromEntries((await q(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='error_events'`)).map((c) => [c.column_name, c]));
  assert.equal(cols.fingerprint.data_type, 'text');
  assert.equal(cols.fingerprint.is_nullable, 'NO');
  assert.match(String(cols.first_seen.data_type), /timestamp/);
  assert.equal(cols.first_seen.is_nullable, 'NO');
  assert.match(String(cols.last_seen.data_type), /timestamp/);
  assert.equal(cols.last_seen.is_nullable, 'NO');
  assert.equal(cols.count.data_type, 'bigint');
  assert.equal(cols.count.is_nullable, 'NO');
  assert.equal(cols.message.data_type, 'text');
  assert.equal(cols.message.is_nullable, 'NO');
  assert.equal(cols.stack.data_type, 'text');
  assert.equal(cols.path.data_type, 'text');
  assert.equal(cols.method.data_type, 'text');
  assert.equal(cols.status.data_type, 'integer');
});

await ok('fingerprint is the primary key', async () => {
  const pk = await one(`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) WHERE i.indrelid = 'public.error_events'::regclass AND i.indisprimary`);
  assert.equal(pk.attname, 'fingerprint');
});

await ok('the last_seen index exists', async () => {
  const idx = (await q(`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='error_events'`)).map((r) => r.indexname);
  assert.ok(idx.includes('error_events_last_seen'), `error_events_last_seen present (have: ${idx.join(', ')})`);
});

await ok('RLS is enabled (service-role only — no policy)', async () => {
  const r = await one(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.error_events'::regclass`);
  assert.equal(r.relrowsecurity, true, 'row-level security is on');
  const pol = await q(`SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='error_events'`);
  assert.equal(pol.length, 0, 'no policy — only the service role reads/writes it');
});

await ok('record_error_event inserts a new fingerprint at count 1', async () => {
  await db.query(`SELECT public.record_error_event($1,$2,$3,$4,$5,$6,$7)`,
    ['fp-abc', 'boom', 'Error: boom\n  at x', '/api/orders/:id', 'POST', 500, '2026-12-12T10:00:00Z']);
  const row = await one(`SELECT * FROM public.error_events WHERE fingerprint='fp-abc'`);
  assert.equal(Number(row.count), 1);
  assert.equal(row.message, 'boom');
  assert.equal(row.path, '/api/orders/:id');
  assert.equal(row.method, 'POST');
  assert.equal(Number(row.status), 500);
});

await ok('the same fingerprint increments count and moves last_seen, keeping first_seen', async () => {
  await db.query(`SELECT public.record_error_event($1,$2,$3,$4,$5,$6,$7)`,
    ['fp-abc', 'boom again', 'Error: boom\n  at y', '/api/orders/:id', 'POST', 500, '2026-12-12T11:00:00Z']);
  const row = await one(`SELECT count, message,
    to_char(first_seen AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS fs,
    to_char(last_seen  AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS ls
    FROM public.error_events WHERE fingerprint='fp-abc'`);
  assert.equal(Number(row.count), 2, 'counted up, not a second row');
  assert.match(row.fs, /10:00/, 'first_seen stayed at the first occurrence');
  assert.match(row.ls, /11:00/, 'last_seen moved to the latest occurrence');
  assert.equal(row.message, 'boom again', 'the sample message is the latest');
  const n = await one(`SELECT count(*)::int AS n FROM public.error_events`);
  assert.equal(n.n, 1, 'still one row for this fault');
});

await ok('a null stack on a repeat keeps the earlier stack (COALESCE)', async () => {
  await db.query(`SELECT public.record_error_event($1,$2,$3,$4,$5,$6,$7)`,
    ['fp-abc', 'boom', null, '/api/orders/:id', 'POST', 500, '2026-12-12T12:00:00Z']);
  const row = await one(`SELECT stack FROM public.error_events WHERE fingerprint='fp-abc'`);
  assert.match(String(row.stack), /at y/, 'the earlier stack was kept when the repeat had none');
});

await ok('211 is idempotent (runs twice cleanly)', async () => { await db.exec(sanitize(sql)); });

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
