-- 203_clear_stale_must_change_password.sql — current clients must NOT be force-prompted when the
-- forced-password-change-on-admin-reset fix lands.
--
-- This release makes an admin password reset reliably force a change: setOwnerPassword now stamps
-- users.must_change_password atomically on the owner's own row(s), replacing a fragile two-query dance that often lost
-- the force. So that the newly-reliable force only EVER affects owners reset from now on, clear any flag already
-- standing on existing users. After this, must_change_password is true only when a super-admin resets an owner's
-- password (or a brand-new client is onboarded) — never for a client already using the system.
-- Idempotent + data only — no schema change. Applied once (self-stamped below).

UPDATE public.users SET must_change_password = false WHERE must_change_password = true;

INSERT INTO public.schema_migrations (version, notes)
VALUES ('203_clear_stale_must_change_password', 'Forced-password-change fix: cleared any pre-existing must_change_password so current clients are not force-prompted; the flag is set only by a super-admin owner reset going forward')
ON CONFLICT (version) DO NOTHING;
