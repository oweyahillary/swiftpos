/**
 * nodePromoteGate.ts — SCOPE-SERVER-HANDOVER Slice D, gate 1: may this machine be promoted to the
 * branch server right now?  (PURE, no I/O.)
 *
 * A promotion must be AUTHORISED first: the owner decommissions the current server from the
 * dashboard (Fleet → Hand over), which opens a handover window on the branch (role_change_allowed_
 * until). Without one, a promotion would quietly put a SECOND server on the branch — the split-brain
 * this gate exists to stop. It composes with (does not replace) the A22 LAN-reachability guard in
 * ipc/tech.ts, which separately refuses while the current server still answers on the LAN.
 *
 * The decision is over the branch's serving status (read DIRECT from the cloud by the caller) and
 * this machine's own device id:
 *   - serving === null  → the cloud could not be reached, so we cannot adjudicate. ALLOW, falling
 *                         back to today's behaviour (A22 is the only gate; the Slice A self-demote
 *                         backstops a zombie if the old box returns). Refusing here would lock a
 *                         branch with no internet out of promoting a replacement — worse than today.
 *   - a DIFFERENT device is the confirmed server AND no handover window is open → REFUSE: the owner
 *                         must decommission it in the dashboard first.
 *   - otherwise (no confirmed server yet — a first-ever setup; or the cloud already names THIS
 *                         machine; or a window is open) → ALLOW.
 */
export type ServingStatus = { confirmedServerDeviceId: string | null; handoverWindowOpen: boolean } | null;
export type PromoteGate = { ok: true } | { ok: false; code: 'no_handover'; reason: string };

export function decidePromotionAllowed(a: { serving: ServingStatus; myDeviceId: string | null }): PromoteGate {
  const { serving, myDeviceId } = a;
  if (!serving) return { ok: true };                                  // cloud unreachable → today's behaviour (A22 guards; gate-3 backstops)
  const incumbent = serving.confirmedServerDeviceId;
  if (incumbent && incumbent !== myDeviceId && !serving.handoverWindowOpen) {
    return {
      ok: false,
      code: 'no_handover',
      reason: 'This branch already has a server. Decommission it from the dashboard first ' +
              '(Terminals → the current branch server → Hand over), then promote this machine.',
    };
  }
  return { ok: true };                                                // no incumbent (first setup), it's us, or a window is open
}
