-- 205_drop_analytics_feature_flag.sql — A624 Phase 5: remove the retired per-business Analytics master switch rows.
--
-- The Analytics master switch (feature_flags key 'analytics', A549) is fully retired. Entitlement moved per branch to
-- branch_cloud_plans.premium in migration 193 (access-preserving backfill), the server gate (analyticsEnabled) and the
-- admin toggle are gone, and no code reads these rows any more. Migration 193 deliberately KEPT them as a rollback crutch
-- ("a later cleanup migration drops them once no code reads them"); A624/A627 has been live and stable in prod since
-- 2026-11-30, so this is that cleanup. Delete the rows so the cloud carries no leftover switch.
--
-- Idempotent: a re-run deletes nothing. Data only — no schema change. (Themes/attendance rows are left: themes is dead the
-- same way but out of scope here; attendance is still read live by the dashboard nav.)

DELETE FROM public.feature_flags WHERE key = 'analytics';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('205_drop_analytics_feature_flag', 'A624 Phase 5: deleted the retired per-business Analytics master switch rows (feature_flags key analytics) — entitlement is per branch (branch_cloud_plans.premium) since migration 193')
ON CONFLICT (version) DO NOTHING;
