/**
 * render — an order becomes a Document for one station.
 *
 * ── ONE RENDERER, NOT THREE ──────────────────────────────────────────────────
 * Kitchen, dispatch and customer receipt are not three document types. They are
 * one document under three sets of flags. The previous code had three separate
 * builders (printReceipt, printKOT, printDispatcher) and they drifted, the same
 * way the two order endpoints on the server drifted — a fix landed in one and
 * not the others. Anything that reads as a difference between the three tickets
 * is a field on StationConfig, so a client with a bar, a grill and a cold pass
 * configures five stations and nothing here changes.
 *
 * The one place `kind` is consulted is the skeleton: a receipt carries a
 * business header and a tax footer; a production ticket carries a station
 * banner and a count. Everything inside those skeletons is flag-driven.
 *
 * ── NOTHING IS RESOLVED AT PRINT TIME ────────────────────────────────────────
 * Product names, prices, station routing and attributes all arrive on the
 * order, snapshotted at sale. A reprint of a six-month-old order reproduces the
 * paper that came out then, not what today's menu would produce.
 * The one exception is a name's SECOND-LANGUAGE form (multilingual phase 3: `nameSecond`, `optionSecond`): the caller
 * reads it from the menu as it prints, because the order keeps English names only. A printout in English never reads it.
 */

import type { PrintContext, Order, OrderLine, OrderUnit, Cents } from './types';
import { DocBuilder, type Document } from './document';
import { splitTax, netOf, formatCents } from './money';
import { columnsFor, center, rule, pair, pairOrStack, hangingWrap, indentedWrap, itemRow, subRow, wrap, wrapAuthored, itemColumns, sanitize,
  nameWithVariant } from './layout';
import { fitMonoRaster, RECEIPT_LOGO_MAX_WIDTH, RECEIPT_LOGO_PRINT_MAX_HEIGHT } from './raster';
import { ENGLISH_PRINT, PRINT_WORDS_EN, type PrintLanguage, type PrintWordKey, type PrintWordVars } from './words';
import { Voice, languagesFor } from './voice';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const p2 = (n: number) => String(n).padStart(2, '0');

