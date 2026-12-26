/** office.daily.printing — what the web says after printing from the browser's print server (lib/reprintReceipt.ts, lib/printShiftReport.ts): Orders, Open drawers and the web POS's History. The printout itself follows the printout language. English here; Arabic and Kiswahili (drafts for the client's reviewers) in messages/office/daily.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const DAILY_PRINTING_WORDS = defineWords('office.daily.printing', {
  notConnectedReprint: 'Print server not connected on this device — open the POS to reprint.',
  notConnectedPrint: 'Print server not connected on this device — open the POS to print.',
  couldNotLoadOrder: 'Could not load the order.',
  couldNotLoadShift: 'Could not load the shift.',
  noReceiptPrinter: 'No receipt printer is configured for this branch.',
  duplicateSent: 'Duplicate receipt sent to {printer}.',
  reprintFailed: 'Reprint failed.',
  shiftSent: 'Shift report sent to {printer}.',
  shiftFailed: 'Shift report print failed.',
});
