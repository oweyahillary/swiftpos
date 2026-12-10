/**
 * metricsAdmin.ts — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4): the admin portal's System page
 * reads the metrics time series (public.metrics, migration 210) the watchdog stores each run.
 *
 *   GET /api/admin/metrics/keys                           the metric keys this server records
 *   GET /api/admin/metrics/series?metric=&hours=&device=  one metric over the last `hours` (default 24, max 336),
 *                                                         oldest→newest: { metric, since, points: [{ ts, value, device_id }] }
 *
 * Super admins only (requireAdmin + requireSuperAdmin), read only — the same gate as the ops System page
 * (opsAdmin.ts). Mounted at /admin/metrics BEFORE the catch-all /admin (routes/index.ts).
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminAuth';
import { readSeries } from '../lib/metrics';
import { METRIC_KEYS } from '../lib/metricsSample';

const router = safeRouter();
const unavailable = { error: 'Metrics are not available right now (migration 210?).', code: 'METRICS_UNAVAILABLE' };
const MAX_HOURS = 24 * 14;   // the retention window — asking for more than we keep is pointless

router.use(requireAdmin, requireSuperAdmin);

router.get('/keys', (_req, res) => { res.json({ keys: METRIC_KEYS }); });

router.get('/series', async (req, res) => {
  const metric = String(req.query.metric ?? '').trim();
  if (!METRIC_KEYS.includes(metric)) { res.status(400).json({ error: `metric must be one of ${METRIC_KEYS.join(', ')}` }); return; }
  const hoursIn = Number(req.query.hours);
  const hours = Number.isFinite(hoursIn) && hoursIn > 0 ? Math.min(hoursIn, MAX_HOURS) : 24;
  const device = String(req.query.device ?? '').trim();
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  try {
    const points = await readSeries(metric, since, { deviceId: device || null });
    res.json({ metric, since, points });
  } catch {
    res.status(503).json(unavailable);
  }
});

export default router;