/** "Wed 05 Aug 19:42" — production tickets, where the day matters more than the year. */
function shortStamp(d: Date): string {
  return `${DAYS[d.getDay()]} ${p2(d.getDate())} ${MONTHS[d.getMonth()]} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** "2026-08-05 19:42:11" — receipts, which are a record. */
function fullStamp(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ` +
         `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

/** A530: "05/08/26 19:42" — the compact receipt's date, when the full stamp does not fit beside the cashier (58 mm). */
function compactStamp(d: Date): string {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${p2(d.getFullYear() % 100)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/**
 * A538: the receipt's standard line spacing — ESC 3 30, 30 dots (~3.76 mm at 203 dpi) for a 24-dot Font A glyph, where
 * ESC 2 gives ~34 (1/6", ~4.23 mm). A530 had 26 (~3.25 mm); on a real printer the owner (2026-10-21) found it "congested
 * everywhere" and chose "line spacing in the middle, about 3.75 mm". 'receipt_classic_spacing' still gives ESC 2.
 */
export const RECEIPT_LINE_SPACING_DOTS = 30;
/** A530: lines fed before the cut (GS V 66 0 already carries the last line to the blade) — kept by A538. */
export const COMPACT_CUT_FEED = 1;
/** A540: the thin gap between the order's info lines on the standard receipt — 10 dots, about 1.25 mm at 203 dpi. */
export const INFO_GAP_DOTS = 10;
/**
 * A543: a Font B kitchen line every 24 dots (ESC 3 24, ~3.0 mm). Font B's glyph is 17 dots tall, so ESC 2 (1/6", ~34
 * dots) would leave the same line height as Font A and save paper only where a line no longer wraps — almost nowhere
 * on a kitchen ticket. 24 leaves 7 dots (~0.9 mm) between lines: more air, for its glyph, than the receipt's standard
 * 30 gives Font A's 24 (6 dots), which the owner found right ("line spacing in the middle"). Double-height dish names
 * (34 dots) keep ESC 2, as on the receipt (escpos.ts). A551: Font B is the opt-in now ('kitchen_font_b'); the standard
 * kitchen ticket is Font A at ESC 2, like the dispatch ticket.
 */
export const KITCHEN_FONT_B_LINE_SPACING_DOTS = 24;
/**
 * A551 (owner, 2026-10-21, on paper: "reduce the spacing between item in the kitchen printer; spacing between content is
 * okay but items i feel its too big"): kitchen and dispatch tickets put a thin gap between one item and the next — ESC J
 * 10, about 1.25 mm (the receipt's A540 info gap) — instead of a blank line (ESC 2, 34 dots, ~4.2 mm). An item's own rows
 * (its name, components, attributes, notes), the header and the footer are spaced as before.
 */
export const ITEM_GAP_DOTS = 10;
/** A551 (owner: "spacing at the end of packaging and kitchen receipt"): kitchen and dispatch tickets feed 1 line before
 *  the cut, as the receipt does (A530/A538) — GS V 66 0 carries the last line to the blade. A tear-off printer (no cut)
 *  still feeds the station's feedBeforeCut (3). */
export const PRODUCTION_CUT_FEED = 1;

/** 16 -> "16", 2 -> "2", 16.5 -> "16.5". Never "16.00%" on a receipt. */
function rate(n: number): string {
  return String(Number(n.toFixed(2)));
}

/**
 * "all spicy" / "1 spicy, 2 normal" / "spicy".
 *
 * A single option covering every portion reads as "all X" when there is more
 * than one portion, and bare "X" when there is only one — "all spicy" on a
 * single burger is noise. A split lists every part, because the cook needs the
 * counts and the customer needs the record if they are charged for it.
 */
function describeAttributes(unit: OrderUnit): string {
  if (!unit.attributes.length) return '';
  const total = unit.attributes.reduce((a, x) => a + x.count, 0);
  if (unit.attributes.length === 1) {
    const only = unit.attributes[0];
    const whole = only.count >= unit.portions && unit.portions > 1;
    return whole ? `all ${only.option}` : only.option;
  }
  return unit.attributes
    .filter(a => a.count > 0)
    .map(a => (total === unit.portions ? `${a.count} ${a.option}` : `${a.count} x ${a.option}`))
    .join(', ');
}

// ── A577: lines sold by measure (weighed goods, litres) ─────────────────────────────────────────────────────────────

/** A line whose quantity is a measure: it says so (measureUnit), or its quantity is not a whole number. */
export function isMeasured(line: OrderLine): boolean {
  return !!line.measureUnit || !Number.isInteger(line.quantity);
}

/** A quantity to at most 3 decimals, no trailing zeros: 0.452 → "0.452", 1.5 → "1.5". */
function measureQty(q: number): string {
  if (Number.isInteger(q)) return String(q);
  return String(Math.round(q * 1000) / 1000);
}

/** The measure as read on paper: "0.452 kg", "452 g" (an item shown in grams; the quantity is kg), "20.5 L", "0.75". */
export function measureText(line: OrderLine): string {
  const unit = line.measureUnit;
  if (unit === 'g') return `${Math.round(line.quantity * 1000)} g`;
  if (unit === 'kg') return `${(Math.round(line.quantity * 1000) / 1000).toFixed(3)} kg`;
  return unit ? `${measureQty(line.quantity)} ${unit}` : measureQty(line.quantity);
}

/** A price per unit without empty cents: 65000 → "650", 65050 → "650.50". */
function perUnitPrice(cents: Cents): string {
  return cents % 100 === 0 ? String(cents / 100) : formatCents(cents);
}

/** "0.452 kg @ 650/kg" — a gram-shown item is still priced per kg ("452 g @ 650/kg"); no unit: "0.75 @ 650". */
export function measureRow(line: OrderLine): string {
  const per = line.measureUnit === 'g' ? 'kg' : line.measureUnit;
  return `${measureText(line)} @ ${perUnitPrice(line.unitPrice)}${per ? `/${per}` : ''}`;
}

function visibleUnits(line: OrderLine, ctx: PrintContext): OrderUnit[] {
  const { station } = ctx;
  if (station.includeUnits === 'none') return [];
  let units = line.units;
  if (station.includeUnits === 'routed') {
    units = units.filter(u => u.stationIds.includes(station.id));
  }
  if (!station.showUnchangedUnits) {
    units = units.filter(u => u.chosen || u.priceDelta !== 0 || u.attributes.length > 0);
  }
  return units;
}

/**
 * A551 (owner, 2026-10-21: "on items with variants assume chicken burger instead of writing `Chicken burger` then
 * `  Chicken burger spicy` why not write `Chicken burger - Spicy` we avoid 2 lines of the same item"): the unit that only
 * carries a line's variant — the one toUnits (routing.ts) makes for a product sold with a variant and no components: the
 * product's own name, one of it, one portion, no price of its own, the variant options as its attributes. Its options go
 * on the line's own row ("Chicken Burger - Spicy", nameWithVariant) and the unit prints no row of its own. Any other unit
 * (a combo's component, a modifier, a split "1 spicy, 2 normal") prints as before.
 */
function variantUnit(line: OrderLine): OrderUnit | undefined {
  const key = (s: string) => sanitize(s).trim().toLowerCase();
  const name = key(line.name);
  if (!name) return undefined;
  return line.units.find(u => u.attributes.length > 0 && u.quantity === 1 && u.portions <= 1 && u.priceDelta === 0
    && key(u.name) === name);
}

/** A551: the line's printed name — with its variant when a unit carries one (variantUnit) — and that unit. */
function lineHeading(line: OrderLine): { name: string; folded?: OrderUnit } {
  const folded = variantUnit(line);
  if (!folded) return { name: line.name };
  return { name: nameWithVariant(line.name, folded.attributes.map(a => a.option)), folded };
}

/**
 * A556 (owner, on paper after A551: "YOU DID NOT DO THIS ON THE RECEIPT WE STILL HAVE TWO LINES OF THE SAME"): on the
 * CUSTOMER RECEIPT every variant choice goes on the item's own row, whatever carries it. A551's variantUnit only caught
 * the unit made for a plain product; a combo hangs its variant on the first component ("5PC Chicken Combo" then
 * "  5PC Chicken  Normal") and a described product on the first part of its description ("  Crispy fillet  Spicy") —
 * both still printed two rows. Here any unit of one, a single portion, whose choices cost nothing gives its choices to the
 * heading; the unit itself then prints no row unless it carries a price of its own (that row stays, without the choice).
 * Split portions ("1 spicy, 2 normal": portions > 1) and priced choices print as before. Kitchen and dispatch tickets
 * keep lineHeading: the cook still sees which piece of a combo the choice is for.
 */
function receiptHeading(line: OrderLine): { name: string; hidden: Set<OrderUnit>; moved: Set<OrderUnit> } {
  const options: string[] = [];
  const hidden = new Set<OrderUnit>();
  const moved = new Set<OrderUnit>();
  for (const u of line.units) {
    if (!u.attributes.length || u.quantity !== 1 || u.portions > 1 || u.attributes.some(a => a.priceDelta !== 0)) continue;
    options.push(...u.attributes.filter(a => a.count > 0).map(a => a.option));
    if (u.priceDelta === 0) hidden.add(u); else moved.add(u);
  }
  return { name: options.length ? nameWithVariant(line.name, options) : line.name, hidden, moved };
}

// ── Multilingual phase 3: menu names in the printout's language ─────────────────────────────────────────────────────

/**
 * A line with each menu name in `lang`: the second-language name the owner typed where there is one, English where
 * not. English is the line itself (byte for byte the paper before phase 3).
 */
function lineIn(line: OrderLine, lang: PrintLanguage): OrderLine {
  if (lang.code === ENGLISH_PRINT.code) return line;
  return {
    ...line,
    name: line.nameSecond || line.name,
    units: line.units.map((u) => ({
      ...u,
      name: u.nameSecond || u.name,
      attributes: u.attributes.map((a) => ({ ...a, option: a.optionSecond || a.option })),
    })),
  };
}

/** The order with every menu name in `lang` (lineIn). */
function orderIn(order: Order, lang: PrintLanguage): Order {
  return lang.code === ENGLISH_PRINT.code ? order : { ...order, lines: order.lines.map((l) => lineIn(l, lang)) };
}

/**
 * "both": a menu name in each second language, under its English row — only where the owner typed one, so a menu not
 * yet translated prints exactly as an English one. A name only: its quantity and amount are on the row above.
 */
function glossNames(v: Voice, english: string, inLang: (g: PrintLanguage) => string, indent: number): void {
  for (const g of v.glosses) {
    const text = inLang(g);
    if (!text || text === english) continue;
    if (g.latin) for (const row of indentedWrap(v.cols, text, indent)) v.glossText(row);
    else v.draw(g, [{ text, ...v.at(indent, 'start') }], {}, null);
  }
}

/**
 * Does this line print on this production ticket? A line with units earns its place through them; a FLAT line has no
 * units, so it routes on its own account — which is the only way a bottled soda stays off the kitchen ticket and still
 * reaches the packer. A559: an extra (`modifier`) is not a dish — it never earns a line a place, it only prints under a
 * line that is there anyway — so a line whose only units are extras routes on its own account, like a flat line. (Before,
 * a kitchen dish sold with an extra had one unit, the extra, routed to dispatch only — and the dish left the kitchen.)
 */
function lineEarnsPlace(line: OrderLine, visible: OrderUnit[], station: PrintContext['station']): boolean {
  return line.units.some(u => !u.modifier)
    ? visible.some(u => !u.modifier)
    : station.includeUnits === 'all' || line.stationIds.includes(station.id);
}

/** A367: a typed note as printed rows — the cashier's line breaks kept, blank lines dropped. */
function noteRows(note: string | undefined): string[] {
  return (note ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

/** ─── Production tickets: kitchen, dispatch, and anything shaped like them ─── */
/**
 * Owner, 2026-11-04: the order of a production ticket's dishes. With no course on any line (every order without courses):
 * the lines as they are. With courses: the dishes with no course first (they go with the order), then each course's
 * together, in the order the courses first appear — so a dish is never read as part of the course printed above it.
 */
function linesByCourse(lines: OrderLine[]): OrderLine[] {
  if (!lines.some((l) => l.course)) return lines;
  const courses = [...new Set(lines.filter((l) => l.course).map((l) => l.course))];
  return [...lines.filter((l) => !l.course), ...courses.flatMap((c) => lines.filter((l) => l.course === c))];
}

function renderProduction(ctx: PrintContext): Document {
  const { station } = ctx;
  // A543 made the KITCHEN ticket Font B (64 / 42 columns, at KITCHEN_FONT_B_LINE_SPACING_DOTS). A551 (owner, 2026-10-21,
  // on paper: "kitchen receipt use the same font as the despatcher"): Font A again, the dispatch ticket's font, size and
  // columns — Font B only for a client with 'kitchen_font_b' (admin portal). Dispatch (packing) is Font A either way.
  const fontB = station.kind === 'kitchen' && ctx.business.kitchenFontB === true;
  const cols = columnsFor(station.paperWidthMm, fontB ? 'B' : 'A');
  const d = new DocBuilder(cols);
  // Multilingual: the ticket's language(s) — English unless the owner chose otherwise for this printout (voice.ts).
  const v = new Voice(d, cols, station.paperWidthMm, languagesFor(ctx.languages, station.kind));
  const order = orderIn(ctx.order, v.primary);   // phase 3: the menu's names in the ticket's language
  if (fontB) d.fontB().lineSpacing(KITCHEN_FONT_B_LINE_SPACING_DOTS);
  d.cutFeed(PRODUCTION_CUT_FEED);   // A551: 1 line before the cut, not the station's 3

  if (ctx.voided) {
    v.banner('void', { size: 'large', bold: true });
    d.line(rule(cols));
  }
  if (ctx.moved) {
    v.banner('moved', { size: 'large', bold: true });
    d.line(rule(cols));
  }

  // The station's name is the business's own (Kitchen, Grill, Bar) — printed as it is set up.
  d.line(`* * ${station.name.toUpperCase()} * *`, { align: 'center', size: 'tall', bold: true });
  d.blank();

  const orderText = (l = v.primary) => l.say('ticket.order', { number: order.billNumber });
  const typeText = (l = v.primary) => l.say(`typeCaps.${order.orderType}` as PrintWordKey);
  v.twoUp(orderText(), typeText(), () => pairOrStack(cols, orderText(), typeText()),
    () => pairOrStack(cols, orderText(ENGLISH_PRINT), typeText(ENGLISH_PRINT)));
  for (const g of v.glosses) glossTwoUp(v, g, v.glossSay(g, 'ticket.order', { number: order.billNumber }), typeText(g));
  const cashierText = (l = v.primary) => l.say('ticket.cashier', { name: order.cashierName });
  v.twoUp(shortStamp(order.soldAt), cashierText(), () => pairOrStack(cols, shortStamp(order.soldAt), cashierText()),
    () => pairOrStack(cols, shortStamp(order.soldAt), cashierText(ENGLISH_PRINT)));
  for (const g of v.glosses) glossTwoUp(v, g, '', v.glossSay(g, 'ticket.cashier', { name: order.cashierName }));
  if (order.orderType === 'dine_in' && order.tableNumber) {
    v.text('ticket.table', { table: order.tableNumber }, ctx.moved ? { bold: true } : undefined);
  }
  if (ctx.moved) v.text('ticket.fromTable', { table: ctx.moved.from });
  if (order.orderType === 'delivery' && order.deliveryPerson) {
    v.text('ticket.rider', { name: order.deliveryPerson });
  }
  // A367: the order's note, bold, before any dish — the cook reads it first.
  for (const ln of noteRows(order.note)) v.text('ticket.note', { note: ln }, { bold: true }, (s) => indentedWrap(cols, s, 0));
  if (ctx.reprint) {
    v.text('ticket.reprint', { at: fullStamp(ctx.reprint.at), count: ctx.reprint.count });
  }
  d.line(rule(cols));

  let unitRows = 0;
  let printedLines = 0;
  let courseShown: string | undefined;

  for (const line of linesByCourse(order.lines)) {
    const units = visibleUnits(line, ctx);

    // A line contributing nothing to this station is omitted entirely rather
    // than printed as an empty heading. A fryer should not read drink orders.
    // (lineEarnsPlace: through its units, or on its own account when it has none.)
    if (station.includeUnits !== 'none' && !lineEarnsPlace(line, units, station)) continue;

    // A551: a thin gap between two items (ITEM_GAP_DOTS), not a blank line.
    if (printedLines > 0) d.gap(ITEM_GAP_DOTS);
    printedLines++;
    // Owner, 2026-11-04: a course's heading above its first dish on this ticket — only for a line with a course.
    if (line.course && line.course !== courseShown) {
      const heading = `-- ${sanitize(line.course).toUpperCase()} --`;
      if (v.drawn) v.drawStart(heading, { bold: true }, heading); else d.line(heading, { bold: true });
      courseShown = line.course;
    }
    const { name, folded } = lineHeading(line);   // A551: "Chicken Burger - Spicy" on one row

    // The hanging indent keeps a wrapped dish name under itself rather than
    // under the quantity, which on 58mm is the difference between a readable
    // ticket and a puzzle.
    // A551: an emphasized heading is 'tall' — GS ! 0x01, double HEIGHT only, its glyphs one column wide — so it has the
    // whole line. It used to be wrapped at half the line as if it were double width, which split "1   CHICKEN BURGER -
    // SPICY" (26 characters) over two rows on 80 mm and wasted the right half of every long dish name.
    // A577: a weighed line reads "0.750 kg   GOAT MEAT" — the cook weighs nothing, the ticket says how much.
    const qtyPrefix = `${isMeasured(line) ? measureText(line) : line.quantity}   `;
    const headingWidth = cols;
    const headingOpts = { size: station.emphasizeParent ? 'tall' as const : 'normal' as const, bold: true };
    const heading = `${qtyPrefix}${name.toUpperCase()}`;
    if (v.drawn) v.drawStart(heading, headingOpts, hangingWrap(heading, headingWidth, qtyPrefix.length)[0] ?? '');
    else d.lines(hangingWrap(heading, headingWidth, qtyPrefix.length), headingOpts);
    // "both": the dish's second-language name under it, where it has one. twin = this unit in that language.
    const twin = (g: PrintLanguage, u: OrderUnit) => lineIn(line, g).units[line.units.indexOf(u)] ?? u;
    glossNames(v, name.toUpperCase(), (g) => lineHeading(lineIn(line, g)).name.toUpperCase(), qtyPrefix.length);

    // A rows-of-text helper: printer text as laid out, or drawn from the start edge `indent` columns in.
    const rows = (text: string, indent: number, opts?: { bold: boolean }) => {
      if (v.drawn) v.drawStart(text, opts ?? {}, indentedWrap(cols, text, indent)[0] ?? '', indent);
      else d.lines(indentedWrap(cols, text, indent), opts);
    };

    // A flat product with attributes but no units carries them directly.
    if (line.units.length === 0) {
      unitRows++;
      // A367: its note too — this `continue` used to skip the note block below, so a plain dish lost its note.
      for (const ln of noteRows(line.note)) rows(`** ${ln}`, 6, { bold: true });
      continue;
    }

    // A559: the dish counts once, however many extras it carries — "Wings" with "+ Extra Cheese" is 1 item to cook.
    // A line with dish units counts them (a combo's pieces) as before; a dish whose only units are extras counts 1.
    const dishRows = units.filter(u => !u.modifier).length;
    unitRows += line.units.some(u => !u.modifier) ? dishRows : 1;

    for (const u of units) {
      if (u === folded) continue;   // A551: its variant is on the line's row
      if (u.modifier) {
        // A559: an extra, under its dish: "+ Extra Cheese" — the "+" so it is not read as a piece of a combo.
        const times = u.quantity > 1 ? ` x${u.quantity}` : '';
        rows(`+ ${u.name}${times}`, 6);
        glossNames(v, `+ ${u.name}`, (g) => `+ ${twin(g, u).name}`, 6);
        continue;
      }
      const attrs = describeAttributes(u);
      const qty = u.quantity > 1 ? ` x${u.quantity}` : '';
      const inline =
        station.attributeStyle === 'inline-when-simple' && attrs
          ? ` (${attrs})`
          : '';
      // A547: indentedWrap keeps the 6 spaces on the first row of a component that wraps (subRow dropped them).
      rows(`${u.name}${qty}${inline}`, 6);
      const inlineIn = (t: OrderUnit) => (inline ? ` (${describeAttributes(t)})` : '');
      glossNames(v, `${u.name}${inline}`, (g) => `${twin(g, u).name}${inlineIn(twin(g, u))}`, 6);
      if (attrs && !inline) {
        rows(attrs, 8);
        glossNames(v, attrs, (g) => describeAttributes(twin(g, u)), 8);
      }
    }

    // A367: one row per line the cashier typed ("3 normal" / "2 spicy"), bold so it is not read as a component.
    for (const ln of noteRows(line.note)) rows(`** ${ln}`, 6, { bold: true });
  }

  d.line(rule(cols));

  if (station.showFooterCount) {
    if (station.kind === 'kitchen') v.centred('ticket.itemsToCook', { count: unitRows });
    else v.centred('ticket.bags', { count: printedLines });
  }

  return d.build();
}

/** "both": the second language's half of a two-sided line, under it — each side under its English, drawn or as text. */
function glossTwoUp(v: Voice, g: PrintLanguage, start: string, end: string): void {
  if (g.latin) { v.glossText(start && end ? pair(v.cols, start, end) : start ? start : pair(v.cols, '', end)); return; }
  v.draw(g, [{ text: start, ...v.at(0, 'start') }, { text: end, ...v.at(v.cols, 'end') }], {}, null);
}

/** ─── Customer receipt ──────────────────────────────────────────────────────
 * Tax-exclusive presentation of tax-inclusive pricing: net line amounts, net
 * subtotal, levy and VAT added beneath, and a Round Off line carrying the cent
 * that the division loses. See money.ts for why that line has to exist.
 */
function renderReceipt(ctx: PrintContext): Document {
  const { business, station } = ctx;
  const cols = columnsFor(station.paperWidthMm);
  const c = itemColumns(cols);
  const d = new DocBuilder(cols);
  // Multilingual: the receipt's language(s) — English unless the owner chose otherwise for the receipt (voice.ts).
  const v = new Voice(d, cols, station.paperWidthMm, languagesFor(ctx.languages, 'receipt'));
  const order = orderIn(ctx.order, v.primary);   // phase 3: the menu's names in the receipt's language
  const typeTitle = (l = v.primary) => l.say(`type.${order.orderType}` as PrintWordKey);

  // A530 (owner, 2026-10-19: "I feel the receipt is too long wasting paper") made the receipt compact; A538 (owner,
  // 2026-10-21, on paper: "it feels congested everywhere — qty, subtotal, ctl, vat, roundoff — top arrangement totally
  // off") puts the classic (1.0.19) LAYOUT back as the standard at ~3.75 mm, keeping A530's small logo and 1-line feed.
  // The admin portal sets per client (shared/posFeatures.ts): receipt_compact_layout (A530's compact lines, opt-in),
  // receipt_classic_spacing, receipt_full_logo, receipt_extra_feed. Spacing + full logo + extra feed on and compact off
  // = the 1.0.19 receipt byte for byte (receipt-compact.test).
  const classic = business.receiptClassic ?? {};
  const full = classic.compactLayout !== true;     // A538: every rule and line, as before — unless the client opted in
  if (classic.spacing !== true) d.lineSpacing(RECEIPT_LINE_SPACING_DOTS);
  if (classic.extraFeed !== true) d.cutFeed(COMPACT_CUT_FEED);
  /** A rule the compact layout drops (the classic layout prints it). The five it keeps are plain d.line(rule(cols)). */
  const minorRule = () => { if (full) d.line(rule(cols)); };
  // A540 (owner, 2026-10-21, on paper: "add a small space between bill no, cashier, date, kot"): on the standard layout
  // the order's info lines (Bill No., Delivery Boy, Table, Cashier, Date, RePrint, Voided, Kots) are a thin gap apart —
  // INFO_GAP_DOTS, about 1.25 mm, not a blank line. The first of them has none above it (the rule is there).
  let infoLines = 0;
  const info = (key: PrintWordKey, vars: PrintWordVars) => {
    if (full && infoLines++ > 0) d.gap(INFO_GAP_DOTS);
    v.text(key, vars);
  };

  if (ctx.voided) {
    v.banner('void', { size: 'large', bold: true });
    d.line(rule(cols));
  }
  if (ctx.reprint) {
    v.banner('duplicate', { size: 'tall', bold: true });
    d.line(rule(cols));
  }
  if (ctx.proforma) {
    v.banner('proforma', { size: 'tall', bold: true });
    d.line(rule(cols));
  }

  // A310: client logo above the name, receipts only. Nothing else in this
  // document moves — with logoRaster absent the byte stream is unchanged.
  // A530: a logo is stored up to 288 dots tall (36 mm) and prints at most 120 (15 mm) unless the client keeps the full size.
  if (business.logoRaster) {
    d.image(classic.fullLogo === true ? business.logoRaster
      : fitMonoRaster(business.logoRaster, RECEIPT_LOGO_MAX_WIDTH, RECEIPT_LOGO_PRINT_MAX_HEIGHT), 'center');
  }

  // Owner, 2026-12-21: the business's names in the owner's order ("اليمن للمندي" over "AL YEMEN AL MANDI", the other way
  // round, one of them, or none under a logo that carries them). Absent = the English name alone, as before. A name the
  // printer cannot draw (the web and Android printers) falls back to the English name when it stands alone.
  const nameLines = business.nameLines ?? [{ text: business.name, lang: 'en', dir: 'ltr' as const, english: true }];
  for (const n of nameLines) {
    if (n.english) d.line(center(cols, n.text), { bold: true });
    else v.typedCentred(n.text, n.lang, n.dir, { bold: true }, nameLines.some((x) => x.english) ? null : business.name);
  }
  if (business.branchName) d.line(center(cols, business.branchName));
  // Owner's custom header (address, phone, tagline…), one line per line, centred
  // — matching the on-screen ReceiptView. Blank lines dropped so a stray return
  // doesn't waste paper. This was shown on screen but never printed (register).
  if (business.header) {
    for (const ln of business.header.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      d.line(center(cols, ln));
    }
  }
  if (business.kraPin) v.centred('receipt.pin', { pin: business.kraPin });
  if (business.telephone) v.centred('receipt.tel', { tel: business.telephone });
  d.line(rule(cols));

  if (full) {
    v.text('receipt.type', (l) => ({ type: typeTitle(l) }));
    d.line(rule(cols));
    if (!ctx.proforma) info('receipt.billNo', { number: order.billNumber });   // a proforma bill carries no fiscal number
  } else if (ctx.proforma) {
    v.text('receipt.type', (l) => ({ type: typeTitle(l) }));
  } else {
    // A530: the order type and the bill number share a line — "Type: " dropped where both do not fit with it (58 mm:
    // "Takeaway      Bill No.: T1--5718"), stacked only when even that does not fit (a very long bill number).
    const both = (l: PrintLanguage) => {
      const bill = l.say('receipt.billNo', { number: order.billNumber });
      const labelled = l.say('receipt.type', { type: typeTitle(l) });
      const type = labelled.length + 1 + sanitize(bill).length <= cols ? labelled : typeTitle(l);
      return { type, bill };
    };
    const p = both(v.primary), e = both(ENGLISH_PRINT);
    v.twoUp(p.type, p.bill, () => pairOrStack(cols, p.type, p.bill), () => pairOrStack(cols, e.type, e.bill));
    for (const g of v.glosses) glossTwoUp(v, g, typeTitle(g), v.glossSay(g, 'receipt.billNo', { number: order.billNumber }));
  }
  if (order.orderType === 'delivery') info('receipt.deliveryBoy', { name: order.deliveryPerson ?? '' });
  if (order.orderType === 'dine_in' && order.tableNumber) info('receipt.table', { table: order.tableNumber });
  if (full) {
    info('receipt.cashier', { name: order.cashierName });
    info('receipt.date', { at: fullStamp(order.soldAt) });
  } else {
    // A530: the cashier and the time share a line — the full stamp where it fits (80 mm), "05/08/26 19:42" where it
    // does not (58 mm), stacked under the name only when even that does not fit beside a long name.
    const who = v.say('receipt.cashier', { name: order.cashierName });
    const stampFor = (w: string) => (sanitize(w).length + 1 + 19 <= cols ? fullStamp(order.soldAt) : compactStamp(order.soldAt));
    const stamp = stampFor(who);
    const enWho = v.english('receipt.cashier', { name: order.cashierName });
    v.twoUp(who, stamp, () => pairOrStack(cols, who, stamp), () => pairOrStack(cols, enWho, stampFor(enWho)));
    for (const g of v.glosses) glossTwoUp(v, g, v.glossSay(g, 'receipt.cashier', { name: order.cashierName }), '');
  }
  if (ctx.reprint) info('receipt.reprintAt', { at: fullStamp(ctx.reprint.at) });
  if (ctx.voided) {
    const vars = { at: fullStamp(ctx.voided.at), by: ctx.voided.by };
    // A530: wrapped on the compact layout — on 58 mm it ran past the paper and the printer broke it where it liked.
    if (full) info('receipt.voided', vars); else v.text('receipt.voided', vars, undefined, (s) => wrap(s, cols));
  }
  // A530: how many kitchen tickets the order made is the kitchen's business, not the customer's.
  // A580: and a shop has no kitchen — no "Kots: 0" on its receipt (business.kitchenTickets false).
  if (full && business.kitchenTickets !== false) info('receipt.kots', { count: order.kotCount });
  // A607: the buyer's KRA PIN on this invoice (the customer gave it at the counter, or it is their saved one).
  if (order.buyerPin) info('receipt.buyerPin', { pin: order.buyerPin });
  for (const ln of noteRows(order.note)) v.text('receipt.note', { note: ln }, undefined, (s) => subRow(cols, s, undefined, 0));   // A367
  minorRule();

  // The column heads. A word longer than its column (Kiswahili "Idadi" in a 4-wide Qty) is cut, so the columns stay put.
  const fit = (s: string, w: number) => (s.length > w ? s.slice(0, Math.max(1, w)) : s);
  const heads = (l: PrintLanguage) => ({ item: l.say('receipt.item'), qty: l.say('receipt.qty'), amt: l.say('receipt.amt') });
  const h = heads(v.primary);
  const headRow = (x: { item: string; qty: string; amt: string }) =>
    fit(x.item, c.name - 1).padEnd(c.name) + fit(x.qty, c.qty - 1).padStart(c.qty) + fit(x.amt, c.amt - 1).padStart(c.amt);
  if (!v.drawn) d.line(headRow(h));
  else v.draw(v.primary, [{ text: h.item, ...v.at(0, 'start') }, { text: h.qty, ...v.at(c.name + c.qty, 'end') },
    { text: h.amt, ...v.at(cols, 'end') }], {}, headRow(heads(ENGLISH_PRINT)));
  for (const g of v.glosses) {
    const x = heads(g);
    if (g.latin) v.glossText(headRow(x));
    else v.draw(g, [{ text: x.item, ...v.at(0, 'start') }, { text: x.qty, ...v.at(c.name + c.qty, 'end') },
      { text: x.amt, ...v.at(cols, 'end') }], {}, null);
  }
  d.line(rule(cols));

  const tax = splitTax(
    order.lines.map(l => l.lineTotal),
    order.total,
    business.vatRate,
    business.ctlRate,
    order.discount ?? 0,
  );
  const tip = Math.max(0, order.tip ?? 0);
  // 0.6.27; 0.6.33: on a free delivery the customer pays no fee (the shop pays the rider) — not printed, not in PAY.
  const deliveryFee = order.deliveryFree ? 0 : Math.max(0, order.deliveryFee ?? 0);

  let totalQty = 0;

  let lastHadSubLines = false;

  // Drawn (Arabic) receipt rows: the name from the start edge, qty and amount at the far side — mirrored like the heads.
  const drawnItem = (name: string, qty: string, amt: string, english: string) => {
    if (sanitize(name).length > c.name - 1) {
      // A long name has the row to itself (it wraps there); its quantity and amount on the row under it.
      v.drawStart(name, {}, english);
      v.draw(v.primary, [{ text: qty, ...v.at(c.name + c.qty, 'end') }, { text: amt, ...v.at(cols, 'end') }], {}, null);
    } else {
      v.draw(v.primary, [{ text: name, ...v.at(0, 'start') }, { text: qty, ...v.at(c.name + c.qty, 'end') },
        { text: amt, ...v.at(cols, 'end') }], {}, english);
    }
  };
  /** A receipt sub-row (an option, a weight, a note) — printer text, or drawn `indent` columns in. */
  const sub = (text: string, amt?: string, indent = 2) => {
    if (!v.drawn) { d.lines(subRow(cols, text, amt, indent)); return; }
    const english = subRow(cols, text, amt, indent)[0] ?? '';
    if (amt) v.draw(v.primary, [{ text, ...v.at(indent, 'start') }, { text: amt, ...v.at(cols, 'end') }], {}, english);
    else v.drawStart(text, {}, english, indent);
  };

  order.lines.forEach((line, i) => {
    // A577: a weighed line is one item (0.452 kg of beef is not 0.452 items); its weight prints under it.
    const measured = isMeasured(line);
    totalQty += measured ? 1 : line.quantity;

    // A blank line only where the previous item carried detail beneath it.
    // Between two bare lines it is wasted paper; after a block of options it is
    // what stops the next item's name reading as another option.
    if (lastHadSubLines) d.blank();

    // The Amt column carries the net of the BASE price. Each chosen upgrade
    // gets its own net delta beneath, so the sub-lines add to the line's net.
    const deltas = line.units.reduce((a, u) => a + u.priceDelta * u.quantity, 0);
    const baseNet = tax.lineNets[i] - netOf(deltas * line.quantity, business.vatRate, business.ctlRate);

    const { name, hidden, moved } = receiptHeading(line);   // A551/A556: "Chicken Burger - Spicy" on the item's own row
    const qty = measured ? '1' : String(line.quantity);
    if (!v.drawn) d.lines(itemRow(cols, name, qty, formatCents(baseNet)));
    else drawnItem(name, qty, formatCents(baseNet), itemRow(cols, name, qty, formatCents(baseNet))[0] ?? '');
    glossNames(v, name, (g) => receiptHeading(lineIn(line, g)).name, 0);   // "both": its second-language name under it

    // A unit as it prints: a moved unit's choice is on the heading (A556). twin = that unit in a gloss language.
    const shown = (u: OrderUnit, from: OrderUnit = u) => (moved.has(from) ? { ...u, attributes: [] } : u);
    const visible = visibleUnits(line, ctx).filter(u => !hidden.has(u));
    const twin = (g: PrintLanguage, u: OrderUnit) => shown(lineIn(line, g).units[line.units.indexOf(u)] ?? u, u);
    const before = d.length;
    if (measured) sub(measureRow(line), undefined, 2);   // A577: "0.452 kg @ 650/kg"

    // Chosen units that cost nothing and carry no choice detail are collapsed
    // onto one wrapped line — four sauces should not be four rows of paper.
    const plain: OrderUnit[] = [];
    const withChoice = (u: OrderUnit) => `${u.name}  ${describeAttributes(u)}`;
    for (const raw of visible) {
      const u = shown(raw);
      const attrs = describeAttributes(u);
      const delta = u.priceDelta * u.quantity;
      if (!attrs && delta === 0) { plain.push(raw); continue; }

      if (attrs) {
        sub(withChoice(u), undefined, 2);
        glossNames(v, withChoice(u), (g) => withChoice(twin(g, raw)), 2);
      }
      if (delta !== 0 && station.showOptionPrices) {
        const net = netOf(delta * line.quantity, business.vatRate, business.ctlRate);
        sub(u.name, formatCents(net), 2);
      } else if (delta !== 0) {
        sub(u.name, undefined, 2);
      }
      if (delta !== 0) glossNames(v, u.name, (g) => twin(g, raw).name, 2);
    }
    if (plain.length) {
      const names = plain.map(u => u.name).join(', ');
      sub(names, undefined, 2);
      glossNames(v, names, (g) => plain.map(u => twin(g, u).name).join(', '), 2);
    }

    for (const ln of noteRows(line.note)) sub(`** ${ln}`, undefined, 2);   // A367

    lastHadSubLines = d.length > before;
  });

  d.line(rule(cols));
  v.pair('receipt.totalQty', undefined, String(totalQty));
  // A349: the discount, net of tax like every figure above it; SubTotal is what is left, and the taxes below are on it.
  // A445: offers by name (net of tax, as the discount), then whatever of the discount was the cashier's own.
  let manualNet = tax.discount;
  if (tax.discount > 0 && order.offers?.length) {
    for (const o of order.offers) {
      const net = Math.min(manualNet, netOf(o.amount, business.vatRate, business.ctlRate));
      if (net <= 0) continue;
      manualNet -= net;
      v.pairLabel(`${o.name.slice(0, Math.max(8, cols - 14))}:`, `-${formatCents(net)}`);   // the offer's own name
    }
  }
  if (manualNet > 0) v.pair('receipt.discount', undefined, `-${formatCents(manualNet)}`);
  v.pair('receipt.subtotal', undefined, formatCents(tax.subtotal));
  minorRule();
  // A349: the levy only where it is levied — a business without CTL no longer prints "CTL (0%) 0.00".
  if (business.ctlRate > 0 || tax.ctl !== 0) v.pair('receipt.ctl', { rate: rate(business.ctlRate) }, formatCents(tax.ctl));
  v.pair('receipt.vat', { rate: rate(business.vatRate) }, formatCents(tax.vat));
  minorRule();
  // A530: "Round Off: 0.00" says nothing — printed only when the cent is really there. A540 (owner, 2026-10-21: "if round
  // off is 0.00 hide it"): on the standard receipt too.
  if (tax.roundOff !== 0) v.pair('receipt.roundOff', undefined, formatCents(tax.roundOff));
  // A530: with no tip and no delivery fee the Total IS what PAY says — the tall PAY line alone carries it. With either,
  // Total (the bill, what the taxes are on), then the extras, then PAY (what the customer hands over).
  if (full || tip > 0 || deliveryFee > 0) v.pair('receipt.total', undefined, formatCents(tax.total), { bold: true });
  // A349: a tip is not a sale and carries no tax — shown after the total, and the customer pays both.
  if (tip > 0) v.pair('receipt.tip', undefined, formatCents(tip));
  // 0.6.27: the delivery fee — like the tip, on top of the bill and outside its taxes.
  if (deliveryFee > 0) v.pair('receipt.deliveryFee', undefined, formatCents(deliveryFee));
  else if (order.deliveryFree && order.orderType === 'delivery') v.pair('receipt.delivery', undefined, v.say('receipt.free'));
  d.line(rule(cols));

  v.text('receipt.pay', { amount: `${business.currencyCode} ${formatCents(tax.total + tip + deliveryFee)}` }, { size: 'tall', bold: true });
  minorRule();

  // A498 (owner, 2026-10-15, a printed receipt: "the payment method is printing on the wrong place … check where payment
  // detail is printed and where buy good is printed"): ONE block — the number customers pay to, straight above the
  // payments, inside the block, before its rule. A530: no heading on the compact receipt — the payment lines straight
  // under PAY say what they are. A539 put the number in a "Payment Details: Buy Goods - 892984" heading, then a rule.
  // A551 (owner, 2026-10-21, on paper: "we just write `PAY BILL/BUY GOODS:` newline `123445` and we center it and increase
  // the font size and thickness, We remove the wordings payment details"): the standard receipt prints the label alone
  // ("BUY GOODS:" / "PAYBILL:"), then the number, each centred, double size and bold; a Paybill's account under them in
  // normal size ("Account: WEST1", A492's ", Account " split); then the rule and the payments as before. No number, no
  // heading (and no rule of its own — the one under PAY is there). Double width halves the line (24 on 80 mm, 16 on 58 mm):
  // when the label or the number does not fit in it, both print double height only. The compact opt-in keeps A530's block.
  if (full && business.tillNumber?.trim()) {
    // "BUY GOODS" / "PAYBILL" are M-Pesa's names — what the customer looks for in their M-Pesa menu (English or
    // Kiswahili) — so they print as they are in every language, never translated. Printer text, even on an Arabic receipt.
    const label = `${sanitize(business.tillLabel ?? '').trim().toUpperCase() || 'BUY GOODS'}:`;
    const raw = sanitize(business.tillNumber).trim();
    const cut = raw.indexOf(', Account ');
    const number = cut > 0 ? raw.slice(0, cut).trim() : raw;
    const account = cut > 0 ? raw.slice(cut + ', Account '.length).trim() : '';
    // A557 (owner, on paper: "reduce the font size of paybil abit"): double HEIGHT only (GS ! 0x01) — the glyphs keep the
    // normal width, a step down from A551's double size. ESC/POS has no sizes in between; bold and centred as before.
    for (const t of [label, number]) d.lines(wrap(t, cols), { align: 'center', size: 'tall', bold: true });
    if (account) {
      if (!v.drawn) d.lines(wrap(v.say('receipt.account', { account }), cols), { align: 'center' });
      else v.draw(v.primary, [{ text: v.say('receipt.account', { account }), x: 0.5, anchor: 'center' }], {},
        v.english('receipt.account', { account }), 'center');
    }
    d.line(rule(cols));
  }
  for (const leg of order.payments) {
    // Cash and card are ZapTill's words; any other method (M-PESA, a bank's name) is printed as the business named it.
    const upper = leg.label.toUpperCase();
    const key: PrintWordKey | null = upper === PRINT_WORDS_EN['receipt.payCash'] ? 'receipt.payCash'
      : upper === PRINT_WORDS_EN['receipt.payCard'] ? 'receipt.payCard' : null;
    if (key) v.pair(key, undefined, formatCents(leg.amount));
    else v.pairLabel(upper, formatCents(leg.amount));
  }
  if (order.changeGiven > 0) {
    v.pair('receipt.change', undefined, formatCents(order.changeGiven));
  }
  if (!full && business.tillNumber) {
    const payLine = `${business.tillLabel ?? 'Buy Goods'}: ${business.tillNumber}`;   // M-Pesa's name: never translated
    // A Paybill's account ("4098201, Account WEST1", A492) goes on its own line when the line is wider than the paper.
    const cut = payLine.indexOf(', Account ');
    if (v.drawn) v.drawStart(payLine, {}, payLine);
    else if (payLine.length > cols && cut > 0) { d.line(payLine.slice(0, cut)); d.line(payLine.slice(cut + 2)); }
    else d.line(payLine);
  }
  d.line(rule(cols));

  // ── The footer stack ───────────────────────────────────────────────────────
  // Owner-approved arrangement, 04 Aug 2026, in this order:
  //
  //     the owner's footer box, verbatim line for line   (paybill, delivery no.)
  //     a rule — only when that box has content, so there is no orphan separator
  //     the CLOSING BLOCK: thank-you · TAX RECEIPT · Powered by SwiftPOS
  //
  // The box is the owner's; the closing block is not editable from it.
  //
  // ── WHY THE CLOSING BLOCK IS HERE AND NOT ONLY IN THE HTML RECEIPT ─────────
  // It used to live at ReceiptView.tsx:266-269, and 0.5.27 removed the HTML
  // SALE path (register D8). Two behaviours went with it and nobody noticed,
  // because the thermal renderer had never had them:
  //
  //   * the DEFAULT thank-you when the owner's box is blank. Without it an
  //     empty receipt_footer printed no thank-you AND no rule, so the receipt
  //     ended on the payment line and then "Powered by SwiftPOS" with nothing
  //     between them.
  //   * "TAX RECEIPT UPON REQUEST" whenever VAT applies. The string did not
  //     exist anywhere in this package — only in the deleted HTML component and
  //     in wrapAuthored's docstring, which uses it as its example.
  //
  // Reported from the field on 0.5.27: both lines missing above the credit.
  //
  // The VAT line is deliberately NOT taken from receipt_footer. Making a line
  // with legal meaning depend on somebody remembering to type it is how it goes
  // missing — and on this build a manager cannot type it anyway, because the
  // Receipt tab is shown on isManagerRole while the write demands
  // settings.manage and refuses (register A45).
  //
  // wrapAuthored, not wrap: the owner's box is composed text and the line
  // breaks they typed are meaning, not whitespace (P-15).
  if (business.thankYouMessage) {
    d.lines(wrapAuthored(business.thankYouMessage, cols).map(l => center(cols, l)));
  }
  if (business.deliveryMessage) {
    d.lines(wrapAuthored(business.deliveryMessage, cols).map(l => center(cols, l)));
  }
  // A530: on the compact receipt the owner's box runs straight into the closing block (one rule above both, not two).
  if (full && (business.thankYouMessage || business.deliveryMessage)) d.line(rule(cols));

  // Closing block — fixed, always printed, EXCEPT its thank-you line when the
  // owner already wrote it (A315). The owner's box is printed verbatim above,
  // so if any authored line of it — or of the delivery box, which prints in the
  // same block — IS the closing line (case and surrounding whitespace aside),
  // printing it again gives the customer the same sentence twice. Seen on paper
  // on the XP-80, 2026-09-22; the web POS hits it on every receipt from a
  // business with no receipt_footer, because its per-device footerMessage
  // defaults to exactly this phrase. Whole-line equality, never "starts with":
  // a longer owner sentence that merely begins with these words is a different
  // line, and suppressing on it would leave no thank-you at all. The TAX line
  // and the credit below are never suppressed — they are not the owner's to
  // replace.
  // Multilingual: ZapTill's own thank-you is said in the receipt's language; a closing line the caller set is the
  // business's and prints as it is.
  if (business.closingMessage !== undefined) {
    const closing = business.closingMessage;
    if (!ownerAlreadySays(closing, business.thankYouMessage, business.deliveryMessage)) {
      d.lines(wrap(closing, cols).map(l => center(cols, l)));
    }
  } else if (!ownerAlreadySays(v.english('receipt.thankYou'), business.thankYouMessage, business.deliveryMessage)
    && !ownerAlreadySays(v.say('receipt.thankYou'), business.thankYouMessage, business.deliveryMessage)) {
    v.text('receipt.thankYou', undefined, undefined, (s) => wrap(s, cols).map(l => center(cols, l)));
  }

  // Only when tax actually applies. A zero-rated business printing "TAX RECEIPT
  // UPON REQUEST" is claiming something untrue on a document a customer keeps.
  if (business.vatRate > 0) {
    v.centred('receipt.taxOnRequest');
  }

  if (business.footerCredit) d.line(center(cols, business.footerCredit));

  return d.build();
}

/** A315: does any authored line of the owner's boxes equal `line`? Compared as
 *  printed (sanitize maps smart quotes etc. to the code page), trimmed, and
 *  case-insensitive. Private: the test drives renderTicket and reads the paper. */
function ownerAlreadySays(line: string, ...boxes: (string | undefined)[]): boolean {
  const norm = (s: string) => sanitize(s).trim().toLowerCase();
  const want = norm(line);
  if (!want) return false;
  return boxes.some(box => !!box && box.split(/\r?\n/).some(l => norm(l) === want));
}

/**
 * Would this station's ticket contain anything worth printing?
 *
 * A production ticket for an order with nothing routed to it renders as a
 * header, a rule, and "0 items to cook". That is not an empty ticket, it is a
 * WRONG one: a kitchen handed a slip saying zero has to stop, read it, work out
 * that it means nothing, and bin it — during service. An order of two sodas
 * should produce no kitchen ticket at all.
 *
 * Receipts are exempt. A receipt with no lines still carries the total, the
 * payment and the tax, and the customer is owed it.
 *
 * Mirrors the "earns its place" rule inside renderProduction exactly. If that
 * rule ever changes, this has to change with it — which is why they sit in the
 * same file, one directly above the other.
 */
export function hasPrintableContent(ctx: PrintContext): boolean {
  const { order, station } = ctx;
  if (station.kind === 'receipt') return true;
  if (station.includeUnits === 'none') return order.lines.length > 0;

  return order.lines.some(line => lineEarnsPlace(line, visibleUnits(line, ctx), station));
}

export function renderTicket(ctx: PrintContext): Document {
  return ctx.station.kind === 'receipt' ? renderReceipt(ctx) : renderProduction(ctx);
}
