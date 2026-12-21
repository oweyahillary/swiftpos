import type { PrintLanguagesByKind } from './words';
import type { MonoRaster } from './raster';
/**
 * types — the contract between the POS and the printer.
 *
 * Nothing here imports from the existing print code. The old path rendered HTML
 * and handed it to a browser or a shelled-out PowerShell command; this one
 * builds bytes. Sharing a type with the old path would drag the old shape along
 * with it, so this file starts from the order and nothing else.
 *
 * MONEY IS INTEGER CENTS, EVERYWHERE.
 * A `Cents` is a whole number of the smallest currency unit. 890.00 KES is
 * 89000. There is no float arithmetic on money anywhere in this package, and no
 * value crosses this boundary as a string. The one unavoidable exception is the
 * NET figure, which is a division and therefore inexact — see money.ts, which
 * documents exactly where that rounding happens and why the receipt carries a
 * Round Off line to absorb it.
 */

export type Cents = number;

/** ─── What the customer chose ──────────────────────────────────────────────
 * An attribute is a free or priced choice on a unit — Spice: Spicy. It carries
 * a count because a 3PC Chicken can be 1 spicy and 2 normal, so the counts
 * across one group sum to the unit's portion count.
 */
export interface UnitAttribute {
  group: string;
  option: string;
  /** Multilingual phase 3: the option's name in the business's second language, when the owner typed one (itemNames.ts). */
  optionSecond?: string;
  /** How many portions of the unit carry this option. */
  count: number;
  priceDelta: Cents;
}

/**
 * A unit is one component of a sold line, resolved at sale time: a real
 * catalogue product with its own name, its own quantity, and its own routing.
 * A flat product sold on its own has no units at all.
 *
 * `stationIds` is FROZEN AT SALE TIME, not resolved at print time. A reprint of
 * a six-month-old order must produce the paper that came out then, not the
 * paper today's category routing would produce.
 */
export interface OrderUnit {
  productId: string;
  /** Snapshot. Never look this up live. */
  name: string;
  /**
   * Multilingual phase 3: the product's name in the business's second language, when the owner typed one. Read from the
   * menu when the paper is printed (the order keeps English names only), so a reprint shows today's translation.
   */
  nameSecond?: string;
  /** How many of this product. */
  quantity: number;
  /** How many individually-choosable portions one unit contains. 3PC Chicken = 3. */
  portions: number;
  /** 0 when included as standard; positive when the customer paid to change it. */
  priceDelta: Cents;
  /** True when the customer actively picked this, whether or not it cost anything. */
  chosen: boolean;
  attributes: UnitAttribute[];
  stationIds: string[];
  /**
   * A559: an extra the customer added to the line ("Extra Cheese"). It prints under its dish ("+ Extra Cheese") on the
   * stations its line goes to and on dispatch, but it is not a dish of its own: it never earns a line a place on a ticket
   * (the line's own routing does) and it is not counted in "items to cook".
   */
  modifier?: boolean;
}

export interface OrderLine {
  /** Snapshot of the sellable item's name. */
  name: string;
  /** Multilingual phase 3: the item's name in the business's second language, when the owner typed one (as OrderUnit). */
  nameSecond?: string;
  quantity: number;
  /**
   * Where the LINE ITSELF routes, for a flat product that has no units — a
   * bottled soda routes to dispatch and must not reach the fryer. For a line
   * that does have units, routing is carried by the units and this is ignored:
   * a combo's parent name is a heading, not something anyone cooks.
   */
  stationIds: string[];
  /** Gross, tax-inclusive, for ONE of this line before any unit deltas. */
  unitPrice: Cents;
  /** Gross, tax-inclusive, for the whole line INCLUDING unit deltas. */
  lineTotal: Cents;
  units: OrderUnit[];
  /** Free-text kitchen note the cashier typed ("3 normal, 2 spicy", "No salt"). One printed row per typed line (A367). */
  note?: string;
  /**
   * A577: a line sold by MEASURE — weighed goods ("kg", or "g" for an item shown in grams) or litres — whose `quantity`
   * is that measure (kilograms for both kg and g). The receipt prints it as one item with "0.452 kg @ 650/kg" under it,
   * the kitchen ticket as "0.452 kg  GOAT MEAT". Omitted: a whole-number quantity prints as before; a fractional one
   * (a line from before A577, fuel) is still printed as a measure, without a unit.
   */
  measureUnit?: string;
  /**
   * Owner, 2026-11-04: a restaurant's course ("Starters", "Mains" …). The kitchen and dispatch tickets print a heading
   * ("-- MAINS --") above a course's first dish; the receipt ignores it. Omitted (every order without courses): the
   * tickets print exactly as before.
   */
  course?: string;
}

