-- 207_drop_attendance_feature_flag.sql — retire the per-business Attendance master switch rows.
--
-- The Attendance master switch (feature_flags key 'attendance', A599) is fully retired, the same way analytics (205) and
-- themes (206) were. Entitlement moved per branch to branch_cloud_plans.premium in migration 193 (access-preserving
-- backfill); the attendance route, the /clock PIN gate (routes/staff.ts), attendanceStaffChanged and pos/init's
-- attendanceDevice all read featureBranches(…, 'attendance') now, and /api/flags reports it from anyBranchHasFeature — no
-- code reads these rows any more. Migration 193 deliberately KEPT them as a rollback crutch; A624/A627 has been live and
-- stable in prod since 2026-11-30, so this is that cleanup. Delete the rows so the cloud carries no leftover switch.
--
-- Idempotent: a re-run deletes nothing. Data only — no schema change. (This is the last of the three A624 master switches.)

DELETE FROM public.feature_flags WHERE key = 'attendance';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('207_drop_attendance_feature_flag', 'Retire the per-business Attendance master switch rows (feature_flags key attendance) — entitlement is per branch (branch_cloud_plans.premium) since migration 193, like analytics (205) and themes (206)')
ON CONFLICT (version) DO NOTHING;
