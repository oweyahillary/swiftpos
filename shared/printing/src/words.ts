/**
 * words — what a printout SAYS, by key, so a receipt, kitchen ticket or dispatch ticket can print in a second language
 * (docs/SCOPE-MULTILINGUAL.md §5.3; owner, 2026-12-20: "each receipt should be independent i.e Customer can be english,
 * dispatch and kitchen arabic").
 *
 * This package has no dependencies, so it does not read the catalogues itself. The caller (the desktop's print bridge, the
 * web POS) hands a PrintLanguage per language — its `say` comes from @zaptill/core's translator (plural forms, the
 * English fallback for a word not translated yet). Without one, a printout is English from the table below, byte for
 * byte what it printed before languages existed (test/bytes.ts and test/sample.ts --check hold that).
 *
 * The English here MUST equal core's messages/en.ts `print.*` entries (tests/i18n-printouts.test.mjs): one set of words
 * for the client's reviewer to check, and no drift between the paper and the catalogue.
 */

/** Every word a printout says. The key in core's catalogues is `print.` + this. */
export const PRINT_WORDS_EN = {
  // Banners
  'void': 'VOID',
  'moved': 'MOVED',
  'duplicate': 'Duplicate Print',
  'proforma': 'BILL - NOT A RECEIPT',
  // The order type, in capitals (production tickets) and as a title (receipt)
  'typeCaps.takeaway': 'TAKEAWAY',
  'typeCaps.dine_in': 'DINE IN',
  'typeCaps.delivery': 'DELIVERY',
  'typeCaps.counter': 'COUNTER',
  'type.takeaway': 'Takeaway',
  'type.dine_in': 'Dine In',
  'type.delivery': 'Delivery',
  'type.counter': 'Counter',
  // Production tickets (kitchen, dispatch)
  'ticket.order': 'Order  {number}',
  'ticket.cashier': 'Cashier  {name}',
  'ticket.table': 'Table  {table}',
  'ticket.fromTable': 'From table  {table}',
  'ticket.rider': 'Rider  {name}',
  'ticket.note': 'NOTE: {note}',
  'ticket.reprint': 'REPRINT  {at}  (#{count})',
  'ticket.itemsToCook': '{count} items to cook',
  'ticket.bags': '{count} bags',
  // Customer receipt — the order's details
  'receipt.pin': 'PIN: {pin}',
  'receipt.tel': 'Tel: {tel}',
  'receipt.type': 'Type: {type}',
  'receipt.billNo': 'Bill No.: {number}',
  'receipt.deliveryBoy': 'Delivery Boy: {name}',
  'receipt.table': 'Table: {table}',
  'receipt.cashier': 'Cashier: {name}',
  'receipt.date': 'Date: {at}',
  'receipt.reprintAt': 'RePrint T.: {at}',
  'receipt.voided': 'Voided: {at} by {by}',
  'receipt.kots': 'Kots: {count}',
  'receipt.buyerPin': 'Buyer PIN: {pin}',
  'receipt.note': 'Note: {note}',
  // Customer receipt — the items and the money
  'receipt.item': 'Item',
  'receipt.qty': 'Qty',
  'receipt.amt': 'Amt',
  'receipt.totalQty': 'Total Qty:',
  'receipt.discount': 'Discount:',
  'receipt.subtotal': 'SubTotal:',
  'receipt.ctl': 'CTL ({rate}%)',
  'receipt.vat': 'VAT ({rate}%)',
  'receipt.roundOff': 'Round Off:',
  'receipt.total': 'Total:',
  'receipt.tip': 'Tip:',
  'receipt.deliveryFee': 'Delivery fee:',
  'receipt.delivery': 'Delivery:',
  'receipt.free': 'FREE',
  'receipt.pay': 'PAY: {amount}',
  'receipt.account': 'Account: {account}',
  'receipt.change': 'CHANGE',
  'receipt.payCash': 'CASH',
  'receipt.payCard': 'CARD',
  'receipt.thankYou': 'Thank you for your business!',
  'receipt.taxOnRequest': 'TAX RECEIPT UPON REQUEST',
} as const;

export type PrintWordKey = keyof typeof PRINT_WORDS_EN;
export type PrintWordVars = Record<string, string | number>;

/** The printout keys, in the order above — the catalogues carry each as `print.<key>`. */
export const PRINT_WORD_KEYS = Object.keys(PRINT_WORDS_EN) as PrintWordKey[];

/**
 * One language a printout prints in. `latin` = the printer's own font can print it (English, Kiswahili); otherwise
 * (Arabic) its lines are drawn as images — scriptRaster.ts.
 */
export interface PrintLanguage {
  code: string;
  dir: 'ltr' | 'rtl';
  latin: boolean;
  say: (key: PrintWordKey, vars?: PrintWordVars) => string;
}

/** {placeholders} filled; one this call does not fill stays visible, as core's engine does. */
export function fillWords(template: string, vars?: PrintWordVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** English from this package's own table — what every printout used before languages, and the default. */
export const ENGLISH_PRINT: PrintLanguage = {
  code: 'en',
  dir: 'ltr',
  latin: true,
  say: (key, vars) => fillWords(PRINT_WORDS_EN[key], vars),
};

/** The three printouts a business sets a language for (core languages.ts PRINT_DOCUMENTS). A station's kind is one. */
export type PrintoutKind = 'receipt' | 'kitchen' | 'dispatch';

/**
 * Each printout's languages, in print order: [primary] or [English, second] for "both". Absent or empty = English.
 * Built by the caller from the owner's settings (core printLanguagesFor).
 */
export type PrintLanguagesByKind = Partial<Record<PrintoutKind, PrintLanguage[]>>;
