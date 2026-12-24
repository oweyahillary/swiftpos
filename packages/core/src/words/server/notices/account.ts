/**
 * server.notices.account — the emails about a person's own sign-in: the password reset code (lib/passwordReset.ts), the
 * sign-in code (lib/loginOtp.ts) and the sign-in pause after wrong attempts (lib/accountLockNotice.ts, A507 / A514).
 */
import { defineWords } from '../../define';

export const NOTICE_ACCOUNT_WORDS = defineWords('server.notices.account', {
  hiName: 'Hi {name},',
  hi: 'Hi,',
  resetSubject: 'ZapTill password reset code: {code}',
  resetAsked: 'Someone asked to reset the password of your ZapTill account. Your reset code is:',
  resetWorks: 'It works for {minutes} minutes. If you did not ask for this, ignore this email — your password stays as it is.',
  codeSubject: 'ZapTill sign-in code: {code}',
  codeIs: 'Your ZapTill sign-in code is:',
  codeWorks: 'It works for {minutes} minutes. If you did not just try to sign in, change your password and tell ZapTill support.',
  lockSubject: 'ZapTill: sign-in paused after wrong attempts',
  lockBody: 'There were too many wrong sign-in attempts for this account on {where}, so signing in with it is paused for {minutes} minutes ({when}, {zone}).',
  lockBodyFrom: 'There were too many wrong sign-in attempts for this account on {where}, so signing in with it is paused for {minutes} minutes ({when}, {zone}, from address {ip}).',
  whereDashboard: 'the web dashboard',
  wherePos: 'the web POS',
  lockWait: 'If this was you, wait {minutes} minutes and try again.',
  notYouLead: 'If it was not you',
  notYouRest: ', someone may be trying to get into your account: change your password (or PIN) as soon as you can, and call ZapTill support.',
  zoneEastAfrica: 'East Africa time',
  zoneCity: '{city} time',
});
