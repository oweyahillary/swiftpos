// Fuel stations: the forecourt counter, filmed on the real desktop POS with the petrol demo (../lessons/petrol, Kifaru
// Fuel & Mart). Only the selling screens are shown: the pumps, the fuel keypad, shop items on the same sale, payment and the
// shift close. Steps: [recording, step, caption, options]; a frame shows the screen BEFORE its step's action.
module.exports = {
  slug: '30-fuel-stations-the-forecourt',
  seed: 61,
  series: 'For fuel stations',
  title: 'ZapTill on the forecourt',
  subtitle: 'Pumps, fuel by amount or by litres, the shop on the same sale, and a clean shift close.',
  audience: 'Fuel station owners and managers, and the attendants and cashiers who sell at the pumps and in the forecourt shop.',
  demo: 'Real ZapTill screens on demo data: Kifaru Fuel & Mart, a demo fuel station with a shop.',
  notes: 'Only the POS at the counter is shown. Tank levels on the gauges come from the cloud (online licence); without it the gauge shows the litres sold today against yesterday. No claim is made about pump controllers or automatic meter reading: the attendant enters each sale.',
  chapters: [
    { title: 'Your forecourt on one screen', line: 'Every pump, its grade and its price.', steps: [
      ['petrol/pump-sale', 0, 'The POS opens on your pumps: each one with its grade and its price per litre.'],
      ['petrol/pump-sale', 1, 'A gauge for each grade: the litres sold today, against yesterday.'],
      ['petrol/pump-sale', 2, 'A customer at Pump 3? Tap the pump.'],
    ] },
    { title: 'Fuel by amount', line: 'Type what the customer asks for. ZapTill does the litres.', steps: [
      ['petrol/pump-sale', 3, 'The fuel keypad opens for that pump, with its grade and price.'],
      ['petrol/pump-sale', 4, 'Quick amounts for the usual asks: tap 2,000.'],
      ['petrol/pump-sale', 5, 'The litres are worked out for you, to the millilitre.'],
      ['petrol/pump-sale', 7, 'Diesel is on the sale, at the amount the customer asked for.'],
    ] },
    { title: 'Fuel by litres', line: 'Or sell by the litre, or fill the tank.', steps: [
      ['petrol/litres-cash', 1, 'Asked for litres? Switch to litres…'],
      ['petrol/litres-cash', 3, '…type 20, and the amount to pay is worked out.'],
      ['petrol/litres-cash', 4, '“Full tank” is there too, for when the customer says fill it up.'],
      ['petrol/litres-cash', 6, 'Added to the sale. One tap to charge.'],
    ] },
    { title: 'The shop on the same sale', line: 'Oil, water and snacks, without a second queue.', steps: [
      ['petrol/pump-sale', 8, 'The shop is one tap away.'],
      ['petrol/pump-sale', 10, 'Scan the engine oil…'],
      ['petrol/pump-sale', 11, '…and the water. Fuel and shop items on one sale, one total.'],
    ] },
    { title: 'Paid any way', line: 'Cash with the change worked out, or M-Pesa with its code.', steps: [
      ['petrol/pump-sale', 13, 'Paying by M-Pesa? Choose it…'],
      ['petrol/pump-sale', 15, '…and the code from the customer’s message is saved with the sale.'],
      ['petrol/pump-sale', 16, 'Paid. The receipt prints and the attendant is free.'],
      ['petrol/litres-cash', 8, 'Paying cash? Tap the note they hand you…'],
      ['petrol/litres-cash', 9, '…and ZapTill works out the change.'],
    ] },
    { title: 'A clean shift close', line: 'Counted by the attendant, checked against the sales.', steps: [
      ['petrol/close-shift', 1, 'End of shift: the sales by way of paying, and the cash that should be in the drawer.'],
      ['petrol/close-shift', 3, 'The attendant counts the cash and types it, float included.'],
      ['petrol/close-shift', 5, 'Then the M-Pesa and card totals. Green means it all balances.'],
      ['petrol/close-shift', 7, 'Shift closed, and the Z-report prints.'],
    ] },
  ],
  recap: { title: 'Your forecourt on ZapTill', items: [
    'Every pump with its grade and price',
    'Fuel sold by amount, by litres or a full tank',
    'Shop items on the same sale',
    'M-Pesa codes saved, cash change worked out',
    'Each shift counted and closed clean',
  ] },
};
