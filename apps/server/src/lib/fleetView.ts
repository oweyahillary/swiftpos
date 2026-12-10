/**
 * fleetView.ts — Observability Slice A2, the desktop/POS fleet (docs/SCOPE-OBSERVABILITY.md §4; owner, 2026-12-10:
 * "can I also get desktop app usage even when the client has not subscribed to web?"). PURE shaping behind the
 * admin System page's fleet table (routes/metricsAdmin.ts reads the rows, this folds them).
 *
 * WHY last-seen is the headline column: a desktop-only client (no web licence) still signs in and checks the catalogue,
 * so its device's last_seen_at keeps moving even though its SALES never reach the cloud (the backup is cut / was never
 * owed). So last-seen proves the app is in use for EVERY client; last-sync and days-traded only fill in for the ones
 * that back up. No PII — business names and counts only.
 */

export interface FleetDeviceRow {
  business_id: string;
  last_seen_at: string | null;
  last_sync_at: string | null;
  app_version: string | null;
  retired_at: string | null;
  status: string | null;
}
export interface FleetDayRow { business_id: string; business_date: string | null }
export interface FleetBusiness { id: string; name: string | null }

/** The cloud standing of a business, reduced to what the fleet table shows. */
export interface FleetStanding { syncRefused?: boolean; trial?: boolean; desktopOnly?: { is?: boolean } }

export type StandingLabel = 'Web' | 'Trial' | 'Desktop-only' | 'Locked' | 'Unknown';

export interface FleetRow {
  businessId: string;
  name: string;
  standing: StandingLabel;
  /** Active (non-retired, approved) POS devices. */
  devices: number;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
  /** The app version of the most-recently-seen device. */
  appVersion: string | null;
  /** Distinct trading days in the window (business_days rows) — 0 for a client that doesn't back up. */
  daysTraded: number;
}

/** A short plan tag for the row. Locked beats trial beats desktop-only beats web; nothing known → Unknown. */
export function fleetStandingLabel(s: FleetStanding | null | undefined): StandingLabel {
  if (!s) return 'Unknown';
  if (s.syncRefused) return 'Locked';
  if (s.trial) return 'Trial';
  if (s.desktopOnly?.is) return 'Desktop-only';
  return 'Web';
}

const isoOrNull = (s: string | null | undefined): string | null => (s && Number.isFinite(Date.parse(s)) ? s : null);
/** The later of two ISO instants (nulls ignored). */
function maxIso(a: string | null, b: string | null): string | null {
  const ab = isoOrNull(a), bb = isoOrNull(b);
  if (!ab) return bb;
  if (!bb) return ab;
  return Date.parse(ab) >= Date.parse(bb) ? ab : bb;
}

/**
 * Fold the raw reads into one row per business, most-recently-active first. Pure.
 * - `devices` are the POS devices (the route already scoped to non-retired POS rows, but this also guards status/retired).
 * - `days` are business_days rows in the window; distinct business_date per business = daysTraded.
 * - `standings` maps business_id → its cloud standing (for the plan tag).
 */
export function buildFleetRows(
  businesses: readonly FleetBusiness[],
  devices: readonly FleetDeviceRow[],
  days: readonly FleetDayRow[],
  standings: ReadonlyMap<string, FleetStanding>,
): FleetRow[] {
  const agg = new Map<string, { devices: number; lastSeenAt: string | null; lastSyncAt: string | null; appVersion: string | null; seenForVersion: number }>();
  for (const d of devices) {
    if (!d.business_id || d.retired_at || (d.status && d.status !== 'approved')) continue;
    const cur = agg.get(d.business_id) ?? { devices: 0, lastSeenAt: null, lastSyncAt: null, appVersion: null, seenForVersion: -1 };
    cur.devices += 1;
    cur.lastSeenAt = maxIso(cur.lastSeenAt, d.last_seen_at ?? null);
    cur.lastSyncAt = maxIso(cur.lastSyncAt, d.last_sync_at ?? null);
    const seen = isoOrNull(d.last_seen_at ?? null) ? Date.parse(d.last_seen_at as string) : -1;   // version of the most-recently-seen device
    if (d.app_version && seen >= cur.seenForVersion) { cur.appVersion = d.app_version; cur.seenForVersion = seen; }
    agg.set(d.business_id, cur);
  }

  const dayCount = new Map<string, Set<string>>();
  for (const r of days) {
    if (!r.business_id || !r.business_date) continue;
    (dayCount.get(r.business_id) ?? dayCount.set(r.business_id, new Set()).get(r.business_id)!).add(r.business_date);
  }

  const rows: FleetRow[] = [];
  for (const b of businesses) {
    const a = agg.get(b.id);
    rows.push({
      businessId: b.id,
      name: b.name ?? '—',
      standing: fleetStandingLabel(standings.get(b.id)),
      devices: a?.devices ?? 0,
      lastSeenAt: a?.lastSeenAt ?? null,
      lastSyncAt: a?.lastSyncAt ?? null,
      appVersion: a?.appVersion ?? null,
      daysTraded: dayCount.get(b.id)?.size ?? 0,
    });
  }

  // Most-recently-active first (a never-seen client sinks to the bottom).
  rows.sort((x, y) => (Date.parse(y.lastSeenAt ?? '') || 0) - (Date.parse(x.lastSeenAt ?? '') || 0));
  return rows;
}
