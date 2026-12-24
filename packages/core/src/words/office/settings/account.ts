/** office.settings.account — my own sign-in (web): the sign-in code (email or an authenticator app) and the password change. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_ACCOUNT_WORDS = defineWords('office.settings.account', {
  // ChangePassword
  password: 'Password',
  passwordNote: 'Change the password you sign in with. Forgot it? Use "Forgot password?" on the sign-in page.',
  currentPassword: 'Current password',
  newPassword: 'New password (8+)',
  newPasswordAgain: 'New password again',
  notSame: 'The two new passwords are not the same.',
  couldNotChange: 'Could not change the password.',
  changePassword: 'Change password',
  // SignInSecurity
  mySignIn: 'My sign-in',
  codesOff: 'Sign-in codes are off for this business — you sign in with your password or PIN only. The owner turns them on in Settings › Business › POS options; choose how you would get your code below.',
  codesOn: 'Every web sign-in asks for a 6-digit code as well as your password or PIN.',
  inUse: ' — in use',
  email: 'Email',
  emailNote: 'A code is emailed to {email} each time you sign in.',
  app: 'Authenticator app',
  appNote: 'Google or Microsoft Authenticator on your phone — works even when email is slow.',
  step1: '1. In the authenticator app tap {plus} and scan this code.',
  cantScan: "Can't scan? Enter this key: {key}",
  step2: '2. Type the 6-digit code the app shows for ZapTill.',
  checking: 'Checking…',
  turnOn: 'Turn on',
  setUpNewPhone: 'Set up a new phone',
  useApp: 'Use an authenticator app',
  useEmail: 'Use email instead',
  lostPhone: 'Lost your phone? Ask the owner (or ZapTill support, for an owner) to reset your sign-in code to email.',
  couldNotLoad: 'Could not load.',
  couldNotStart: 'Could not start.',
  appOn: 'Authenticator app is on. Use its code next time you sign in.',
  codeWrong: 'That code is not right.',
  confirmEmail: 'Get your sign-in code by email instead of the authenticator app?',
  emailOn: 'You will get your sign-in code by email.',
  couldNotSave: 'Could not save.',
});
