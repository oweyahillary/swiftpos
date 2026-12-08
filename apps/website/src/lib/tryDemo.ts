/**
 * Try ZapTill (/try/): a visitor rings up a real sale themselves, one tap at a time, on pictures of the real point of
 * sale (captured by tools/till-shots, made web-ready by scripts/make-try.mjs), while a "behind the scenes" panel says
 * what ZapTill did. Three trades, so a shop, a restaurant and a petrol station each see their own counter
 * (every business type, owner 2026-11-27).
 *
 * A step shows one frame; the visitor taps where the real cashier tapped (the tap recorded with the frame the step
 * leads to, from try.generated.json), or presses a scan button for a barcode. The last step leads to the slip.
 * Rules for the words (test/try-demo.test.mjs): every claim holds on the real product, no prices of ZapTill itself, and
 * "point of sale", never "till" (owner's wording rule). Demo businesses are FICTIONAL.
 */

export interface TryStep {
  /** The frame on screen (the capture's index). */
  frame: number;
  /** What to do, shown to the visitor (and the hotspot's accessible name). */
  say: string;
  /** Lines for the behind-the-scenes panel once it is done. */
  log?: string[];
  /** A barcode scan instead of a tap: the button's label. */
  scan?: string;
  /** Where to tap when the frame it leads to recorded none (the last step), in the 1280 x 800 screen. */
  tap?: { x: number; y: number };
}

export interface TryTrade {
  id: 'shop' | 'grill' | 'fuel';
  /** The capture set: tools/video/states/<clip>.json */
  clip: string;
  /** The tab's label, and the business behind it. */
  label: string;
  business: string;
  mark: string;
  /** tools/video/states/<file>, the slip that prints at the end. */
  slipCapture: string;
  slipAlt: string;
  slipTitle: string;
  steps: TryStep[];
}