export type OrderType = 'takeaway' | 'dine_in' | 'delivery' | 'counter';

export interface PaymentLeg {
  /** Shown verbatim in the Payment Detail block. */
  label: string;
  amount: Cents;
}

export interface Order {
  billNumber: string;
  orderType: OrderType;
  cashierName: string;
  /** When the sale happened. NOT when it synced, and NOT when it printed. */
  soldAt: Date;
  tableNumber?: string;
  deliveryPerson?: string;
  lines: OrderLine[];
  payments: PaymentLeg[];
  changeGiven: Cents;
  /** Gross tax-inclusive total actually charged. The source of truth. The BILL: after any discount, never the tip. */
  total: Cents;
  /** Discount taken off the lines (gross, tax-inclusive). The lines sum to total + discount. Omitted = none. */
  discount?: Cents;
  /** A445: the offers inside `discount` (gross, tax-inclusive), each printed by name; what is left of `discount` prints as
   *  "Discount:". Omitted = the one "Discount:" line, byte-identical to before. */
  offers?: Array<{ name: string; amount: Cents }>;
  /** Tip on top of the bill. Not a sale and not taxed — printed after the total; the customer pays total + tip. */
  tip?: Cents;
  /** 0.6.27: delivery fee on top of the bill (pass-through to the rider). Not a sale, not taxed — printed after the
   *  total with the tip; the customer pays total + tip + fee. Omitted = none. */
  deliveryFee?: Cents;
  /** 0.6.33: a FREE delivery — the shop pays the rider, the customer pays no fee. Prints "Delivery: FREE"; `deliveryFee`
   *  (the rider's fee) is then not printed and not in PAY. Omitted = the customer pays the fee. */
  deliveryFree?: boolean;
  /** How many kitchen tickets this order produced, for the Kots line. */
  kotCount: number;
  /** A367: the cashier's note on the whole order ("deliver to gate B"). Printed under the header. Omitted = none. */
  note?: string;
  /** A607: the buyer's KRA PIN for this sale ("Buyer PIN: A123456789Z", under the order's lines of information). Omitted =
   *  none — the receipt is byte-identical to before. */
  buyerPin?: string;
}

/** ─── Configuration ────────────────────────────────────────────────────────
 * Every field the operator can set. A field left undefined does not print — the
 * line disappears entirely rather than printing an empty label.
 */
export interface BusinessConfig {
  name: string;
  branchName?: string;
  /** Owner, 2026-12-21: the business's names at the top of a customer receipt, top to bottom, in the owner's order (the
   *  caller works them out with @zaptill/core/languages businessNameLines). `english` = the business's own name, printer
   *  text; any other is the name in the second language. Empty = the logo carries the name. Absent = `name` alone. */
  nameLines?: Array<{ text: string; lang: string; dir: 'ltr' | 'rtl'; english: boolean }>;
  /** Owner's editable header lines, printed under the business/branch name — the
   *  same text the on-screen ReceiptView shows. One entry per line. */
  header?: string;
  kraPin?: string;
  telephone?: string;
  /** Label and value are separate so a Paybill client is not stuck saying "Buy Goods". */
  tillLabel?: string;
  tillNumber?: string;
  thankYouMessage?: string;
  deliveryMessage?: string;
  /**
   * The fixed closing line above the tax line and the credit. Defaults to
   * "Thank you for your business!" when absent — it is deliberately NOT the
   * owner's editable footer box (that is thankYouMessage), so a blank box never
   * produces a receipt that ends on the payment line.
   */
  closingMessage?: string;
  footerCredit?: string;
  currencyCode: string;
  /** As a percentage, e.g. 16 for 16%. */
  vatRate: number;
  ctlRate: number;
  /** A310: client logo as a pre-thresholded 1-bit raster, printed centred above
   *  the business name on CUSTOMER RECEIPTS only. Absent = no logo, receipt
   *  identical to before. The caller resolves the client's toggle before setting
   *  this; the renderer never decides whether a logo is wanted. */
  logoRaster?: MonoRaster;
  /** A530/A538: the four receipt switches the admin portal sets per client (shared/posFeatures.ts). Absent, or every
   *  switch false = the standard (classic layout, ~3.75 mm, small logo, 1-line feed); spacing + fullLogo + extraFeed true
   *  with compactLayout false = the receipt as it printed before 1.0.20, byte for byte. */
  receiptClassic?: ReceiptClassic;
  /** A551: 'kitchen_font_b' (admin portal, per client) — kitchen tickets in the printer's smaller Font B (64 / 42 a line,
   *  A543's layout). Absent / false = the standard: kitchen tickets in Font A, the dispatch ticket's font (owner,
   *  2026-10-21, on paper: "kitchen receipt use the same font as the despatcher"). A543's `kitchenFontA` (Font A when
   *  Font B was the standard) is not read any more. Dispatch tickets and receipts are Font A either way. */
  kitchenFontB?: boolean;
  /** A580 (owner, 2026-10-23: no kitchen words at a shop): false = a business with no kitchen (retail, minimart,
   *  petrol_station, parking, other) — the customer receipt has no "Kots: 0" line. Absent / true = a restaurant or café
   *  (or a type not known yet): the Kots line as before, byte for byte. The caller decides from the business type. */
  kitchenTickets?: boolean;
}

