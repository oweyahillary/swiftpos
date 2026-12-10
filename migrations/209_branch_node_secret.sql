-- 209_branch_node_secret.sql — SCOPE-SERVER-HANDOVER Slice C: a cloud-held branch LAN access code.
--
-- Every /node/* request on the branch LAN carries a shared secret (X-Node-Secret; apps/desktop nodeServer.ts). Today each
-- server MINTS its own on first start (deviceConfig.ensureNodeSecret) and a peer receives it in its join grant. That works
-- while one machine stays the server — but when a BRAND-NEW machine (never a peer, so holding no branch secret) is set up
-- as the server, it mints a FRESH code and every existing till must be re-keyed by hand.
--
-- This makes the branch access code a BRANCH-LEVEL FACT the cloud holds, established ONCE. The first confirmed server
-- publishes its code here (claim, first-writer-wins); any later server (a promotion, or a replacement box) ADOPTS the
-- branch's existing code instead of minting a divergent one (apps/desktop syncEngine.reconcileBranchNodeSecret), so the
-- tills that already hold it keep authenticating with no re-key.
--
--   node_secret          — the branch's shared LAN access code, or NULL (none established yet).
--   node_secret_set_at   — when it was first established (audit).
--   node_secret_device   — the device_id that established it (audit).
--
-- The code is a LAN bearer credential, not a password: it only guards /node/* on the shop LAN, and every branch device
-- already holds it. It is written ONCE (never rotated here — a change would strand every peer mid-trade) and read only by
-- the branch's own authenticated devices (self-scoped). Additive, idempotent, reversible (DROP the three columns). Slice D's
-- portal "decommission" will clear it alongside the server certificate fingerprint when a branch is deliberately re-keyed.

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS node_secret        text,
  ADD COLUMN IF NOT EXISTS node_secret_set_at timestamptz,
  ADD COLUMN IF NOT EXISTS node_secret_device text;

COMMENT ON COLUMN public.branches.node_secret IS
  'SCOPE-SERVER-HANDOVER Slice C: the branch''s shared LAN access code (X-Node-Secret), established ONCE by the first confirmed server and adopted by any later/replacement server (syncEngine.reconcileBranchNodeSecret) so tills need no re-key. Read only by the branch''s own devices; NULL = none established.';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('209_branch_node_secret',
        'SCOPE-SERVER-HANDOVER Slice C: branches.node_secret (+set_at/device) — the cloud-held branch LAN access code a replacement/promoted server adopts instead of minting a divergent one')
ON CONFLICT (version) DO NOTHING;
