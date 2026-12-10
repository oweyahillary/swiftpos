/**
 * test-migration-208.mjs — SCOPE-SERVER-HANDOVER Slice B: branches.server_cert_fp (+ generation /
 * updated_at / device). Run for real against the WHOLE schema (every migration before 208 replayed
 * into PGlite), so a column type or default Postgres would refuse is caught before it ships.
 *
 *   node --no-warnings scripts/test-migration-208.mjs
 *
 * Checks: the four columns exist with the right types/nullability; generation is NOT NULL DEFAULT 0
 * and backfills an existing branch to 0; a fingerprint round-trips (UPDATE then SELECT).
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
const THIS = '208_branch_server_cert_fingerprint.sql';
for (const f of files.filter((f) => num(f) < 208)) await db.exec(sanitize(fs.readFileSync(path.join(MIG, f), 'utf8')));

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

console.log('\nMigration 208 (Slice B: branch server cert fingerprint) — PGlite, every migration\n');
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BIZ = id(0xb1), BR = id(0xbb);
await put('businesses', { id: BIZ, name: 'Sample Co', type: 'retail' });
await put('branches', { id: BR, business_id: BIZ, name: 'Main' });   // an EXISTING branch, before the new columns

const sql = fs.readFileSync(path.join(MIG, THIS), 'utf8');
await ok('208 runs', async () => { await db.exec(sanitize(sql)); });

await ok('the four columns exist with the expected types and nullability', async () => {
  const cols = Object.fromEntries((await q(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='branches'`)).map((c) => [c.column_name, c]));
  assert.ok(cols.server_cert_fp && cols.server_cert_fp.data_type === 'text' && cols.server_cert_fp.is_nullable === 'YES', 'server_cert_fp is nullable text');
  assert.ok(cols.server_cert_fp_generation && /int/.test(cols.server_cert_fp_generation.data_type), 'server_cert_fp_generation is an integer');
  assert.equal(cols.server_cert_fp_generation.is_nullable, 'NO', 'generation is NOT NULL');
  assert.match(String(cols.server_cert_fp_generation.column_default), /0/, 'generation defaults to 0');
  assert.match(String(cols.server_cert_fp_updated_at.data_type), /timestamp/);
  assert.equal(cols.server_cert_fp_updated_at.is_nullable, 'YES');
  assert.equal(cols.server_cert_fp_device.data_type, 'text');
});

await ok('an existing branch is backfilled: fp NULL, generation 0', async () => {
  const r = await one(`SELECT server_cert_fp, server_cert_fp_generation FROM public.branches WHERE id=$1`, [BR]);
  assert.equal(r.server_cert_fp, null);
  assert.equal(Number(r.server_cert_fp_generation), 0);
});

await ok('a fingerprint round-trips (attest then read)', async () => {
  const FP = 'a'.repeat(64);
  await db.query(`UPDATE public.branches SET server_cert_fp=$1, server_cert_fp_generation=1, server_cert_fp_updated_at=now(), server_cert_fp_device='srv' WHERE id=$2`, [FP, BR]);
  const r = await one(`SELECT server_cert_fp, server_cert_fp_generation, server_cert_fp_device FROM public.branches WHERE id=$1`, [BR]);
  assert.equal(r.server_cert_fp, FP);
  assert.equal(Number(r.server_cert_fp_generation), 1);
  assert.equal(r.server_cert_fp_device, 'srv');
});

await ok('208 is idempotent (runs twice cleanly)', async () => { await db.exec(sanitize(sql)); });

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
