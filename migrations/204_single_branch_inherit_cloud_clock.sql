-- 204_single_branch_inherit_cloud_clock.sql — branch-billing-clock-drift fix (2026-11-30)
--
-- A612 bills the cloud PER BRANCH: once a business has any branch_cloud_plans row, the web gate (lib/cloudPlan.ts
-- accessRefusal → branchPause/allPaused) reads the BRANCH paid-until and IGNORES businesses.web_access_expires_at.
-- Migration 182 SNAPSHOTTED web_access_expires_at into every branch row once (ON CONFLICT DO NOTHING), but the admin
-- business-level renewal ("Set expiry" / "Record payment", routes/admin.ts + cloudPlanAdmin.ts) moves only the BUSINESS
-- date. So the branch date went stale and the client was wrongly locked out of the web dashboard — "Your ZapTill cloud
-- access is paused" — while the business was really still in grace (TJS PIZZA, 2026-11-30: branch paid_until 2026-10-31,
-- business 2026-11-27).
--
-- The real model (owner, 2026-11-30 — a MIX): a branch is billed SEPARATELY only when it has its OWN paid-until; a row
-- with paid_until NULL now INHERITS the business clock (lib/cloudPlan.ts branchFactsFor, same release). A SINGLE-branch
-- business cannot be "billed per branch" in any meaningful sense — the branch IS the business — so clear its snapshot here
-- so it inherits the business clock and can NEVER drift again. Multi-branch businesses are left untouched (they may be
-- genuinely per-branch; ZapTill puts a branch back on the business clock by clearing its date from the per-branch billing
-- screen).
--
-- Data only, idempotent, no schema change. premium / package / own_prices / web_off are untouched — per-branch FEATURES
-- keep working; only the per-branch CLOCK is cleared for single-branch clients.

UPDATE public.branch_cloud_plans bcp
SET    paid_until  = NULL,
       billing_from = NULL,
       updated_by  = 'migration 204 (single-branch inherits business clock)',
       updated_at  = now()
WHERE  (bcp.paid_until IS NOT NULL OR bcp.billing_from IS NOT NULL)
  AND  bcp.business_id IN (
         SELECT business_id FROM public.branches GROUP BY business_id HAVING count(*) = 1
       );

INSERT INTO public.schema_migrations (version, notes)
VALUES ('204_single_branch_inherit_cloud_clock',
        'branch-billing-clock-drift: single-branch businesses'' branch_cloud_plans paid_until/billing_from cleared so they inherit the business cloud clock (no drift when renewed at the business level); multi-branch left as-is')
ON CONFLICT (version) DO NOTHING;
