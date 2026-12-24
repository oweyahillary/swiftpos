/**
 * server.errors.access — who may do what, and the business's plan: cloud access paused, a feature not on the plan,
 * "only the owner …", a branch that is not yours, limits (middleware/auth.ts, middleware/rbac.ts, lib/cloudPlan.ts,
 * lib/branchPauseScope.ts, routes/controls.ts, routes/business.ts, routes/staff.ts, routes/orders.ts …). Keys and English
 * as in ./sale.ts.
 */
import { defineWords } from '../../define';

export const ERR_ACCESS_WORDS = defineWords('server.errors.access', {
  // ── the plan ──
  'CLOUD_ACCESS_PAUSED': 'Your ZapTill cloud access is paused. Call {phone} to renew.',
  'CLOUD_TRIAL_ENDED': 'Your cloud trial has ended. Contact ZapTill to keep the web dashboard — your points of sale keep working.',
  'BRANCH_PAUSED': 'This branch\'s cloud access is paused. Call {phone} to renew.',
  'BRANCH_PICKED_PAUSED': 'This branch\'s cloud access is paused. Pick another branch.',
  'CLOUD_SUBSCRIPTION_ENDED': 'This business\'s ZapTill cloud subscription has ended. The POS keeps selling and keeps its sales; they are sent when it is renewed. Call or WhatsApp ZapTill on {phone}.',
  'CLOUD_SUBSCRIPTION_ENDED.trial': 'This business\'s ZapTill cloud trial has ended. The POS keeps selling and keeps its sales; they are sent when it is renewed. Call or WhatsApp ZapTill on {phone}.',
  'WEB_SURFACE_REQUIRED': 'This feature requires web portal access. Please contact ZapTill to upgrade.',
  'ANALYTICS_OFF': 'Analytics is part of ZapTill Premium — contact ZapTill to enable it.',
  'ATTENDANCE_OFF': 'Attendance is part of ZapTill Premium — contact ZapTill to enable it.',
  'ATTENDANCE_OFF.branch': 'This branch does not have Attendance. ZapTill turns it on per branch.',
  'THEMES_OFF': 'Per-branch branding is part of Themes — ask ZapTill to turn it on.',
  'ADMIN_ONLY_FEATURE': 'This setting is managed by ZapTill support.',
  'ADMIN_ONLY_FEATURE.languages': 'Languages are not switched on for this business — ask ZapTill support.',
  // ── only the owner … ──
  'OWNER_ONLY.setting': 'Only the owner can change that setting.',
  'OWNER_ONLY.signInCodes': 'Only the owner can change sign-in codes.',
  'OWNER_ONLY.webPos': 'Only the owner can turn the online (web) POS on or off.',
  'OWNER_ONLY.approvalPin': 'Only the owner can change the approval PIN option.',
  'OWNER_ONLY.phonePos': 'Only the owner sets who sees the online POS on the phone.',
  'OWNER_ONLY.mpesa': 'Only the owner can see or change the M-Pesa details.',
  'OWNER_ONLY.c2b': 'Only the owner can see or change M-Pesa payment notifications.',
  'OWNER_ONLY.webAccess': 'Only the owner gives or takes away web dashboard access.',
  'OWNER_ONLY.partner': 'Only the owner can add a partner.',
  'OWNER_ONLY.colours': 'Only the owner chooses the brand colours.',
  'OWNER_ONLY.lossAlerts': 'Only the owner can change loss-prevention alerts.',
  'OWNER_ONLY.tanks': 'Only the owner sets up a tank or pump for every branch.',
  'OWNER_ONLY.offerBranches': 'Only the owner creates an offer for more than one branch.',
  'OWNER_ONLY.offerChange': 'Only the owner changes an offer that runs at more than your branch.',
  'OWNER_ONLY.offerDelete': 'Only the owner deletes an offer that runs at more than your branch.',
  'OWNER_ONLY.resetCode': 'Only the owner can reset a sign-in code.',
  'PARTNER_OWNER_ONLY': 'A General Manager with web dashboard access is a partner — only the owner gives or takes it away.',
  'PEER_CREDENTIALS': 'Only the owner changes the PIN or e-mail of someone with the same permissions as you.',
  'REPORT_EMAILS_OWNER': 'Only the owner or a partner chooses who receives the report e-mails.',
  // ── your branch ──
  'BRANCH_SCOPE': 'You do not have access to this branch',
  'BRANCH_SCOPE.noAccess': 'No access to that branch',
  'BRANCH_SCOPE.own': 'You can see your own branch only.',
  'BRANCH_SCOPE.owns': 'You can see your own branches only.',
  'BRANCH_SCOPE.choose': 'Choose one of your branches.',
  'PICK_ONE_BRANCH': 'Pick one of your branches for this.',
  'TERMINAL_WRITE_FORBIDDEN': 'This terminal cannot make that change. Use the web dashboard.',
  'PERSON_ONLY.tills': 'A POS cannot use POS & days — a person signs in.',
  // ── staff and rights ──
  'NOT_ALLOWED.grant': 'You cannot give someone permissions you do not hold',
  'NOT_ALLOWED.role': 'You are not allowed to assign this role',
  'BRANCH_SCOPE.staff': 'You can only assign staff to your own branch',
  'BRANCH_SCOPE.manageStaff': 'You can only manage staff in your own branch',
  // ── limits ──
  'RANGE_TOO_LONG': 'Choose a period of at most {count} days.',
  'NAME_TAKEN.table': 'A table named "{name}" already exists in this branch',
});
