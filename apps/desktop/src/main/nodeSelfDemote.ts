/**
 * nodeSelfDemote.ts — SCOPE-SERVER-HANDOVER Slice A, gate 3: a decommissioned branch server
 * stands itself down on reconnect instead of fighting the new one.
 *
 * The failover story: a branch server dies, the owner opens a handover window, a peer till is
 * promoted and becomes the branch's confirmed server. If the old box later comes back — merely
 * unplugged, not dead — it is still role 'node', still serving and still beaconing, and the branch
 * now has TWO servers (split-brain). The A22 promote-time guard stops a SECOND promotion while the
 * old box still answers on the LAN; this is the other half — the old box, once it can reach the
 * cloud again, learns the cloud no longer names it and voluntarily steps down.
 *
 * The decision is the cloud's: one-server-per-branch is enforced there (deviceRole.ts). This only
 * ever demotes on an AUTHORITATIVE answer that a DIFFERENT device is the confirmed server with no
 * handover window open. It is deliberately fail-safe:
 *   - a read failure / offline / an unconfirmed-but-no-incumbent branch → keep serving;
 *   - a handover window still open (a takeover in flight — e.g. the just-promoted box before its
 *     own first confirming sync, when the cloud still shows the old incumbent) → keep serving.
 * A branch must never be left serverless by a transient blip, and a freshly promoted server must
 * never demote itself while its own takeover is still landing.
 */
import { getDeviceConfig, saveDeviceConfig, isNodeRole } from './deviceConfig';
import { stopNodeServer } from './nodeServer';
import { fetchServingStatus } from './syncEngine';
import { logLine } from './logFile';

/** How often a branch server asks the cloud whether it is still the branch's server. Node-only. */
export const SELF_DEMOTE_CHECK_MS = 60_000;

export interface ServingStatusFacts {
  branchId: string | null;
  confirmedServerDeviceId: string | null;
  handoverWindowOpen: boolean;
}

/**
 * PURE. Should this node yield the branch-server role?  TRUE only when the cloud authoritatively
 * names a DIFFERENT device as this branch's confirmed server and no handover window is open.
 */
export function decideSelfDemote(args: {
  localRole: string | null | undefined;
  myDeviceId: string | null | undefined;
  status: ServingStatusFacts | null;
}): boolean {
  const { localRole, myDeviceId, status } = args;
  if (!isNodeRole(localRole)) return false;      // only a serving node steps down
  if (!status) return false;                     // no authoritative answer → keep serving
  if (status.handoverWindowOpen) return false;   // a takeover is in flight → hands off
  const held = status.confirmedServerDeviceId;
  if (!held) return false;                       // nobody else confirmed → keep serving
  if (!myDeviceId) return false;                 // can't compare → keep serving (fail-safe)
  return held !== myDeviceId;                    // a DIFFERENT device is the server → yield
}

export interface SelfDemoteDeps {
  getConfig: () => { device_role?: string | null; device_id?: string | null } | null | undefined;
  fetchStatus: () => Promise<ServingStatusFacts | null>;
  stopServer: () => void;
  saveConfig: (patch: { device_role: 'till' }) => void;
  log: (line: string) => void;
}

/**
 * Orchestration (deps injected for the headless test). Reads the cloud's serving facts and, iff
 * decideSelfDemote says so, stops serving (stopNodeServer also drops the LAN beacon) and becomes a
 * plain till — which then finds the current server over the LAN, exactly as any other till does.
 * Returns true iff it stepped down. Never throws. No cloud call is made unless this PC is a node.
 */
export async function selfDemoteIfYielded(deps: SelfDemoteDeps): Promise<boolean> {
  try {
    const cfg = deps.getConfig();
    if (!isNodeRole(cfg?.device_role)) return false;   // cheap guard first: a till makes no cloud call
    const status = await deps.fetchStatus();
    if (!decideSelfDemote({ localRole: cfg?.device_role, myDeviceId: cfg?.device_id, status })) return false;
    deps.log(
      `branch server standing down: the cloud now names ${status!.confirmedServerDeviceId} as this ` +
      `branch's server, not this machine — stopping serving and becoming a till (it will find the current server).`,
    );
    deps.stopServer();                  // closes the LAN listener AND the beacon (stopNodeServer → stopBeacon)
    deps.saveConfig({ device_role: 'till' });
    return true;
  } catch { return false; }
}

/** The wired tick (index.ts startBranchTimers, every SELF_DEMOTE_CHECK_MS). */
export async function nodeSelfDemoteTick(): Promise<boolean> {
  return selfDemoteIfYielded({
    getConfig: () => getDeviceConfig() as any,
    fetchStatus: fetchServingStatus,
    stopServer: stopNodeServer,
    saveConfig: (patch) => saveDeviceConfig(patch as any),
    log: (l) => logLine('node', l),
  });
}