export const TRY_TRADES: TryTrade[] = [
  {
    id: 'shop', clip: 'shop', label: 'Shop', business: 'Kijani Basket', mark: '/demo-brands/kijani-basket-mark.png',
    slipCapture: 'slip-shop.png', slipTitle: 'The receipt prints',
    slipAlt: 'The receipt from Kijani Basket: two Fresh Milk 500ml, White Bread, Maize Flour 2kg, a tray of eggs and Beef 0.640 kg at 650 a kilo. KES 1,246 by M-Pesa.',
    steps: [
      { frame: 0, say: 'Tap Fresh Milk 500ml. Scanning its barcode does the same.', log: ['Fresh Milk 500ml on the bill, KES 65.'] },
      { frame: 1, say: 'Tap it again for a second one.', log: ['Two milks on one line: KES 130.'] },
      { frame: 2, say: 'Add White Bread 400g.', log: ['White Bread 400g, KES 65.'] },
      { frame: 3, say: 'Add Maize Flour 2kg.', log: ['Maize Flour 2kg, KES 185.'] },
      { frame: 4, say: 'Add a tray of eggs.', log: ['Eggs (tray of 30), KES 450.'] },
      { frame: 5, say: 'Beef is sold by the kilo. Tap it.', log: ['Beef is sold by weight, so the point of sale asks how much.'] },
      { frame: 6, say: 'Type the weight, 0.640: tap 0.' },
      { frame: 7, say: 'Tap the point.' },
      { frame: 8, say: 'Tap 6.' },
      { frame: 9, say: 'Tap 4.' },
      { frame: 10, say: 'Tap 0.', log: ['0.640 kg typed on the keypad.'] },
      { frame: 11, say: 'Tap Add.', log: ['0.640 kg at KES 650 a kilo: KES 416, worked out for you.'] },
      { frame: 12, say: 'Tap Charge.', log: ['Total KES 1,246, with the 16% VAT inside it shown: KES 171.86.'] },
      { frame: 13, say: 'The customer pays by M-Pesa. Choose M-Pesa.', log: ['M-Pesa chosen, with the M-Pesa code kept on the sale.'] },
      { frame: 14, say: 'Tap Charge KES 1,246.', tap: { x: 640, y: 619 },
        log: ['Sale saved on this point of sale first, so it carries on with the internet off.', 'Stock comes off for every item, the beef to the gram.', 'The receipt prints with the shop’s logo and its Buy Goods number.'] },
    ],
  },
  {
    id: 'grill', clip: 'grill', label: 'Restaurant', business: 'Mama Lishe Grill', mark: '/demo-brands/mama-lishe-grill-mark.png',
    slipCapture: 'slip-kitchen.png', slipTitle: 'The kitchen ticket prints',
    slipAlt: 'The kitchen ticket for Table 4 from Mama Lishe Grill: 1 Nyama Choma 1kg, 2 Chips Masala - Spicy, 1 Chicken Burger - Spicy, 1 Kachumbari. 4 items to cook.',
    steps: [
      { frame: 0, say: 'A table sits down. Tap Table 4.', log: ['Table 4 opened.'] },
      { frame: 1, say: 'Add Nyama Choma 1kg.', log: ['Nyama Choma 1kg, KES 1,450.'] },
      { frame: 2, say: 'Add Chips Masala.', log: ['Chips Masala has options, so the point of sale asks.'] },
      { frame: 3, say: 'They want it spicy. Choose Spicy.' },
      { frame: 4, say: 'Tap Add.', log: ['Chips Masala - Spicy on the bill.'] },
      { frame: 5, say: 'A second Chips Masala.' },
      { frame: 6, say: 'Spicy again.' },
      { frame: 7, say: 'Tap Add.', log: ['Two Chips Masala - Spicy.'] },
      { frame: 8, say: 'Add a Chicken Burger.', log: ['The burger has options too.'] },
      { frame: 9, say: 'Spicy.' },
      { frame: 10, say: 'Tap Add.', log: ['Chicken Burger - Spicy.'] },
      { frame: 11, say: 'Add Kachumbari.', log: ['Kachumbari, KES 150.'] },
      { frame: 12, say: 'Add a Passion Juice.', log: ['Passion Juice, KES 250.'] },
      { frame: 13, say: 'And a second one.', log: ['Two Passion Juice. The bill is KES 3,350.'] },
      { frame: 14, say: 'Send the order to the kitchen.', tap: { x: 1046, y: 204 },
        log: ['The kitchen ticket prints in the kitchen: four dishes to cook, with Spicy on each dish’s own line.', 'The juices stay off the kitchen ticket.'] },
    ],
  },
  {
    id: 'fuel', clip: 'fuel', label: 'Petrol station', business: 'Kifaru Fuel & Mart', mark: '/demo-brands/kifaru-fuel-mark.png',
    slipCapture: 'slip-fuel.png', slipTitle: 'The receipt prints',
    slipAlt: 'The receipt from Kifaru Fuel & Mart: Diesel, 11.655 litres at 171.60, KES 2,000, with Engine Oil 1L and Water 1L. KES 2,920 by M-Pesa.',
    steps: [
      { frame: 0, say: 'A car pulls up at Pump 3. Tap Pump 3.', log: ['Pump 3: diesel at KES 171.60 a litre.'] },
      { frame: 1, say: 'The driver wants KES 2,000 of diesel. Tap 2,000.', log: ['KES 2,000 at 171.60 a litre is 11.66 litres, worked out for you.'] },
      { frame: 2, say: 'Tap Add to sale.', log: ['Diesel on the bill: 11.66 L, KES 2,000.'] },
      { frame: 3, say: 'They also want oil and water from the shop. Open Shop.', log: ['Same sale, now the forecourt shop.'] },
      { frame: 4, say: 'Scan the engine oil.', scan: 'Scan Engine Oil 1L', log: ['Engine Oil 1L scanned, KES 850.'] },
      { frame: 5, say: 'Scan the water.', scan: 'Scan Water 1L', log: ['Water 1L scanned, KES 70.'] },
      { frame: 6, say: 'Tap Charge KES 2,920. They pay by M-Pesa.', tap: { x: 1120, y: 760 },
        log: ['Fuel and shop items on one sale, paid by M-Pesa: KES 2,920.', 'The receipt prints with the litres and the shillings.'] },
    ],
  },
];

/** The frames a trade's demo shows (each step's frame), for make-try.mjs. */
export function framesUsed(t: TryTrade): number[] {
  return [...new Set(t.steps.map((s) => s.frame))];
}

/** Where step k is tapped: its own tap, else the one recorded with the frame the next step shows. */
export function tapFor(t: TryTrade, k: number, taps: Record<string, ({ x: number; y: number } | null)[]>): { x: number; y: number } | null {
  const s = t.steps[k];
  if (s.scan) return null;
  if (s.tap) return s.tap;
  const next = t.steps[k + 1];
  return next ? taps[t.id]?.[next.frame] ?? null : null;
}
