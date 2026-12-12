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

export type Platform = 'desktop' | 'android' | 'web';

/**
 * A device's client kind, from the only signal user_devices carries — the app version it reports on sign-in:
 *   • the DESKTOP (Electron) app reports its version, currently 1.x (e.g. "1.1.1");
 *   • the ANDROID app reports its APK versionName, currently 0.x (e.g. "0.5.0");
 *   • the WEB point of sale is a browser and sends no X-App-Version, so app_version is null → 'web'.
 * There is no platform column, so this reads the CURRENT version scheme (desktop 1.x, Android 0.x). It is the one
 * place to revisit if the lines ever cross (e.g. Android reaches 2.0); the admin label says "by app version" so the
 * split is never read as a hard fact. A pre-migration-36 desktop with no recorded version would read as 'web' — rare,
 * and the active-window filter in buildFleetSummary drops long-dormant rows.
 */
export function classifyPlatform(appVersion: string | null | undefined): Platform {
  const v = String(appVersion ?? '').trim();
  if (!v) return 'web';
  return /^0\./.test(v) ? 'android' : 'desktop';
}

/** At-a-glance fleet counts for the admin stat row. Every count is over ACTIVE devices (approved, seen in the window). */
export interface FleetSummary {
  /** Approved, non-retired POS devices seen in the last ACTIVE_FLEET_DAYS. */
  activePos: number;
  /** Of those, seen in the last ONLINE_FLEET_MIN minutes — a live pulse. */
  onlineNow: number;
  /** Distinct businesses with at least one active POS. */
  businesses: number;
  /** The active POS by client kind (classifyPlatform); desktop + android + web === activePos. */
  byPlatform: Record<Platform, number>;
}

/** "Online now" and "active" windows — kept here so the server, the label and the test agree. */
export const ONLINE_FLEET_MIN = 15;
export const ACTIVE_FLEET_DAYS = 30;

/**
 * The device's last_seen_at IF it counts as active — approved, not retired, and seen within ACTIVE_FLEET_DAYS;
 * else null. One definition of "active", shared by the summary, the version adoption and the drill-down, so they
 * can never disagree. Pure.
 */
function activeSeen(d: FleetDeviceRow, now: number): string | null {
  if (d.retired_at || (d.status && d.status !== 'approved')) return null;
  const seen = isoOrNull(d.last_seen_at ?? null);
  if (!seen) return null;                                        // approved but never reported — not active
  if (now - Date.parse(seen) > ACTIVE_FLEET_DAYS * 86_400_000) return null;   // dark for over a month — not active
  return seen;
}

/**
 * Fold the raw device rows into the stat-row counts. Pure. Counts only APPROVED, non-retired devices that reported a
 * last_seen_at within the active window — a device registered-but-never-used, or dark for a month, is not "active".
 */
export function buildFleetSummary(devices: readonly FleetDeviceRow[], now: number): FleetSummary {
  const byPlatform: Record<Platform, number> = { desktop: 0, android: 0, web: 0 };
  const bizs = new Set<string>();
  const onlineMs = ONLINE_FLEET_MIN * 60_000;
  let activePos = 0, onlineNow = 0;
  for (const d of devices) {
    const seen = activeSeen(d, now);
    if (!seen) continue;
    activePos += 1;
    if (d.business_id) bizs.add(d.business_id);
    if (now - Date.parse(seen) <= onlineMs) onlineNow += 1;
    byPlatform[classifyPlatform(d.app_version)] += 1;
  }
  return { activePos, onlineNow, businesses: bizs.size, byPlatform };
}

// ── #4: version adoption ────────────────────────────────────────────────────────────────────────────────────────────

export interface VersionCount { version: string; count: number }
/** How the active fleet is spread across app versions, split by client kind (classifyPlatform). */
export interface VersionAdoption {
  /** Per platform, the versions in use, most-adopted first. Web has no version → one 'browser' bucket. */
  byPlatform: Record<Platform, VersionCount[]>;
  /** Active devices counted (desktop + android + web versions sum to this). */
  total: number;
}

