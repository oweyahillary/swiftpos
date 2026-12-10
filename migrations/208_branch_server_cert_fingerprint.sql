-- 208_branch_server_cert_fingerprint.sql — SCOPE-SERVER-HANDOVER Slice B: a cloud-attested branch-server cert fingerprint.
--
-- Today a branch server mints its OWN self-signed TLS certificate (apps/desktop lanTls.ts) and every till PINS it (trust
-- on first use, then closed). When a different machine is promoted to server after a failover it presents a FRESH
-- certificate, so every till refuses it as "the branch server's identity changed" and a human must re-pin each one by hand.
--
-- This makes the current server certificate a BRANCH-LEVEL FACT the cloud attests. When a confirmed branch server reports
-- its certificate's SHA-256 fingerprint (X-Node-Cert-Fp on its sync; deviceRole.confirmServingRole writes it here), it is
-- stored on the branch. A peer that then meets a server with a NEW certificate reads this attested fingerprint and, only if
-- the server's actual certificate hashes to it, re-pins by itself (apps/desktop nodeFollow.ts). Trust moves from blind TOFU
-- to cloud-attested TOFU: with the cloud unreachable the peer still refuses (today's behaviour), so a bug here can never
-- silently trust a wrong certificate, and can never lock a branch out worse than today.
--
--   server_cert_fp            — the current server certificate's SHA-256 (64 hex), or NULL (none attested yet).
--   server_cert_fp_generation — bumped each time the fingerprint CHANGES (audit + ordering; a re-attest of the same value
--                               does not bump it).
--   server_cert_fp_updated_at — when it last changed.
--   server_cert_fp_device     — the device_id that last attested it (audit).
--
-- The fingerprint is PUBLIC (the certificate is handed to anyone on /node/tls) — nothing secret is stored. Additive,
-- idempotent, reversible (DROP the four columns). Slice D's portal "decommission" will CLEAR these; until then the next
-- confirmed server simply overwrites them on its next sync (rotate-on-confirm covers every planned promotion).

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS server_cert_fp            text,
  ADD COLUMN IF NOT EXISTS server_cert_fp_generation integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS server_cert_fp_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS server_cert_fp_device     text;

COMMENT ON COLUMN public.branches.server_cert_fp IS
  'SCOPE-SERVER-HANDOVER Slice B: the branch server''s current TLS certificate fingerprint (SHA-256 hex), attested by the confirmed server on sync (deviceRole.confirmServingRole). A peer auto-re-pins a new cert only if it hashes to this. Public; NULL = none attested.';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('208_branch_server_cert_fingerprint',
        'SCOPE-SERVER-HANDOVER Slice B: branches.server_cert_fp (+generation/updated_at/device) — the cloud-attested branch-server certificate fingerprint a promoted node publishes and peers auto-re-pin against')
ON CONFLICT (version) DO NOTHING;
