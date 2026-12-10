/**
 * servingStatus.ts — who does the cloud say is a branch's server?  (PURE, no I/O.)
 *
 * SCOPE-SERVER-HANDOVER Slice A, gate 3. A desktop branch server that was decommissioned and
 * later reconnects — the "zombie": merely unplugged, a peer promoted in its place, then it comes
 * back — is still role 'node', still serving and still beaconing, so the branch now has TWO
 * servers (split-brain). One-server-per-branch is the cloud's to enforce (deviceRole.ts /
 * the `user_devices_one_server_per_branch` unique index). This turns a branch's serving-role
 * rows into the plain facts a device needs to decide, on the CLIENT, whether to stand itself
 * down. It does NOT decide, and it never writes — a read that grants is how a check stops being
 * one (see deviceRole.ts). The decision lives client-side in nodeSelfDemote.decideSelfDemote.
 */

export interface ServingRow {
  device_id: string;
  role_confirmed_at: string | null;
  role_change_allowed_until: string | null;
}

export interface ServingStatus {
  /** The branch this device is bound to (read from its own server-side row), or null if none. */
  branchId: string | null;
  /** The device_id the cloud currently confirms as this branch's server, or null if none. */
  confirmedServerDeviceId: string | null;
  /**
   * Is a handover window open on the confirmed server?  An open window means a role change is
   * legitimately in flight (e.g. a peer was just authorised to take over), so no one should
   * stand down on the strength of "someone else is confirmed" — the takeover is still landing.
   */
  handoverWindowOpen: boolean;
}

/**
 * Compute the serving facts for ONE branch from its approved node/office rows.
 *
 * There is at most one confirmed row (the unique index guarantees it); should more than one be
 * passed — a momentary race the index would reject — the first confirmed one is reported. The
 * handover window is read from that confirmed row, because the window is granted on the OUTGOING
 * (still-confirmed) incumbent (devices.ts `authorise-handover`), not on the newcomer.
 */
export function computeServingStatus(
  branchId: string | null,
  rows: ServingRow[],
  now: number = Date.now(),
): ServingStatus {
  if (!branchId) return { branchId: null, confirmedServerDeviceId: null, handoverWindowOpen: false };
  const confirmed = rows.find((r) => !!r.role_confirmed_at) ?? null;
  const handoverWindowOpen = !!(
    confirmed?.role_change_allowed_until &&
    new Date(confirmed.role_change_allowed_until).getTime() > now
  );
  return {
    branchId,
    confirmedServerDeviceId: confirmed ? confirmed.device_id : null,
    handoverWindowOpen,
  };
}