/**
 * Count the active fleet by app version within each platform. Pure, folded from the SAME device rows the summary uses
 * (the route passes the array it already read — no extra query). A desktop/android device with no recorded version is
 * 'unknown'; a web POS reports none, so every web device shares the 'browser' bucket. Each platform's list is sorted
 * most-adopted first (ties by version string), so the dashboard reads newest-uptake at a glance.
 */
export function buildVersionAdoption(devices: readonly FleetDeviceRow[], now: number): VersionAdoption {
  const maps: Record<Platform, Map<string, number>> = { desktop: new Map(), android: new Map(), web: new Map() };
  let total = 0;
  for (const d of devices) {
    if (!activeSeen(d, now)) continue;
    const platform = classifyPlatform(d.app_version);
    const version = platform === 'web' ? 'browser' : (String(d.app_version ?? '').trim() || 'unknown');
    maps[platform].set(version, (maps[platform].get(version) ?? 0) + 1);
    total += 1;
  }
  const fold = (m: Map<string, number>): VersionCount[] =>
    [...m.entries()]
      .map(([version, count]) => ({ version, count }))
      .sort((a, b) => b.count - a.count || (a.version < b.version ? -1 : a.version > b.version ? 1 : 0));
  return { byPlatform: { desktop: fold(maps.desktop), android: fold(maps.android), web: fold(maps.web) }, total };
}

// ── #3: per-client drill-down ───────────────────────────────────────────────────────────────────────────────────────

/** A device row for the drill-down — like FleetDeviceRow but carrying its id (the series key). */
export interface FleetDeviceDetailRow extends FleetDeviceRow { id: string }

export interface FleetDetailDevice {
  deviceId: string;
  platform: Platform;
  appVersion: string | null;
  lastSeenAt: string | null;
  lastSyncAt: string | null;
  status: string | null;
  retired: boolean;
  /** Approved, not retired, seen within the active window. */
  active: boolean;
}
export interface FleetDetail {
  businessId: string;
  name: string;
  standing: StandingLabel;
  /** Active devices first, then most-recently-seen first. */
  devices: FleetDetailDevice[];
  activeDevices: number;
  daysTraded: number;
}

/**
 * Fold one business's devices (the route scopes the read to that business) into its drill-down detail. Pure. The
 * sync-lag time series is read separately (metrics.readSeries by business_id) and shaped on the client — this is the
 * device roster and the plan/standing header.
 */
export function buildFleetDetail(
  business: FleetBusiness,
  devices: readonly FleetDeviceDetailRow[],
  days: readonly FleetDayRow[],
  standing: FleetStanding | null,
  now: number,
): FleetDetail {
  const rows: FleetDetailDevice[] = [];
  for (const d of devices) {
    if (!d.id) continue;
    rows.push({
      deviceId: d.id,
      platform: classifyPlatform(d.app_version),
      appVersion: d.app_version ?? null,
      lastSeenAt: isoOrNull(d.last_seen_at ?? null),
      lastSyncAt: isoOrNull(d.last_sync_at ?? null),
      status: d.status ?? null,
      retired: !!d.retired_at,
      active: !!activeSeen(d, now),
    });
  }
  rows.sort((a, b) => (Number(b.active) - Number(a.active)) || ((Date.parse(b.lastSeenAt ?? '') || 0) - (Date.parse(a.lastSeenAt ?? '') || 0)));

  const distinctDays = new Set<string>();
  for (const r of days) if (r.business_id === business.id && r.business_date) distinctDays.add(r.business_date);

  return {
    businessId: business.id,
    name: business.name ?? '—',
    standing: fleetStandingLabel(standing),
    devices: rows,
    activeDevices: rows.filter((r) => r.active).length,
    daysTraded: distinctDays.size,
  };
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
