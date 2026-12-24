/**
 * server.errors.display — what the screens' own error display says when the cloud's words would not help a person: a
 * permission refusal (the cloud's bare "Forbidden", apps/dashboard/src/lib/posError.ts), no connection, a sign-in that
 * ended, and the desktop's plain words for a technical failure (apps/desktop/src/renderer/lib/posApi.ts humaniseError).
 * Made in English on the screen, then said by ./say.ts like the cloud's.
 */
import { defineWords } from '../../define';

export const ERR_DISPLAY_WORDS = defineWords('server.errors.display', {
  // ── the web dashboard, web POS and Shop POS (lib/api.ts, lib/posError.ts, context/POSAuthContext.tsx) ──
  noPermissionNamed: 'You don\'t have permission to do this ({permission}). Ask the owner.',
  noPermission: 'You don\'t have permission to do this.',
  cloudUnreachable: 'Could not reach the cloud — please try again',
  sessionExpired: 'Session expired — please log in again',
  // ── the desktop (posApi.ts humaniseError) ──
  pinNotRecognised: 'That PIN was not recognised. Please try again.',
  branchServerNotMain: 'That address is a branch server, not the main server. Branch servers relay sales between points of sale and cannot sign anyone in.',
  enrolRefused: 'The server did not accept that enrolment. Check the business ID, the enrolment code, and the server address.',
  signedOut: 'This POS was signed out. Ask a manager to sign in again.',
  notSignedIn: 'This POS is not signed in. Ask a manager to sign in.',
  cannotReach: 'Cannot reach the server. Check the internet connection — sales are still saved on this POS.',
  tooSlow: 'The server took too long to answer. Please try again.',
  alreadyExists: 'That record already exists.',
  dependsMissing: 'Something it depends on is missing. Please refresh and try again.',
  busySaving: 'The POS is busy saving. Please try again in a moment.',
  needsUpdate: 'This POS needs updating. Please contact support.',
  notEnoughStock: 'There is not enough stock for that item.',
  noShift: 'No shift is open. Start a shift before selling.',
  serverProblem: 'The server had a problem. Please try again shortly.',
  serverRejected: 'The server rejected that request. Please check the details and try again.',
  somethingWrong: 'Something went wrong. Please try again.',
});
