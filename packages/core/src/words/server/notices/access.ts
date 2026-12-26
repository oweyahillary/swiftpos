/**
 * server.notices.access — the emails about who may sign in to a client's business: the invitation to a partner given web
 * dashboard access by the owner (apps/server/src/routes/staff.ts → lib/accessEmails.ts partnerInviteEmail, A550), and the
 * notice to the OLD address when ZapTill support changes the owner's sign-in email (routes/admin.ts →
 * ownerEmailChangedEmail, A495). Written in the recipient's language (lib/noticeLanguage.ts).
 *
 * "Forgot password?" is NOT a word here: it is the sign-in page's button, and the sign-in page stays English (no language
 * is chosen before signing in), so the email names the button as the person will see it.
 */
import { defineWords } from '../../define';

export const NOTICE_ACCESS_WORDS = defineWords('server.notices.access', {
  hiName: 'Hi {name},',
  hi: 'Hi,',
  // ── the partner's invitation ──
  inviteSubject: 'You can now sign in to {business} on ZapTill',
  /** When the business has no name yet: "You can now sign in to your business on ZapTill". */
  yourBusiness: 'your business',
  inviteGiven: 'The owner of {business} has given you access to its ZapTill dashboard.',
  /** {address}: the sign-in address (a link); {button}: "Forgot password?" as the sign-in page shows it */
  inviteStep1: '1. Open {address} and choose {button}',
  inviteStep2: '2. Enter this email address — a 6-digit code is emailed to you.',
  inviteStep3: '3. Enter the code and choose your password, then sign in with this email and that password.',
  inviteOtp: 'Each time you sign in you also enter a one-time code (emailed to you, or from an authenticator app).',
  inviteIgnore: 'If you were not expecting this, ignore this email.',
  // ── the owner's sign-in email changed (to the old address) ──
  emailChangedSubject: 'ZapTill: the sign-in email for your business was changed',
  emailChangedBody: 'The sign-in email for {business} on ZapTill was changed by ZapTill support from this address to {email}.',
  emailChangedCall: 'If you did not ask for this, call ZapTill support straight away.',
});
