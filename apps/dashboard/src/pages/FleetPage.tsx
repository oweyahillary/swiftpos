/**
 * FleetPage — is every terminal healthy right now?
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * Tills are updated by replacing an installer by hand, one machine at a time, so
 * the fleet drifts and nothing anywhere said which one was behind. `app_version`
 * has been recorded at sign-in since migration 36, but it was only ever visible
 * buried in the device-approval list, sorted by request date.
 *
 * ── THE COLUMN THAT MATTERS IS "LAST SYNC", NOT "LAST SEEN" ─────────────────
 * `last_seen_at` is written at sign-in. A till that signed in at 07:00 and has
 * silently failed to sync since 07:05 — network unplugged, or its queue wedged on
 * a rejected row — looks perfectly healthy by that measure. The first sign of
 * trouble is the day's takings arriving short in the cloud, hours later, with the
 * sales sitting on a machine nobody is looking at.
 *
 * So rows are ordered by silence, worst first, and never-synced sorts above
 * everything. The terminal needing attention should not be somewhere in the
 * middle of a list ordered by something else.
 *
 * ── WHY THE REQUIRED SCHEMA COMES FROM THE SERVER ───────────────────────────
 * The server echoes `requiredSchema` rather than the dashboard hardcoding it.
 * Hardcoded, the two would drift the moment one was deployed without the other,
 * and this screen would cheerfully report every till as current while
 * /api/sync/push was warning them all that they were behind.
 */

import { useCallback, useEffect, useState, Fragment } from 'react';
import { api } from '../lib/api';
import { DESK, useRowMore, ViewMore, MoreRow } from '../components/RowMore';
import { dateTime } from '../lib/format';
import Pager, { usePageSize } from '../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';

interface FleetDevice {
  id: string;
  deviceId: string | null;
  label: string | null;
  user: string | null;
  appVersion: string | null;
  schemaVersion: number | null;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
  hoursSinceSync: number | null;
  hoursSinceSeen: number | null;
  // A184 Tier 1 — identity
  terminalCode: string | null;
  role: string | null;
  branchName: string | null;
  mac: string | null;
  // A184 Tier 2 — active session
  activeShift: { cashier: string | null; openedAt: string | null } | null;
  // A184 Tier 3 — retirement
  retiredAt: string | null;
  // A22 — split-brain: two servers on this branch
  servingConflict?: boolean;
  conflictAt?: string | null;
  // SCOPE-SERVER-HANDOVER Slice D — the cloud-confirmed branch server and an open handover window.
  roleConfirmedAt?: string | null;
  handoverUntil?: string | null;
  // A477 — holds no device secret (cannot sign itself back in until its next renewal hands one over)
  noDeviceSecret?: boolean;
  // Branch-server bind (migration 192) — the owner kill-switch and the tablet's last branch-server presence report.
  disabled?: boolean;
  disabledAt?: string | null;
  awayState?: 'home' | 'away_no_server' | 'away_foreign' | null;
  awaySince?: string | null;
  awayLastAt?: string | null;
  awaySeen?: { business: string | null; server: string | null } | null;
}

interface FleetResponse {
  fleet: FleetDevice[];
  requiredSchema: number;
}

/**
 * Silence thresholds.
 *
 * 4 hours, not minutes: a till legitimately goes quiet over a slow afternoon or a
 * power cut, and an alarm that fires on every quiet hour is an alarm nobody reads.
 * 12 hours means it has missed a whole trading session.
 */
const WARN_HOURS = 4;
const ALERT_HOURS = 12;

function syncState(d: FleetDevice): { label: string; tone: 'ok' | 'warn' | 'alert' | 'unknown' } {
  if (d.lastSyncAt === null) return { label: 'never synced', tone: 'alert' };
  const h = d.hoursSinceSync ?? 0;
  if (h >= ALERT_HOURS) return { label: `${h}h ago`, tone: 'alert' };
  if (h >= WARN_HOURS) return { label: `${h}h ago`, tone: 'warn' };
  return { label: h < 1 ? 'just now' : `${h}h ago`, tone: 'ok' };
}

const TONE: Record<string, string> = {
  ok: 'text-green-600 dark:text-green-400',
  warn: 'text-amber-600 dark:text-amber-400',
  alert: 'text-red-600 dark:text-red-400',
  unknown: 'text-gray-400',
};

