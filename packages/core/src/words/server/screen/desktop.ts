/**
 * server.screen.desktop — what the desktop POS's main process writes for the manager screens (multilingual phase 5,
 * part C): Close Branch's lines about each POS (apps/desktop/src/main/branchClose.ts assessBranchClose — what holds the
 * close, the warning a manager ticks to close without a POS, the note on a POS whose day closes later) and the main
 * process's own refusals on the branch-close and shift-money screens (main/ipc/dayClose.ts, main/branchClose.ts).
 *
 * The lines carry names and counts, so the main process sends each as a phrase beside its English (assessment.say: the
 * English line → its phrase; the screen looks a line up there). The refusals are fixed sentences: the screen finds them
 * by their words (./say.ts sayScreenText, through @zaptill/ui/serverWords). Never "till": a till is a POS.
 */
import { defineWords } from '../../define';

export const SCREEN_DESKTOP_WORDS = defineWords('server.screen.desktop', {
  // ── a POS by name (tillLabel) ──
  selfLabel: 'This terminal (branch server)',
  posCode: 'POS {code}',
  terminalId: 'Terminal {id}',
  // ── what holds the close ──
  neverReported: 'has never reported its day — nothing is sent to it; it shows here once it is on and reaches the server',
  olderDrawer: '{label} is on an older version and last reported a drawer open — update it, or close that drawer on it',
  olderDrawerWarning: 'Close the branch without {label} — it is on an older version and last reported a drawer open; its cash is not in tonight\'s totals; its day closes at the POS (Close Day) or here once it is updated',
  olderHeld: 'is on an older version — update it; until then its day closes at the POS (Close Day)',
  olderSelf: '{label} is on an older version — update it to close the branch from here',
  selfShift: '{label}: close its shift first',
  selfShiftWho: '{label}: close its shift first ({who}\'s drawer is open)',
  notConfirmed: { one: '{label}: {count} shift not confirmed yet', other: '{label}: {count} shifts not confirmed yet' },
  staleDrawer: '{label} last reported a drawer open — switch it on so it can close, or close that drawer on it',
  staleDrawerWho: '{label} last reported a drawer open ({who}) — switch it on so it can close, or close that drawer on it',
  staleShifts: {
    one: '{label} last reported {count} shift not confirmed yet — switch it on so it can be confirmed here, or confirm it on that POS',
    other: '{label} last reported {count} shifts not confirmed yet — switch it on so they can be confirmed here, or confirm them on that POS',
  },
  openDrawer: '{label} still has a drawer open',
  openDrawerWho: '{label} still has a drawer open ({who})',
  // ── the warning a manager ticks (A521) ──
  warning: 'Close the branch without {label} — {label} {state}; its cash is not in tonight\'s totals; {label}\'s day closes when {until}',
  stateStale: 'last reported {what}',
  stateStaleAt: 'last reported {what} at {at}',
  stateHas: 'has {what}',
  whoDrawer: '{who}\'s drawer open',
  aDrawer: 'a drawer open',
  shiftsWaiting: { one: '{count} shift not confirmed ({names})', other: '{count} shifts not confirmed ({names})' },
  untilDrawer: 'that drawer is closed and confirmed',
  untilShift: 'that shift is confirmed',
  untilShifts: 'those shifts are confirmed',
  cannotCloseYet: 'The branch cannot close yet: {blockers}.',
  blockerSep: '; ',
  dayClosedWith: 'Trading day {day} closed with the branch\'s {branchDay}.',
  // ── the main process's refusals (found by their words) ──
  closeRefused: 'Only someone who may close the branch can do this (Close the branch, in Roles and permissions).',
  couldNotReadState: 'Could not read the branch state',
  couldNotStart: 'Could not start the close',
  confirmManager: 'Only a manager (or the owner) signed in here can confirm a shift.',
  couldNotConfirm: 'Could not confirm the shift',
  couldNotConfirmHere: 'Could not confirm the shift on this POS',
  moneyServerOnly: 'Only the branch server records money on another POS\'s shift.',
  moneyManager: 'Only a manager who may approve cash movements, signed in here, can do this.',
  amountAboveZero: 'Enter an amount greater than zero.',
  amountMoreThanZero: 'The amount must be more than zero',
  descriptionRequired: 'Description is required.',
  expenseDescription: 'An expense needs a description',
  noApprover: 'No manager approved it',
  neverReportedHere: 'That POS has never reported to this server — check it is on',
  olderMoney: 'That POS is on an older version — update it to record money on it from here.',
  shiftGone: 'That shift is no longer open on its POS.',
  shiftMoneyClosed: 'That shift is closed on this POS — record it on the shift now open',
  couldNotRecord: 'Could not record it on this POS',
  couldNotCloseDay: 'Could not close the day on this POS',
  confirmInFlight: 'The POS has already taken an earlier confirmation of this shift — wait for its answer (about 15 seconds).',
  withdrawnUnanswered: 'Not answered within 24 hours — withdrawn',
  revokedHere: 'The POS was revoked on the branch server',
  revokeServerOnly: 'Only the branch server revokes a POS.',
  revokeRefused: 'Only someone who may close the branch can revoke a POS.',
  cannotRevoke: 'That POS cannot be revoked here.',
  hideServerOnly: 'Only the branch server hides a POS.',
  hideRefused: 'Only someone who may close the branch can hide a POS.',
  cannotHide: 'That POS cannot be hidden here.',
  managerOnServer: 'Only a manager on the branch server can do this.',
  alreadyAnswered: 'The POS has already answered — it cannot be withdrawn now.',
  totalsNotConfirmed: 'Check the day\'s totals by payment method and tick that they are right before closing the branch.',
  retryRefused: 'Only someone who may close the day can retry this.',
  notConnectedNote: 'The POS is not connected — this applies when it reconnects.',
  noDrawerOpen: 'No drawer is open. Open a shift with its counted float to start selling.',
  // ── what the Overview and the reports cover, and why the cloud's figures are not shown (main/managerReports.ts getReportScope, main/branchDay.ts) ──
  scopeAllBranch: 'All points of sale at this branch',
  scopeAllSeen: 'All points of sale at this branch ({n} seen)',
  scopeServerHolds: 'What this branch server holds — every POS that has synced to it',
  scopeWithOthers: { one: 'This POS and {count} other POS of the branch, as copied from the branch server — the newest sales of other points of sale may not be here yet', other: 'This POS and {count} other points of sale of the branch, as copied from the branch server — the newest sales of other points of sale may not be here yet' },
  scopeWithOthersCode: { one: 'This POS ({code}) and {count} other POS of the branch, as copied from the branch server — the newest sales of other points of sale may not be here yet', other: 'This POS ({code}) and {count} other points of sale of the branch, as copied from the branch server — the newest sales of other points of sale may not be here yet' },
  scopeOnly: 'This POS only — other points of sale are not included',
  scopeOnlyCode: 'This POS only ({code}) — other points of sale are not included',
  cloudNotUpdated: 'The cloud is not updated for this yet',
  onlyManagerEvery: 'Only a manager sees every POS',
  cloudNoAnswer: 'The cloud did not answer (HTTP {status})',
  cloudUnreachable: 'The cloud could not be reached',
  // ── why the cloud's figures are not shown (main/branchDay.ts cloudBranchDay) ──
  signedInHere: 'signed in on this POS — the cloud view returns once the sign-in reaches the cloud',
  cloudTooSlow: 'The cloud took too long to answer',
});
