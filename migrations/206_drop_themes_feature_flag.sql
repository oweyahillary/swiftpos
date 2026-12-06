-- 206_drop_themes_feature_flag.sql — retire the per-business Themes master switch rows.
--
-- The Themes master switch (feature_flags key 'themes', A323) is fully retired, the same way the Analytics switch was in
-- migration 205. Entitlement moved per branch to branch_cloud_plans.premium in migration 193 (access-preserving backfill);
-- pos.ts reads featureBranches(…, 'themes') and business.ts's businessHasThemes via anyBranchHasFeature; the server gate
-- (themesEnabled) and the admin toggle are gone, and no code reads these rows any more. Migration 193 deliberately KEPT
-- them as a rollback crutch; A624/A627 has been live and stable in prod since 2026-11-30, so this is that cleanup. Delete
-- the rows so the cloud carries no leftover switch.
--
-- Idempotent: a re-run deletes nothing. Data only — no schema change. (Attendance rows are left: it is still read live by
-- the dashboard nav.)

DELETE FROM public.feature_flags WHERE key = 'themes';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('206_drop_themes_feature_flag', 'Retire the per-business Themes master switch rows (feature_flags key themes) — entitlement is per branch (branch_cloud_plans.premium) since migration 193, like the Analytics switch dropped in migration 205')
ON CONFLICT (version) DO NOTHING;
