/**
 * billingSnapshotAdmin.ts — #5a (docs/SCOPE-OBSERVABILITY.md §4): the admin System page's cloud-billing snapshot.
 *
 *   GET /api/admin/billing-snapshot   { snapshot: { businesses, paying, trial, lapsed, desktopOnly, mrrKes,
 *                                       perBranchBusinesses, paidBranches, customExcluded }, currency: 'KES',
 *                                       generatedAt }
 *
 * The folding is PURE in lib/billingSnapshotView.ts; this maps each governed business's cloud facts (governedFacts +
 * cloudStanding, which is memoised ~30 min and shared with the billing job — so this adds no cold reads on the quiet
 * path) into those inputs. On demand only, never in the watchdog loop. The MRR is an ESTIMATE in KES (see the view).
 *
 * Super admins only (requireAdmin + requireSuperAdmin), read only — the same gate as the metrics and ops reads.
 * Mounted at /admin/billing-snapshot BEFORE the catch-all /admin (routes/index.ts).
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminAuth';
import { governedFacts, cloudStanding } from '../lib/cloudPlan';
import { buildBillingSnapshot, type SnapshotFact } from '../lib/billingSnapshotView';

const router = safeRouter();
const unavailable = { error: 'The billing snapshot is not available right now.', code: 'BILLING_SNAPSHOT_UNAVAILABLE' };

router.use(requireAdmin, requireSuperAdmin);

router.get('/', async (_req, res) => {
  const now = Date.now();
  try {
    const facts = await governedFacts(now);   // memoised ~30 min, shared with the billing job — no cold read here
    const input: SnapshotFact[] = [];
    for (const [businessId, f] of facts) {
      const s = cloudStanding(f, now);
      input.push({
        businessId,
        suspended: f.suspended,
        syncRefused: s.syncRefused,
        trial: s.trial,
        desktopOnly: !!s.desktopOnly?.is,
        plan: f.plan ? { amount: f.plan.amount, period: f.plan.period } : null,
        paidUntil: s.paidUntil,
        branches: (f.branchPlans ?? []).map((b) => ({ amount: b.amount, period: b.period, paidUntil: b.paid_until, webOff: !!b.web_off })),
      });
    }
    res.json({ snapshot: buildBillingSnapshot(input, now), currency: 'KES', generatedAt: new Date(now).toISOString() });
  } catch {
    res.status(503).json(unavailable);
  }
});

export default router;
