/**
 * nodeTabsMirror.ts — the PEER side of the open-tabs mirror (reliability backlog #5).
 *
 * A desktop peer keeps a read-only shadow of the branch server's open held orders so that, if the server crashes and
 * this peer is PROMOTED (tech:promoteToNode — which only runs when the old server is unreachable, so it can't pull then),
 * the promoted node already holds the branch's open floor orders instead of coming up empty. This is the same safety
 * pattern as the roster, which a peer likewise holds continuously via sync.
 *
 * The signal is the LAN doorbell's `tabs` cursor: when a tab changes on the server the peer re-pulls GET /node/tabs and
 * REPLACES its whole-branch shadow (nodeTabs.replaceBranchTabs) — a full snapshot, so opens, edits, charges and clears
 * all land. No cursors to track (the snapshot is idempotent); the doorbell only tells the peer WHEN. A node never mirrors
 * (it is the source of truth), and a till with no branch server does nothing.
 *
 * Thin orchestration over injected-by-import deps (deviceConfig / nodeClient / localDb / nodeTabs) so index.ts can wire
 * it to the doorbell's pullTabs and tests can drive it with shims.
 */
import { getDeviceConfig, isNodeRole } from './deviceConfig';
import { fetchTabsFromNode } from './nodeClient';
import { getLocalDb } from './localDb';
import { replaceBranchTabs, type TabRow } from './nodeTabs';
import { logLine } from './logFile';

/** True for a desktop peer (a till with a branch server), which is the only device that mirrors and can be promoted. */
function isPeer(): boolean {
  const cfg = getDeviceConfig();
  return !!cfg?.node_url && !isNodeRole(cfg?.device_role);
}

/**
 * Pull the branch's open tabs once and replace the local shadow. A no-op (returns false) for a node, a standalone till,
 * or when the node did not answer — a failed pull leaves the existing shadow untouched, and the next doorbell ring (or
 * the fallback beat) retries. Never throws. Returns true when a snapshot was applied.
 */
export async function pullTabsOnce(): Promise<boolean> {
  if (!isPeer()) return false;
  const branchId = getDeviceConfig()?.branch_id ?? '';
  if (!branchId) return false;
  let rows: any[] | null;
  try { rows = await fetchTabsFromNode(); } catch { rows = null; }
  if (!rows) return false;   // unreachable / refused / malformed — keep what we have, retry next ring
  try {
    replaceBranchTabs(getLocalDb(), branchId, rows as TabRow[]);
    return true;
  } catch (err: any) {
    logLine('node', `could not mirror the branch's open tabs: ${err?.message ?? err}`);
    return false;
  }
}
