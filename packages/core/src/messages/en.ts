/**
 * English — the base catalogue. Every key ZapTill translates is defined HERE first; each other language must carry
 * every key (messages/index.ts types them against this file, and tests/i18n-foundation.test.mjs checks the words).
 *
 * Keys are grouped by where they show: lang.* (the language settings and toggle), common.* (words many screens share).
 * Phase 2 (docs/SCOPE-MULTILINGUAL.md) adds pos.*, shift.*, receipt.* as each screen moves over.
 */
export const en = {
  // ── The names of the languages, as this language says them ──
  'lang.name.en': 'English',
  'lang.name.ar': 'Arabic',
  'lang.name.sw': 'Kiswahili',

  // ── The toggle on every screen ──
  'lang.toggle.title': 'Switch language',
  'lang.toggle.to': 'Switch to {language}',

  // ── Settings › Business › Languages ──
  'lang.settings.title': 'Languages',
  'lang.settings.explain': 'English is always available. Choose one more language for your business: every POS, and every person on the dashboard, switches between English and it with one tap.',
  'lang.settings.second': 'Second language',
  'lang.settings.none': 'None (English only)',
  'lang.settings.draft': 'draft translation',
  'lang.settings.draftNote': 'A draft translation has not been checked by a native speaker yet. Words not translated yet show in English.',
  'lang.settings.rtlNote': '{language} reads right to left: the screens mirror when it is chosen.',
  'lang.settings.needsSecond': 'Choose a second language first.',
  'lang.settings.default': 'Screens start in',
  'lang.settings.defaultNote': 'Each POS, and each person on the dashboard, can still switch with one tap — and keeps its own choice.',
  'lang.settings.printouts': 'Printouts',
  'lang.settings.printoutsNote': 'Each printout has its own language — for example the customer receipt in English and the dispatch ticket in {language}.',
  'lang.settings.saved': 'Saved',
  'lang.print.receipt': 'Customer receipt',
  'lang.print.kitchen': 'Kitchen ticket',
  'lang.print.dispatch': 'Dispatch ticket',
  'lang.mode.en': 'English only',
  'lang.mode.second': '{language} only',
  'lang.mode.both': 'English and {language}',

  // ── Printouts (shared/printing words.ts holds the same English — tests/i18n-printouts.test.mjs) ──
  'print.void': 'VOID',
  'print.moved': 'MOVED',
  'print.duplicate': 'Duplicate Print',
  'print.proforma': 'BILL - NOT A RECEIPT',
  'print.typeCaps.takeaway': 'TAKEAWAY',
  'print.typeCaps.dine_in': 'DINE IN',
  'print.typeCaps.delivery': 'DELIVERY',
  'print.typeCaps.counter': 'COUNTER',
  'print.type.takeaway': 'Takeaway',
  'print.type.dine_in': 'Dine In',
  'print.type.delivery': 'Delivery',
  'print.type.counter': 'Counter',
  'print.ticket.order': 'Order  {number}',
  'print.ticket.cashier': 'Cashier  {name}',
  'print.ticket.table': 'Table  {table}',
  'print.ticket.fromTable': 'From table  {table}',
  'print.ticket.rider': 'Rider  {name}',
  'print.ticket.note': 'NOTE: {note}',
  'print.ticket.reprint': 'REPRINT  {at}  (#{count})',
  'print.ticket.itemsToCook': '{count} items to cook',
  'print.ticket.bags': '{count} bags',
  'print.receipt.pin': 'PIN: {pin}',
  'print.receipt.tel': 'Tel: {tel}',
  'print.receipt.type': 'Type: {type}',
  'print.receipt.billNo': 'Bill No.: {number}',
  'print.receipt.deliveryBoy': 'Delivery Boy: {name}',
  'print.receipt.table': 'Table: {table}',
  'print.receipt.cashier': 'Cashier: {name}',
  'print.receipt.date': 'Date: {at}',
  'print.receipt.reprintAt': 'RePrint T.: {at}',
  'print.receipt.voided': 'Voided: {at} by {by}',
  'print.receipt.kots': 'Kots: {count}',
  'print.receipt.buyerPin': 'Buyer PIN: {pin}',
  'print.receipt.note': 'Note: {note}',
  'print.receipt.item': 'Item',
  'print.receipt.qty': 'Qty',
  'print.receipt.amt': 'Amt',
  'print.receipt.totalQty': 'Total Qty:',
  'print.receipt.discount': 'Discount:',
  'print.receipt.subtotal': 'SubTotal:',
  'print.receipt.ctl': 'CTL ({rate}%)',
  'print.receipt.vat': 'VAT ({rate}%)',
  'print.receipt.roundOff': 'Round Off:',
  'print.receipt.total': 'Total:',
  'print.receipt.tip': 'Tip:',
  'print.receipt.deliveryFee': 'Delivery fee:',
  'print.receipt.delivery': 'Delivery:',
  'print.receipt.free': 'FREE',
  'print.receipt.pay': 'PAY: {amount}',
  'print.receipt.account': 'Account: {account}',
  'print.receipt.change': 'CHANGE',
  'print.receipt.payCash': 'CASH',
  'print.receipt.payCard': 'CARD',
  'print.receipt.thankYou': 'Thank you for your business!',
  'print.receipt.taxOnRequest': 'TAX RECEIPT UPON REQUEST',

  // ── POS screens (phase 2b) ──
  // ── end POS screens ──

  // ── Product names (phase 3) ──
  'product.secondName.label': 'Name in {language}',
  'product.secondName.optional': '(optional)',
  'product.secondName.placeholder': 'Translation of “{name}”',
  'product.secondName.compact': 'In {language}',
  'product.secondName.hint': 'Typed by you or your reviewer. POS screens and printouts in {language} show it; empty = the English name.',
  'product.secondName.add': '+ Name in {language}',
  'product.secondName.save': 'Save',
  // ── end product names ──

  // ── Shared words ──
  'common.items': { one: '{count} item', other: '{count} items' },
} as const;
