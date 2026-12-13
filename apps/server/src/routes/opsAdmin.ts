/**
 * opsAdmin.ts — A525: the admin portal's System page reads the ops events (public.ops_events, migration 149).
 *
 *   GET /api/admin/ops/events?kind=&status=&page=&size=   newest first, a page at a time
 *                                                         ({ events, total, page, size, statusCounts }); statusCounts is
 *                                                         the OK/WARN/FAIL breakdown for the kind group (ignores status)
 *   GET /api/admin/ops/summary                            the latest start, deploy check and dependency scan, and what
 *                                                         this server runs now (live: commit, started_at); A528: traffic
 *                                                         since start (lib/trafficStats.ts)
 *
 * Super admins only (requireAdmin + requireSuperAdmin) — an agent and a business's own token are refused. Read only.
 * Owner, 2026-10-17: "these results are written to the db and I can read through".
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminAuth';
import { supabase } from '../lib/supabase';
import { buildInfo, OPS_KINDS, OPS_STATUSES, CANARY_HEARTBEAT_SOURCE } from '../lib/opsEvents';
import { trafficSnapshot } from '../lib/trafficStats';   // A528

const router = safeRouter();
const COLS = 'id, kind, status, commit, title, details, source, created_at';
const SIZES = [10, 20, 25, 50, 100];   // 10/20 added so the System page's History can default to a short list
const unavailable = { error: 'Ops events are not available right now (migration 149?).', code: 'OPS_EVENTS_UNAVAILABLE' };

router.use(requireAdmin, requireSuperAdmin);

router.get('/events', async (req, res) => {
  const kind = String(req.query.kind ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  if (kind && !(OPS_KINDS as readonly string[]).includes(kind)) { res.status(400).json({ error: `kind must be one of ${OPS_KINDS.join(', ')}` }); return; }
  if (status && !(OPS_STATUSES as readonly string[]).includes(status)) { res.status(400).json({ error: `status must be one of ${OPS_STATUSES.join(', ')}` }); return; }
  const sizeIn = Number(req.query.size);
  const size = SIZES.includes(sizeIn) ? sizeIn : 50;
  const pageIn = Math.floor(Number(req.query.page));
  const page = Number.isFinite(pageIn) && pageIn >= 1 ? Math.min(pageIn, 10_000) : 1;

  // The breakdown by status for THIS group (the kind tab), ignoring the status sub-filter — so the System page
  // can show "OK / WARN / FAIL" counts per group and let the user drill into one. Three head reads (counts only,
  // no rows), run with the page read. The pager's total is derived from them: the group's sum, or the chosen
  // status's count when one is selected — so no separate total read is needed.
  // The checkout canary's liveness heartbeats (source CANARY_HEARTBEAT_SOURCE) are a tile on this page, not History —
  // hide them here so the feed shows only real events, including the canary's own break/recover transitions. `source`
  // is NOT NULL, so .neq never trips the three-valued-logic trap that would drop other rows.
  const countFor = (st: string) => {
    let q = supabase.from('ops_events').select('id', { count: 'exact', head: true }).eq('status', st).neq('source', CANARY_HEARTBEAT_SOURCE);
    if (kind) q = q.eq('kind', kind);
    return q;
  };
  const from = (page - 1) * size;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pageQuery: any = supabase.from('ops_events').select(COLS).neq('source', CANARY_HEARTBEAT_SOURCE);
  if (kind) pageQuery = pageQuery.eq('kind', kind);
  if (status) pageQuery = pageQuery.eq('status', status);
  const [okc, warnc, failc, pageRes] = await Promise.all([
    countFor('ok'), countFor('warn'), countFor('fail'),
    pageQuery.order('created_at', { ascending: false }).range(from, from + size - 1),
  ]);
  if (okc.error || warnc.error || failc.error || pageRes.error) { res.status(503).json(unavailable); return; }
  const statusCounts = { ok: Number(okc.count ?? 0), warn: Number(warnc.count ?? 0), fail: Number(failc.count ?? 0) };
  const total = status
    ? (statusCounts[status as keyof typeof statusCounts] ?? 0)
    : statusCounts.ok + statusCounts.warn + statusCounts.fail;
  res.json({ events: pageRes.data ?? [], total, page, size, statusCounts });
});

router.get('/summary', async (_req, res) => {
  const latest = async (kind: string) => {
    const { data, error } = await supabase.from('ops_events').select(COLS).eq('kind', kind)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data ?? null;
  };
  try {
    const [boot, deploy_check, vuln_scan] = await Promise.all([latest('boot'), latest('deploy_check'), latest('vuln_scan')]);
    // A589: the last weekly backup and the last outage the external check saw (a cloud before migration 174: none).
    // Slice B: the last checkout-canary run (heartbeat or transition — latest of either), for the "checked N min ago" tile.
    const [backup, uptime, canary] = await Promise.all([latest('backup').catch(() => null), latest('uptime').catch(() => null), latest('canary').catch(() => null)]);
    // A528: what this server has answered since it started, and what the polled answers cost the database.
    res.json({ live: buildInfo(), boot, deploy_check, vuln_scan, backup, uptime, canary, traffic: trafficSnapshot() });
  } catch {
    // The page still says what this server runs, even before migration 149.
    res.status(503).json({ ...unavailable, live: buildInfo(), traffic: trafficSnapshot() });
  }
});

export default router;
