/**
 * errorsAdmin.ts — in-house error details (docs/SCOPE-OBSERVABILITY.md): the admin portal's System page reads the
 * recent 5xx faults the server kept (public.error_events, migration 211).
 *
 *   GET /api/admin/errors?limit=   the most-recently-seen faults first:
 *                                  { errors: [{ fingerprint, first_seen, last_seen, count, message, stack, path, method, status }] }
 *
 * Super admins only (requireAdmin + requireSuperAdmin), read only — the same gate as the ops System page
 * (opsAdmin.ts) and the metrics charts (metricsAdmin.ts). Mounted at /admin/errors BEFORE the catch-all /admin.
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminAuth';
import { readErrors } from '../lib/errorEvents';

const router = safeRouter();
const unavailable = { error: 'Error details are not available right now (migration 211?).', code: 'ERRORS_UNAVAILABLE' };

router.use(requireAdmin, requireSuperAdmin);

router.get('/', async (req, res) => {
  const limitIn = Number(req.query.limit);
  const limit = Number.isFinite(limitIn) && limitIn > 0 ? Math.min(limitIn, 500) : 100;
  try {
    const errors = await readErrors({ limit });
    res.json({ errors });
  } catch {
    res.status(503).json(unavailable);
  }
});

export default router;
