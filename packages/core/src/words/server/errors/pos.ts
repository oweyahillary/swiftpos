/**
 * server.errors.pos — the desktop POS's own refusals, made on the POS with no cloud (offline, or checked locally first):
 * the main process (apps/desktop/src/main: offlineReversal, creditSale, shiftService, sellGate, pinAttempts, ipc/*)
 * throws them in English and the screen receives only the words, so ./say.ts finds them by their words. Where the POS
 * says exactly what the cloud says (a void already done, a count reason …), the cloud's list (./sale.ts, ./shift.ts …)
 * has it already and it is not repeated here.
 */
import { defineWords } from '../../define';

export const ERR_POS_WORDS = defineWords('server.errors.pos', {
  // ── selling ──
  sellRefused: 'Your role can’t sell on this POS — ask a manager to add ‘Sell’ to your role in Settings › Roles.',
  noDiscountRight: 'Your role does not give discounts. Remove the discount, or ask someone who may.',
  tabSentToKitchen: 'This tab has items already sent to the kitchen. Recall it, then remove the items (a kitchen void).',
  onlineLicence: 'This is part of the online licence — ask ZapTill to turn it on for your business.',
  // ── a sale on account ──
  creditSelf: 'Someone else must approve this — enter the PIN of another manager (or the owner).',
  creditChosenPin: 'That PIN was not recognised. Enter the PIN of someone the owner chose to approve sales on account.',
  creditNoChosen: 'Nobody at this branch may approve sales on account yet — the owner chooses who in Settings › Credit approvals.',
  creditNotHere: 'This POS does not take sales on account.',
  creditCustomer: 'Choose the customer this sale goes on account to.',
  creditOneLeg: 'Put the account part of this sale in one payment.',
  creditNoAccess: 'You need permission to sell on account — ask a manager.',
  creditNothing: 'The amount on account must be more than nothing.',
  // ── a void or refund made offline ──
  noVoidRight: 'Your role does not void sales.',
  noRefundRight: 'Your role does not refund sales.',
  voidPinNotRecognised: 'That PIN was not recognised. Enter the PIN of someone who may void sales (or the owner) on duty.',
  refundPinNotRecognised: 'That PIN was not recognised. Enter the PIN of someone who may refund sales (or the owner) on duty.',
  voidSelf: 'Offline, someone else must approve this void — enter the PIN of another manager (or the owner) on duty.',
  refundSelf: 'Offline, someone else must approve this refund — enter the PIN of another manager (or the owner) on duty.',
  notOnThisPos: 'This sale is not on this POS. It can be voided or refunded when the POS is back online.',
  webSaleOffline: 'Offline, this POS can only void or refund the sales it rang itself. This is a web sale — do it when the POS is back online.',
  pastVoidWindow: 'This sale is {count} minutes old — past the {window} void window. Refund it instead.',
  refundRole: 'This role cannot refund sales. The owner needs to give it "Refund sales" (Roles and permissions).',
  approverPin: 'Enter the PIN of a manager (or the owner) on duty.',
  // ── the drawer ──
  noOpenShift: 'No open shift',
  noOpenShiftToClose: 'No open shift to close',
  shiftNotHere: 'That shift is not open on this POS',
  noCashier: 'No cashier — sign in with a PIN first',
  officeNoDrawer: 'This machine is a branch office/server — it has no cash drawer and cannot open a shift.',
  countFor: 'Enter the counted amount for: {methods}.',
  closeUncountedReason: 'A reason is required to close a shift without counting the drawer',
  amountAboveZero: 'Enter an amount greater than zero',
  shiftReportSignIn: 'Sign in to see a shift report.',
  // ── signing in ──
  pinLockedMinutes: 'Too many wrong PINs on this POS. Try again in {count} minutes.',
  pinLockedSeconds: 'Too many wrong PINs on this POS. Try again in {count} seconds.',
  pinCloudBusy: 'Too many PIN attempts. Try again shortly.',
  pinUnknownOffline: 'This POS does not know that PIN and cannot reach the cloud to check it. Try again, or sign out.',
  pinUnknownNoAnswer: 'This POS does not know that PIN and the cloud is not answering. Try again, or sign out.',
  nobodySignedIn: 'Nobody is signed in on this POS — sign in again.',
  moreRights: 'That person holds more rights than you — only the owner (or someone who holds as much) can change them.',
  roleNotAllowed: 'Your role does not allow this change.',
  // ── needs the cloud ──
  offlineSession: 'You signed in while offline. Menu, staff and settings changes are saved on the cloud — once the POS is online they unlock by themselves (or lock the POS and sign in again). Selling is not affected.',
  noConnection: 'No connection — menu and staff changes need internet. Try again once you are back online.',
  otherBranchesStock: 'Needs a connection — other branches\' stock is on the cloud. Try again once this POS is online.',
  orderNotHere: 'This order is not on this POS, and the POS is not signed in to the cloud.',
});
