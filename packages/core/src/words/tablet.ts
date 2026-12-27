/**
 * tablet — the Android Shop POS's own screens around the web POS: the PIN pad, the sync and away strips, the print notice
 * and starting up (apps/android/src/screens/shop). The join and first-setup screens stay English (no language is known
 * before the POS's first sign-in), and so does the technician's This device page, as the desktop's Tech page.
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'pos.tablet.<key>' (words/define.ts).
 */
import { defineWords } from './define';

export const TABLET_WORDS = defineWords('pos.tablet', {
  // The PIN pad
  enterPin: 'Enter your PIN',
  digitsEntered: { one: '{count} digit entered', other: '{count} digits entered' },
  clear: 'Clear',
  signIn: 'Sign in',
  signInOffline: 'Sign in offline',
  signingIn: 'Signing in…',
  offline: 'Offline',
  noStaffSaved: 'No staff are saved on this POS yet. Connect it to the internet once and sign in while online — after that, staff can sign in here with no connection.',
  // Why a PIN was refused (shop/rules.ts pinRefusalReason, offline: shop/offlinePin.ts, the branch server: shop/branchPin.ts)
  pinWrong: 'That PIN is not right.',
  pinShared: 'This PIN is used by more than one person. Ask a manager to reset the PINs before signing in.',
  pinTooMany: 'Too many PIN attempts — wait a minute and try again.',
  noConnection: "No connection — can't sell. Check the shop Wi-Fi or the internet; this POS sells only while online.",
  disabled: 'This tablet has been disabled by ZapTill. Contact support to re-enable it.',
  // Away from its own branch server (migration 192): it keeps selling
  awayForeign: 'This tablet belongs to {branch}. It is not on its own branch server. Sales are going straight to the cloud. If it has moved branch, tell ZapTill.',
  awayForeignOther: 'This tablet belongs to another branch. It is not on its own branch server. Sales are going straight to the cloud. If it has moved branch, tell ZapTill.',
  awayNoServer: "This tablet belongs to {branch}. Its branch server isn't on this network. Sales are going straight to the cloud. If it has moved branch, tell ZapTill.",
  awayNoServerOther: "This tablet belongs to another branch. Its branch server isn't on this network. Sales are going straight to the cloud. If it has moved branch, tell ZapTill.",
  // The sync strip
  syncOffline: 'Offline — sales are saved and will sync',
  syncing: { one: 'Syncing… {count} sale waiting', other: 'Syncing… {count} sales waiting' },
  syncOnline: 'Online',
  waitingN: '{count} waiting',
  lastSynced: 'Last synced {time}',
  needAttention: '{count} need attention',
  // The print notice
  printing: 'Printing…',
  retry: 'Retry',
  ok: 'OK',
  // Starting up
  starting: 'Starting the POS…',
  couldNotStart: 'The POS could not start',
  opening: 'Opening the POS…',
});
