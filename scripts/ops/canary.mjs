#!/usr/bin/env node
// scripts/ops/canary.mjs — the checkout canary (docs/SCOPE-OBSERVABILITY.md §4, Slice B). Signs in to the canary
// business, creates a tiny CASH test order, re-POSTs the SAME idempotency key (confirms dedup), and voids it. Exits 0
// on a working checkout (the void is best-effort — a paid void needs an approver PIN, A494; without CANARY_PIN it 403s,
// which is NOT a canary failure), 1 on a real break. Prints the human line, then `CANARY_RESULT=<json>` on the last
// line for the workflow (canary.yml) to record an ops event and alert. Cash only — no money ever moves.
//
// Env: CANARY_API_URL, CANARY_EMAIL, CANARY_PASSWORD (required); CANARY_PIN (optional, for the cleanup void);
//      CANARY_SLOW_MS (optional, default 4000).
import { buildOrderBody, checkDedup, summarise } from './canaryLib.mjs';

const API = (process.env.CANARY_API_URL || '').replace(/\/+$/, '');
const EMAIL = process.env.CANARY_EMAIL || '';
const PASSWORD = process.env.CANARY_PASSWORD || '';
const PIN = process.env.CANARY_PIN || '';
const SLOW_MS = Number(process.env.CANARY_SLOW_MS) || 4000;

const steps = [];
const add = (name, ok, detail = '') => { steps.push({ name, ok, detail }); return ok; };

async function api(method, path, token, body, idemKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idemKey) headers['X-Idempotency-Key'] = idemKey;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, data };
}

function finish(t0) {
  const elapsedMs = Date.now() - t0;
  const hard = steps.filter((s) => !s.soft);   // the cleanup void is soft — it never fails the run
  const result = summarise(hard, elapsedMs, SLOW_MS);
  console.log(result.line);
  console.log('CANARY_RESULT=' + JSON.stringify({ ...result, steps }));
  process.exit(result.ok ? 0 : 1);
}

async function run() {
  const t0 = Date.now();
  if (!API || !EMAIL || !PASSWORD) return add('config', false, 'CANARY_API_URL / CANARY_EMAIL / CANARY_PASSWORD not set') || finish(t0);

  const login = await api('POST', '/api/auth/login', null, { email: EMAIL, password: PASSWORD });
  if (!add('login', login.status === 200 && !!login.data?.accessToken, `HTTP ${login.status} ${login.data?.error ?? ''}`)) return finish(t0);
  const token = login.data.accessToken;

  const branches = await api('GET', '/api/branches', token);
  const list = Array.isArray(branches.data) ? branches.data : (branches.data?.branches ?? []);
  const branchId = list[0]?.id;
  if (!add('branch', !!branchId, 'no branch on the canary business')) return finish(t0);

  // Reuse the open shift if there is one, else open a throwaway one (an order can still post with shift_id null).
  let shiftId = null;
  const cur = await api('GET', '/api/shifts/current', token);
  if (cur.status === 200 && cur.data?.id) shiftId = cur.data.id;
  else { const o = await api('POST', '/api/shifts/open', token, { branch_id: branchId, opening_float: 0 }); shiftId = o.data?.id ?? null; }

  const idem = `canary-${process.env.GITHUB_RUN_ID ?? 'local'}-${Date.now()}`;
  const body = buildOrderBody({ branchId, shiftId, orderNumber: `CANARY-${Date.now()}` });

  const first = await api('POST', '/api/orders', token, body, idem);
  if (!add('create', [200, 201].includes(first.status) && !!first.data?.orderId, `HTTP ${first.status} ${JSON.stringify(first.data).slice(0, 140)}`)) return finish(t0);
  const orderId = first.data.orderId;

  const second = await api('POST', '/api/orders', token, body, idem);   // same body + same key → must dedup
  const dedup = checkDedup({ orderId }, second.data);
  add('dedup', dedup.ok, dedup.why);

  // Best-effort cleanup void (also exercises the void path). A paid void needs an approver PIN (A494); without one the
  // server answers 403 — recorded, never a canary failure, because the checkout itself worked.
  const v = await api('POST', `/api/orders/${orderId}/void`, token, { reason: 'checkout canary', ...(PIN ? { pin: PIN, override_pin: PIN } : {}) });
  steps.push({ name: 'void (cleanup)', ok: true, soft: true, detail: v.status === 200 ? 'voided' : `left for pruning (HTTP ${v.status}${PIN ? '' : ' — set CANARY_PIN to auto-void'})` });

  return finish(t0);
}

run().catch((e) => { steps.push({ name: 'exception', ok: false, detail: String(e?.message ?? e) }); finish(Date.now()); });
