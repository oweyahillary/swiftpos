/**
 * metricsAdmin.ts — Observability Slice A (docs/SCOPE-OBSERVABILITY.md §4): the admin portal's System page
 * reads the metrics time series (public.metrics, migration 210) the watchdog stores each run.
 *
 *   GET /api/admin/metrics/keys                           the metric keys this server records
 *   GET /api/admin/metrics/series?metric=&hours=&device=  one metric over the last `hours` (default 24, max 336),
 *                                                         oldest→newest: { metric, since, points: [{ ts, value, device_id }] }
 *   GET /api/admin/metrics/fleet?days=                     the desktop/POS fleet — per business: plan tag, active POS
 *                                                         devices, last-seen, last-sync, app version, days traded in the
 *                                                         window. Includes desktop-only (non-web) clients, whose last-seen
 *                                                         still moves even though their sales never reach the cloud.
 *
 * Super admins only (requireAdmin + requireSuperAdmin), read only — the same gate as the ops System page
 * (opsAdmin.ts). Mounted at /admin/metrics BEFORE the catch-all /admin (routes/index.ts).
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminAuth';
import { supabase } from '../lib/supabase';
import { readSeries } from '../lib/metrics';
import { METRIC_KEYS } from '../lib/metricsSample';
import { readCloudFacts, cloudStanding } from '../lib/cloudPlan';
import {
  buildFleetRows, buildFleetSummary, buildVersionAdoption, buildFleetDetail,
  type FleetDeviceRow, type FleetDayRow, type FleetBusiness, type FleetStanding, type FleetDeviceDetailRow,
} from '../lib/fleetView';

const router = safeRouter();
const unavailable = { error: 'Metrics are not available right now (migration 210?).', code: 'METRICS_UNAVAILABLE' };
const MAX_HOURS = 24 * 14;   // the retention window — asking for more than we keep is pointless
const MAX_FLEET_DAYS = 90;

router.use(requireAdmin, requireSuperAdmin);

router.get('/keys', (_req, res) => { res.json({ keys: METRIC_KEYS }); });

router.get('/fleet', async (req, res) => {
  const daysIn = Number(req.query.days);
  const windowDays = Number.isFinite(daysIn) && daysIn > 0 ? Math.min(daysIn, MAX_FLEET_DAYS) : 30;
  const now = Date.now();
  const sinceDate = new Date(now - windowDays * 86_400_000).toISOString().slice(0, 10);
  try {
    // Every non-retired POS device. last_seen_at moves for a desktop-only client too (sign-in/catalogue survive the
    // backup cut), so this is the one usage signal that covers clients with no web licence.
    const { data: devRows, error: devErr } = await supabase
      .from('user_devices')
      .select('business_id, last_seen_at, last_sync_at, app_version, retired_at, status')
      .is('retired_at', null);
    if (devErr) throw devErr;
    const devices = (devRows ?? []) as FleetDeviceRow[];
    const bizIds = [...new Set(devices.map((d) => d.business_id).filter(Boolean))];
    if (!bizIds.length) { res.json({ since: sinceDate, windowDays, rows: [] }); return; }

    const [bizRes, dayRes] = await Promise.all([
      supabase.from('businesses').select('id, name').in('id', bizIds),
      supabase.from('business_days').select('business_id, business_date').in('business_id', bizIds).gte('business_date', sinceDate),
    ]);
    if (bizRes.error) throw bizRes.error;
    if (dayRes.error) throw dayRes.error;

    // Standings for exactly these businesses (readCloudFacts, not governedFacts: it covers desktop-only clients too, so
    // they tag as 'Desktop-only' and not 'Unknown').
    const facts = await readCloudFacts(bizIds);
    const standings = new Map<string, FleetStanding>();
    for (const id of bizIds) {
      const f = facts.get(id);
      if (f && !f.suspended) standings.set(id, cloudStanding(f, now) as FleetStanding);
    }

    const rows = buildFleetRows((bizRes.data ?? []) as FleetBusiness[], devices, (dayRes.data ?? []) as FleetDayRow[], standings);
    // The stat row and the version-adoption split are both folded from the SAME device rows — no extra read.
    res.json({ since: sinceDate, windowDays, rows, summary: buildFleetSummary(devices, now), versions: buildVersionAdoption(devices, now) });
  } catch {
    res.status(503).json(unavailable);
  }
});

// #3: one client's detail, lazy-fetched when a fleet row is opened — its devices (platform, version, last seen/sync),
// its sync-lag series, days traded and plan tag. On demand, so it costs nothing until a super admin clicks a row.
router.get('/fleet/:businessId', async (req, res) => {
  const businessId = String(req.params.businessId ?? '').trim();
  if (!businessId) { res.status(400).json({ error: 'businessId required' }); return; }
  const hoursIn = Number(req.query.hours);
  const hours = Number.isFinite(hoursIn) && hoursIn > 0 ? Math.min(hoursIn, MAX_HOURS) : 24 * 7;
  const now = Date.now();
  const daySince = new Date(now - 30 * 86_400_000).toISOString().slice(0, 10);
  const lagSince = new Date(now - hours * 3_600_000).toISOString();
  try {
    const { data: devRows, error: devErr } = await supabase
      .from('user_devices')
      .select('id, business_id, last_seen_at, last_sync_at, app_version, retired_at, status')
      .eq('business_id', businessId);
    if (devErr) throw devErr;
    const devices = (devRows ?? []) as FleetDeviceDetailRow[];

    const [bizRes, dayRes] = await Promise.all([
      supabase.from('businesses').select('id, name').in('id', [businessId]),
      supabase.from('business_days').select('business_id, business_date').eq('business_id', businessId).gte('business_date', daySince),
    ]);
    if (bizRes.error) throw bizRes.error;
    if (dayRes.error) throw dayRes.error;
    const business = (((bizRes.data ?? []) as FleetBusiness[])[0]) ?? { id: businessId, name: null };

    const facts = await readCloudFacts([businessId]);
    const f = facts.get(businessId);
    const standing = f && !f.suspended ? (cloudStanding(f, now) as FleetStanding) : null;

    const detail = buildFleetDetail(business, devices, (dayRes.data ?? []) as FleetDayRow[], standing, now);
    const lag = await readSeries('sync.lag_seconds', lagSince, { businessId });
    res.json({ detail, lag, hours, windowDays: 30 });
  } catch {
    res.status(503).json(unavailable);
  }
});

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
