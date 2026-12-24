/**
 * server.errors.signin — signing in with a PIN at a POS, clocking in, a person's own PIN and password, and the account
 * or device refused (routes/auth.ts, routes/staff.ts, middleware/auth.ts, lib/pinAttempts.ts). Keys and English as in
 * ./sale.ts. The owner's email-and-password sign-in page stays English (phase 4), so its refusals do too.
 */
import { defineWords } from '../../define';

export const ERR_SIGNIN_WORDS = defineWords('server.errors.signin', {
  'INVALID_PIN': 'Invalid PIN',
  'BAD_PIN': 'PIN must be 4–6 digits',
  'PIN_NOT_UNIQUE': 'This PIN is shared by more than one staff member. Ask a manager to reset the affected PINs before signing in.',
  'PIN_NOT_UNIQUE.change': 'That PIN cannot be used. Please choose a different one.',
  'OWN_PIN_ONLY': 'You can only change your own PIN',
  'NO_BRANCH': 'You are not assigned to an open branch. Ask the owner to add you to one.',
  'NOT_YOUR_BRANCH': 'You are not assigned to this branch',
  'NO_SELL_RIGHT': 'Your role does not sell at the POS.',
  'BRANCH_NOT_LICENSED': '{name} does not have a desktop licence. Contact ZapTill to activate.',
  'BRANCH_NOT_LICENSED.branch': 'This branch ({name}) does not have a desktop licence. Please contact ZapTill to activate.',
  'ONLINE_LICENCE_REQUIRED': 'A Shop POS tablet sells through the ZapTill cloud, which needs the ZapTill online licence. Contact ZapTill to enable it.',
  'DEVICE_NOT_REGISTERED': 'This device is not yet approved. Please ask your manager to approve it in Settings → Devices.',
  'DEVICE_REJECTED': 'This device has been blocked. Please contact your manager.',
  'DEVICE_DISABLED': 'This tablet has been disabled by ZapTill. Contact support to re-enable it.',
  'DEVICE_BLOCKED': 'This POS is no longer joined to the business. A technician can rejoin it.',
  'DEVICE_MISMATCH': 'This POS\'s sign-in belongs to another computer.',
  'DASHBOARD_SESSION_ONLY': 'Sign in to the web dashboard first, then use Open POS.',
  'CLOCK_BY_DEVICE': 'Clocking in and out is done on the attendance device for this business.',
  'BRANCH_SCOPE.clock': 'You can only clock in at your own branch',
  'ACCOUNT_SUSPENDED': 'Your account has been suspended. Please contact ZapTill support.',
  'ACCOUNT_INACTIVE': 'Account is not active — please contact your manager',
  'ACCOUNT_LOCKED': 'Too many failed sign-ins for this account — try again in 15 minutes.',
  'SIGN_IN_AGAIN': 'Please sign in again.',
  // ── a person's own password (Settings) ──
  'WRONG_PASSWORD': 'Your current password is not right.',
  'SAME_PASSWORD': 'The new password is the same as the old one.',
  'OWNER_ONLY.password': 'Only the owner signs in with a password. Managers use their PIN — the owner can change it in Staff.',
});
