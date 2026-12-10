/**
 * test-migration-209.mjs — SCOPE-SERVER-HANDOVER Slice C: branches.node_secret (+ set_at / device).
 * Run for real against the WHOLE schema (every migration before 209 replayed into PGlite), so a
 * column type or default Postgres would refuse is caught before it ships.
 *
 *   node --no-warnings scripts/test-migration-209.mjs
 *
 * Checks: the three columns exist with the right types/nullability; an existing branch backfills to
 * NULL; the code round-trips (UPDATE then SELECT); a first-writer-wins conditional UPDATE
 * (SET … WHERE node_secret IS NULL) sets it once and a second such UPDATE does not overwrite it.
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
const THIS = '209_branch_node_secret.sql';
for (const f of files.filter((f) => num(f) < 209)) await db.exec(sanitize(fs.readFileSync(path.join(MIG, f), 'utf8')));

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

console.log('\nMigration 209 (Slice C: branch LAN access code) — PGlite, every migration\n');
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BIZ = id(0xb1), BR = id(0xbb);
await put('businesses', { id: BIZ, name: 'Sample Co', type: 'retail' });
await put('branches', { id: BR, business_id: BIZ, name: 'Main' });   // an EXISTING branch, before the new columns

const sql = fs.readFileSync(path.join(MIG, THIS), 'utf8');
await ok('209 runs', async () => { await db.exec(sanitize(sql)); });

await ok('the three columns exist with the expected types and nullability', async () => {
  const cols = Object.fromEntries((await q(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='branches'`)).map((c) => [c.column_name, c]));
  assert.ok(cols.node_secret && cols.node_secret.data_type === 'text' && cols.node_secret.is_nullable === 'YES', 'node_secret is nullable text');
  assert.match(String(cols.node_secret_set_at.data_type), /timestamp/);
  assert.equal(cols.node_secret_set_at.is_nullable, 'YES');
  assert.equal(cols.node_secret_device.data_type, 'text');
  assert.equal(cols.node_secret_device.is_nullable, 'YES');
});

await ok('an existing branch is backfilled: node_secret NULL', async () => {
  const r = await one(`SELECT node_secret, node_secret_device FROM public.branches WHERE id=$1`, [BR]);
  assert.equal(r.node_secret, null);
  assert.equal(r.node_secret_device, null);
});

await ok('the code round-trips (establish then read)', async () => {
  const CODE = 'ABCD-2345-EFGH-6789';
  await db.query(`UPDATE public.branches SET node_secret=$1, node_secret_set_at=now(), node_secret_device='srv' WHERE id=$2`, [CODE, BR]);
  const r = await one(`SELECT node_secret, node_secret_device FROM public.branches WHERE id=$1`, [BR]);
  assert.equal(r.node_secret, CODE);
  assert.equal(r.node_secret_device, 'srv');
});

await ok('first-writer-wins: a WHERE node_secret IS NULL update does not overwrite an established code', async () => {
  // The branch already holds 'ABCD-…' from the step above. A second server's conditional claim must not clobber it.
  const r = await db.query(`UPDATE public.branches SET node_secret=$1, node_secret_device='srv2' WHERE id=$2 AND node_secret IS NULL`, ['ZZZZ-9999-ZZZZ-9999', BR]);
  assert.equal(r.affectedRows ?? 0, 0, 'the conditional update must affect no row — the code is already set');
  const after = await one(`SELECT node_secret, node_secret_device FROM public.branches WHERE id=$1`, [BR]);
  assert.equal(after.node_secret, 'ABCD-2345-EFGH-6789', 'the first code stands');
  assert.equal(after.node_secret_device, 'srv');
});

await ok('209 is idempotent (runs twice cleanly)', async () => { await db.exec(sanitize(sql)); });

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
