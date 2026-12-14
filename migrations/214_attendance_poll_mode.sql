-- Migration 214 — Attendance: how each device is read (A599 · cloud-direct over the internet)
--
-- Owner, 2026-12-14: the branch server on the shop LAN stays the PRIMARY way to read a ZKTeco device (unchanged, the
-- default for every device). This adds a SECOND, optional way: the CLOUD reads the device directly over the internet at
-- its public address, with no branch server involved (the server cron job jobs/attendanceCloudPull.ts does the pulling).
--
--   poll_mode = 'branch_server'  the branch server pulls it (routes/attendance.ts /node/* — the only mode before today);
--                                the default, so every existing device keeps its current behaviour.
--             = 'cloud_direct'   the cloud polls it directly over its public IP (jobs/attendanceCloudPull.ts).
--
-- The branch server's GET /node/config lists only the branch_server devices, so a device is pulled by exactly one side —
-- the two never both poll the same device. The web is still the only place a device is added, and one device per branch
-- (migration 183) still holds whatever the mode.
--
-- Additive, idempotent; nothing existing changes meaning (the column defaults to the old behaviour). Reversible:
--   ALTER TABLE public.attendance_devices DROP COLUMN poll_mode;

ALTER TABLE public.attendance_devices ADD COLUMN IF NOT EXISTS poll_mode text NOT NULL DEFAULT 'branch_server';
ALTER TABLE public.attendance_devices DROP CONSTRAINT IF EXISTS attendance_devices_poll_mode_check;
ALTER TABLE public.attendance_devices ADD CONSTRAINT attendance_devices_poll_mode_check
  CHECK (poll_mode IN ('branch_server', 'cloud_direct'));

COMMENT ON COLUMN public.attendance_devices.poll_mode IS
  '214 (A599): who reads this device. branch_server (default) = the branch server on the LAN (/node/*); cloud_direct = the cloud polls it over the internet at its public address (jobs/attendanceCloudPull.ts). /node/config lists branch_server devices only.';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('214_attendance_poll_mode', 'A599: attendance device poll_mode (branch_server default | cloud_direct) - the cloud can read a device directly over its public IP; the branch server stays primary and /node/config lists branch_server devices only')
ON CONFLICT (version) DO NOTHING;