/** Branch-server bind: the hover explanation for the "away from branch server" badge. */
function awayTitle(d: FleetDevice): string {
  const belongs = `This tablet belongs to ${d.branchName ?? 'another branch'}`;
  if (d.awayState === 'away_foreign') {
    const where = d.awaySeen?.server || d.awaySeen?.business;
    return `${belongs} but is on a network with a different branch server${where ? ` (${where})` : ''}. It may have moved branch. Sales still reach the cloud — disable it if this is not allowed.`;
  }
  return `${belongs} but its branch server is not on its network. It may have moved branch. Sales still reach the cloud — disable it if this is not allowed.`;
}

/** SCOPE-SERVER-HANDOVER Slice D — this device is the branch's cloud-confirmed server. */
function isBranchServer(d: FleetDevice): boolean {
  return (d.role === 'node' || d.role === 'office') && !!d.roleConfirmedAt;
}
/** A handover window the owner opened is still running (a replacement may be promoted until then). */
function handoverOpen(d: FleetDevice): boolean {
  return !!d.handoverUntil && new Date(d.handoverUntil).getTime() > Date.now();
}

export default function FleetPage() {
  const [data, setData] = useState<FleetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  // A184 Tier 3 — toggle between live fleet and the retired archive.
  const [showRetired, setShowRetired] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const more = useRowMore();

  const saveLabel = useCallback(async (id: string) => {
    const label = draftLabel.trim();
    try {
      await api.patch(`/api/devices/${id}/label`, { label });
      setData(prev => prev
        ? { ...prev, fleet: prev.fleet.map(f => f.id === id ? { ...f, label: label || null } : f) }
        : prev);
      setEditingId(null);
    } catch (e: any) {
      setError(e?.message ?? 'Could not rename the terminal');
    }
  }, [draftLabel]);

  // A184 Tier 3 — retire drops the row out of the current list; restore does the same
  // from the archive. Either way we remove it locally so the view stays accurate.
  const setRetired = useCallback(async (id: string, retire: boolean) => {
    setBusyId(id);
    setError('');
    try {
      await api.patch(`/api/devices/${id}/${retire ? 'retire' : 'unretire'}`, {});
      setData(prev => prev ? { ...prev, fleet: prev.fleet.filter(f => f.id !== id) } : prev);
    } catch (e: any) {
      setError(e?.message ?? (retire ? 'Could not retire the terminal' : 'Could not restore the terminal'));
    } finally {
      setBusyId(null);
    }
  }, []);

  // Branch-server bind (migration 192) — the owner kill-switch. Unlike retire, the row STAYS in the list (it is a live,
  // paused tablet, not a decommissioned one): flip the flag in place. A disabled tablet is refused every request and stops
  // selling at once; enabling brings it straight back with no re-enrolment.
  const setDisabled = useCallback(async (id: string, disable: boolean, name: string) => {
    if (disable && !confirm(`Disable ${name}? It stops selling immediately and shows "disabled by ZapTill" until you enable it again. Use this when a tablet is operating away from its branch server.`)) return;
    setBusyId(id);
    setError('');
    try {
      await api.patch(`/api/devices/${id}/${disable ? 'disable' : 'enable'}`, {});
      setData(prev => prev
        ? { ...prev, fleet: prev.fleet.map(f => f.id === id ? { ...f, disabled: disable, disabledAt: disable ? new Date().toISOString() : null } : f) }
        : prev);
    } catch (e: any) {
      setError(e?.message ?? (disable ? 'Could not disable the tablet' : 'Could not enable the tablet'));
    } finally {
      setBusyId(null);
    }
  }, []);

  // SCOPE-SERVER-HANDOVER Slice D — decommission the current branch server. It opens a handover
  // window (about an hour) during which another POS at the branch can be promoted to replace it
  // (Tech → Promote to branch server, on that machine). The row stays; we refetch so the open
  // window and its expiry show at once. Nothing on the server itself changes until the replacement
  // confirms — if nobody does, the window lapses and this machine keeps the role.
  const authoriseHandover = useCallback(async (id: string, name: string) => {
    if (!confirm(
      `Hand over the branch server role from ${name}?\n\n` +
      `This opens a handover window (about an hour). Within it, promote another POS at this branch ` +
      `to take over (on that machine: Tech → Promote to branch server). After the window closes, ` +
      `this machine keeps the role.\n\n` +
      `Use this when you are replacing the branch server, or it has died.`,
    )) return;
    setBusyId(id);
    setError('');
    try {
      const r = await api.post<{ expiresAt: string }>(`/api/devices/${id}/authorise-handover`, {});
      setData(prev => prev
        ? { ...prev, fleet: prev.fleet.map(f => f.id === id ? { ...f, handoverUntil: r.expiresAt } : f) }
        : prev);
    } catch (e: any) {
      setError(e?.message ?? 'Could not authorise the handover');
    } finally {
      setBusyId(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.get<FleetResponse>(`/api/devices/fleet${showRetired ? '?retired=1' : ''}`));
    } catch (e: any) {
      // Say it failed. An empty table would read as "no terminals", which is the
      // reassuring answer and almost certainly the wrong one.
      setError(e?.message ?? 'Could not load the fleet');
    } finally {
      setLoading(false);
    }
  }, [showRetired]);

  useEffect(() => { void load(); }, [load]);

  const fleet = data?.fleet ?? [];
  const required = data?.requiredSchema ?? null;
  const behind = fleet.filter(d => required !== null && (d.schemaVersion ?? 0) < required);
  const silent = fleet.filter(d => d.lastSyncAt === null || (d.hoursSinceSync ?? 0) >= WARN_HOURS);
  // A475: the devices in pages (25 / 50 / 100, remembered in this browser); the "silent" / "behind" warnings are over
  // every device. Showing retired ones → page 1; a rename or retire keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.fleet');
  useEffect(() => { setPage(1); }, [showRetired]);
  const paged = paginate(fleet, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-white">Terminals</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            Which build each POS is running, and when it last synced. Points of sale are
            updated by hand, so this is the only place that shows the fleet drifting.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700
                     text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800
                     disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-900/20 p-3">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </div>
      )}

      {!loading && fleet.length > 0 && (silent.length > 0 || behind.length > 0) && (
        <div className="flex flex-wrap gap-3">
          {silent.length > 0 && (
            <div className="rounded-lg border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-3 py-2">
              <p className="text-sm text-red-700 dark:text-red-300">
                <strong>{silent.length}</strong> terminal{silent.length === 1 ? '' : 's'} not syncing
              </p>
              <p className="text-xs text-red-600/80 dark:text-red-400/80">
                Sales may be sitting on the machine, uncounted in the cloud.
              </p>
            </div>
          )}
          {behind.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20 px-3 py-2">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                <strong>{behind.length}</strong> on an older schema
              </p>
              <p className="text-xs text-amber-700/80 dark:text-amber-300/80">
                Still trading — install the current build when convenient.
              </p>
            </div>
          )}
        </div>
      )}

      {/* A184 Tier 3 — switch between the live fleet and the retired archive. */}
      <div className="flex items-center gap-1 text-sm">
        <button
          onClick={() => setShowRetired(false)}
          className={`px-3 py-1 rounded-lg ${!showRetired ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >Live</button>
        <button
          onClick={() => setShowRetired(true)}
          className={`px-3 py-1 rounded-lg ${showRetired ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
        >Retired</button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : fleet.length === 0 ? (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-8 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {showRetired
              ? 'No retired terminals. Retiring a dead POS moves it here and out of the health view.'
              : 'No approved terminals yet. A POS appears here once it has been approved and someone has signed in on it.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                {['Terminal', 'On shift', 'App', 'Schema', 'Last sync', 'Last sign-in'].map((h, i) => (
                  <th key={h} className={`px-4 py-2.5 text-left text-xs font-medium text-gray-600 dark:text-gray-400${i !== 0 && i !== 4 ? ` ${DESK}` : ''}`}>
                    {h}
                  </th>
                ))}
                <th key="actions" className="px-4 py-2.5 text-right text-xs font-medium text-gray-600 dark:text-gray-400"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {paged.items.map(d => {
                const sync = syncState(d);
                const schemaBehind = required !== null && (d.schemaVersion ?? 0) < required;
                const onShiftCell = d.activeShift ? (
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" title="Shift open" />
                          <span className="text-gray-700 dark:text-gray-300 text-sm">{d.activeShift.cashier ?? 'On shift'}</span>
                        </div>
                      ) : (
                        <span className="text-gray-400 text-sm">—</span>
                      );
                const appCell = d.appVersion ?? <span className="italic text-gray-400">not reported</span>;
                const schemaCell = d.schemaVersion === null ? (
                        <span className="italic text-gray-400">not reported</span>
                      ) : (
                        <span className={schemaBehind ? TONE.warn : TONE.ok}>
                          {d.schemaVersion}
                          {schemaBehind && required !== null && (
                            <span className="text-xs text-gray-500"> / {required}</span>
                          )}
                        </span>
                      );
                const seenCell = d.lastSeenAt
                        ? `${d.hoursSinceSeen}h ago`
                        : <span className="italic text-gray-400">never</span>;
                return (
                  <Fragment key={d.id}>
                  <tr className="bg-white dark:bg-gray-900">
                    <td className="px-4 py-3">
                      {editingId === d.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={draftLabel}
                            onChange={e => setDraftLabel(e.target.value)}
                            autoFocus
                            placeholder="e.g. Front counter"
                            onKeyDown={e => {
                              if (e.key === 'Enter') void saveLabel(d.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-sm text-gray-900 dark:text-white focus:outline-none focus:border-swift w-40"
                          />
                          <button onClick={() => void saveLabel(d.id)} className="text-swift-text hover:text-swift-text-hover text-sm" title="Save">✓</button>
                          <button onClick={() => setEditingId(null)} className="text-gray-400 hover:text-gray-200 text-sm" title="Cancel">✕</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 group">
                          <span className="text-gray-900 dark:text-white">
                            {d.label ?? <span className="italic text-gray-400">unlabelled</span>}
                          </span>
                          <button
                            onClick={() => { setEditingId(d.id); setDraftLabel(d.label ?? ''); }}
                            className="sm:opacity-0 sm:group-hover:opacity-100 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-xs transition-opacity"
                            title="Rename terminal"
                          >✎</button>
                        </div>
                      )}
                      <div className="text-xs text-gray-400 font-mono">
                        {/* Truncated: the full id is a uuid and would push every
                            other column off screen. Enough to tell tills apart. */}
                        {d.terminalCode
                          ? <span className="font-sans font-medium text-gray-600 dark:text-gray-300">{d.terminalCode}</span>
                          : (d.deviceId ? d.deviceId.slice(0, 8) : 'no device id')}
                        {d.user && <span className="ml-2 font-sans">· {d.user}</span>}
                      </div>
                      {/* A184 Tier 1 — role · branch, and the MAC (the tell for a
                          reinstalled duplicate). MAC is blank until the A182 desktop
                          build ships and the till has reported it. */}
                      <div className="text-xs text-gray-400 mt-0.5">
                        {(d.role || d.branchName)
                          ? <>{d.role ?? '—'}{d.branchName ? ` · ${d.branchName}` : ''}</>
                          : null}
                      </div>
                      {d.mac && <div className="text-[11px] text-gray-400 font-mono">{d.mac}</div>}
                      {d.servingConflict && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/40">
                          ⚠ Split-brain — two servers on this branch. Demote one.
                        </div>
                      )}
                      {/* SCOPE-SERVER-HANDOVER Slice D — the cloud-confirmed branch server, and an open handover window. */}
                      {isBranchServer(d) && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-swift-primary/10 text-swift-primary border border-swift-primary/30"
                          title={`This machine is this branch's server. Confirmed ${d.roleConfirmedAt ? dateTime(d.roleConfirmedAt) : '—'}.`}>
                          Branch server{d.roleConfirmedAt ? ` · since ${dateTime(d.roleConfirmedAt)}` : ''}
                        </div>
                      )}
                      {handoverOpen(d) && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/40"
                          title={`A replacement POS may be promoted to take over until ${dateTime(d.handoverUntil!)}. After that this machine keeps the role.`}>
                          Handover open — promote a replacement until {dateTime(d.handoverUntil!)}
                        </div>
                      )}
                      {d.noDeviceSecret && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/40"
                          title="This POS holds no device secret, so it cannot sign itself back in if its session is refused. It is given one on its next renewal.">
                          No device secret
                        </div>
                      )}
                      {/* Branch-server bind (migration 192) — the owner kill-switch and the away-from-branch-server telemetry. */}
                      {d.disabled && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/40"
                          title={d.disabledAt ? `Disabled ${dateTime(d.disabledAt)}. This tablet cannot sell until you enable it.` : 'This tablet cannot sell until you enable it.'}>
                          ⛔ Disabled — cannot sell
                        </div>
                      )}
                      {!d.disabled && (d.awayState === 'away_no_server' || d.awayState === 'away_foreign') && (
                        <div className="mt-1 inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/40"
                          title={awayTitle(d)}>
                          ⚠ Away from branch server{d.awaySince ? ` · since ${dateTime(d.awaySince)}` : ''}
                        </div>
                      )}
                      <ViewMore open={more.isOpen(d.id)} onClick={() => more.toggle(d.id)} />
                    </td>
                    <td className={`px-4 py-3 ${DESK}`}>
                      {/* A184 Tier 2 — who is on shift right now. */}
                      {onShiftCell}
                    </td>
                    <td className={`px-4 py-3 text-gray-600 dark:text-gray-400 tabular-nums ${DESK}`}>
                      {appCell}
                    </td>
                    <td className={`px-4 py-3 tabular-nums ${DESK}`}>
                      {schemaCell}
                    </td>
                    <td className={`px-4 py-3 font-medium ${TONE[sync.tone]}`}>
                      {sync.label}
                      {d.lastSyncAt && (
                        <div className="text-xs text-gray-400 font-normal">
                          {dateTime(d.lastSyncAt)}
                        </div>
                      )}
                    </td>
                    <td className={`px-4 py-3 text-gray-500 dark:text-gray-500 ${DESK}`}>
                      {seenCell}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {/* A184 Tier 3 — retire a dead till. Branch-server bind — disable/enable a live tablet (the kill-switch). */}
                      {showRetired ? (
                        <button
                          onClick={() => void setRetired(d.id, false)}
                          disabled={busyId === d.id}
                          className="text-xs text-swift-text hover:text-swift-text-hover disabled:opacity-40"
                        >{busyId === d.id ? '…' : 'Restore'}</button>
                      ) : (
                        <div className="flex items-center justify-end gap-3">
                          {/* SCOPE-SERVER-HANDOVER Slice D — decommission the branch server: open a handover window so a
                              replacement POS can be promoted. Shown only on the confirmed server, and only while no window
                              is already running. */}
                          {isBranchServer(d) && !handoverOpen(d) && (
                            <button
                              onClick={() => void authoriseHandover(d.id, d.label ?? d.terminalCode ?? 'this branch server')}
                              disabled={busyId === d.id}
                              className="text-xs text-gray-400 hover:text-amber-500 disabled:opacity-40"
                              title="Authorise replacing this branch server. Opens a handover window during which another POS can be promoted to take over."
                            >{busyId === d.id ? '…' : 'Hand over'}</button>
                          )}
                          <button
                            onClick={() => void setDisabled(d.id, !d.disabled, d.label ?? d.terminalCode ?? 'this tablet')}
                            disabled={busyId === d.id}
                            className={`text-xs disabled:opacity-40 ${d.disabled ? 'text-swift-text hover:text-swift-text-hover' : 'text-gray-400 hover:text-red-500'}`}
                            title={d.disabled ? 'Re-enable this tablet so it can sell again.' : 'Disable this tablet — it stops selling until you enable it again.'}
                          >{busyId === d.id ? '…' : (d.disabled ? 'Enable' : 'Disable')}</button>
                          <button
                            onClick={() => { if (confirm(`Retire ${d.label ?? d.terminalCode ?? 'this terminal'}? It leaves the health view but keeps its history. You can restore it later.`)) void setRetired(d.id, true); }}
                            disabled={busyId === d.id}
                            className="text-xs text-gray-400 hover:text-red-500 disabled:opacity-40"
                          >{busyId === d.id ? '…' : 'Retire'}</button>
                        </div>
                      )}
                    </td>
                  </tr>
                  <MoreRow open={more.isOpen(d.id)} colSpan={3} items={[
                    ['On shift', onShiftCell],
                    ['App', appCell],
                    ['Schema', schemaCell],
                    ['Last sign-in', seenCell],
                  ]} />
                  </Fragment>
                );
              })}
            </tbody>
          </table></div>
          <Pager paged={paged} noun="devices" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}

      <p className="text-xs text-gray-500 dark:text-gray-500">
        <strong>Last sync</strong> is when the terminal last pushed sales. It matters
        more than sign-in: a POS can be signed in and trading while silently failing
        to sync, and nothing else in ZapTill would show it.
        Amber past {WARN_HOURS}h, red past {ALERT_HOURS}h.
      </p>
    </div>
  );
}