/**
 * A530 (owner, 2026-10-19: "I feel the receipt is too long wasting paper") made the receipt compact; A538 (owner,
 * 2026-10-21: "it feels congested everywhere … top arrangement totally off" — "go back to the old layout", "line spacing in
 * the middle, about 3.75 mm") made the classic layout the standard again. Each switch changes one part, per client.
 */
export interface ReceiptClassic {
  /** 'receipt_classic_spacing' — ESC 2 (1/6", ~4.23 mm) between lines, not ESC 3 30 (~3.75 mm, A538). */
  spacing?: boolean;
  /** 'receipt_full_logo' — the stored logo as it is (up to 288 dots, 36 mm), not scaled to 120 dots (15 mm). */
  fullLogo?: boolean;
  /** A538: 'receipt_compact_layout' — A530's compact lines (Type + Bill No. and Cashier + time on one line each, no Kots,
   *  Round Off only when not zero, Total only with a tip or fee, no Payment Detail heading, 5 rules). Opt-in. */
  compactLayout?: boolean;
  /** 'receipt_extra_feed' — 3 lines fed before the cut, not 1 (a cutter that clips the last line). */
  extraFeed?: boolean;
}

export type StationKind = 'kitchen' | 'dispatch' | 'receipt';

/**
 * How a station renders. These are FLAGS, not three hardcoded document types —
 * a client with a bar, a grill and a cold pass configures five stations off the
 * same struct and no code changes.
 */
export interface StationConfig {
  id: string;
  name: string;
  kind: StationKind;
  paperWidthMm: 58 | 80;

  /** 'routed' = units whose stationIds include this station.
   *  'all'    = every unit on the order, regardless of routing.
   *  'none'   = parent lines only; units are not listed. */
  includeUnits: 'routed' | 'all' | 'none';

  showPrices: boolean;
  /** Print units the customer did NOT change. Dispatch wants them; a receipt does not. */
  showUnchangedUnits: boolean;
  /** Per-unit price deltas beneath the parent line. */
  showOptionPrices: boolean;
  /** Double-height the sellable item's name. */
  emphasizeParent: boolean;
  /** Collapse identical units across different lines into one row. */
  aggregateUnits: boolean;
  /** The "5 items to cook" / "3 bags" line. */
  showFooterCount: boolean;

  /** 'inline-when-simple' puts a single whole-unit attribute on the item's own
   *  line and only breaks to a sub-line when the choice is split across
   *  portions. 'always-sublines' never does. */
  attributeStyle: 'inline-when-simple' | 'always-sublines';

  openCashDrawer: boolean;
  cutPaper: boolean;
  /** Blank lines fed before the cut so the tear-off clears the print head. */
  feedBeforeCut: number;
}

export interface PrintContext {
  order: Order;
  business: BusinessConfig;
  station: StationConfig;
  /** Set on any copy after the first. Drives the Duplicate Print banner. */
  reprint?: { at: Date; count: number };
  /** A264/A269: a pre-payment BILL (Print Bill), not a fiscal receipt. */
  proforma?: boolean;
  /** Set when the order was voided. Drives the VOID layout. */
  voided?: { at: Date; by: string; reason?: string };
  /** Owner, 2026-11-05: Transfer table — the items the kitchen already has, again under MOVED, with the table they left
   *  (the order's tableNumber is the new one). Production tickets only. */
  moved?: { from: string };
  /**
   * Multilingual (docs/SCOPE-MULTILINGUAL.md §5.3): each printout's language(s), in print order — the owner's choice per
   * printout (receipt, kitchen, dispatch: English, the second language, or both). Absent = English, as before.
   */
  languages?: PrintLanguagesByKind;
}
