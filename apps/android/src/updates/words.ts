/**
 * words.ts — what the app says about updates. Pure (tests/android-stage0-app.test.mjs runs it as it is). "POS", never
 * "till" (A586).
 */
import type { AndroidUpdateStatus, UpdateVerdict } from '@zaptill/core/androidApp';

/** What to say about an update check: a key of words/device.ts and its values (the screen says it in the tablet's language). */
export type UpdateSummaryKey = 'heldJoinNewest' | 'heldJoin' | 'heldApproved' | 'upToDate' | 'notReady' | 'waitShift' | 'readyToInstall';
export function updateSummaryKey(verdict: UpdateVerdict, status: AndroidUpdateStatus): { key: UpdateSummaryKey; version?: string } {
  switch (verdict.kind) {
    case 'held':
      if (!status.signedIn) return status.latestVersion ? { key: 'heldJoinNewest', version: status.latestVersion } : { key: 'heldJoin' };
      return { key: 'heldApproved' };
    case 'current': return { key: 'upToDate' };
    case 'not-ready': return { key: 'notReady', version: verdict.version };
    case 'wait-for-shift': return { key: 'waitShift', version: verdict.version };
    case 'ready': return { key: 'readyToInstall', version: verdict.offer.version };
  }
}

// The English (words/device.ts has the same, with Arabic and Kiswahili): for the tests, which load this file as it is.
const ENGLISH: Record<UpdateSummaryKey, string> = {
  heldJoinNewest: 'ZapTill answered. Updates start once this device is joined to your business (newest release: {version}).',
  heldJoin: 'ZapTill answered. Updates start once this device is joined to your business.',
  heldApproved: 'Up to date. ZapTill approves each update for your business before it reaches this device.',
  upToDate: 'Up to date.',
  notReady: 'Version {version} is approved, but its file is not ready yet. Try again later.',
  waitShift: 'Version {version} is ready. It installs after the shift is closed — never during service.',
  readyToInstall: 'Version {version} is ready to install.',
};

export function updateSummary(verdict: UpdateVerdict, status: AndroidUpdateStatus): string {
  const { key, version } = updateSummaryKey(verdict, status);
  return ENGLISH[key].replace('{version}', version ?? '');
}

/** "12.3 MB", or nothing when the size is not known. */
export function sizeLabel(bytes: number | null): string {
  return bytes ? `${(bytes / 1_048_576).toFixed(1)} MB` : '';
}
