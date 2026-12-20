/**
 * fuel — the forecourt on both POS (A588): the pump cards, the grade gauges and the fuel keypad (@zaptill/ui Pumps,
 * FuelKeypad), the desktop's PumpsView and the web POS's forecourt.
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'pos.fuel.<key>' (words/define.ts).
 * Generated with the catalogues from one list — edit all three together.
 */
import { defineWords } from './define';

export const FUEL_WORDS = defineWords('pos.fuel', {
  fuelLevels: 'Fuel levels',
  tankLevels: 'Tank levels',
  litresToday: 'Litres today',
  asOf: 'As of {time}',
  soldToday: 'Sold on this POS today, against yesterday',
  pumps: 'Pumps',
  noPumps: 'No pumps configured. Add pumps in the dashboard (Settings → Pumps), then press Sync on the POS.',
  fuel: 'Fuel',
  left: '{litres} left',
  ofCapacity: 'of {litres}',
  tanks: { one: ' · {count} tank', other: ' · {count} tanks' },
  low: 'Low',
  today: '{litres} today',
  yesterday: '{litres} yesterday',
  noFuelProduct: 'No fuel product',
  lastSale: 'Last sale',
  mapProduct: 'Map a fuel product in the dashboard',
  todayLitres: 'Today {litres}',
  stateIdle: 'Idle',
  stateInUse: 'In use',
  stateSelected: 'Selected',
  stateOff: 'Off',
  stateNoPrice: 'No price',
  close: 'Close',
  amountIn: 'Amount ({currency})',
  litres: 'Litres',
  fullTankHint: 'Full tank: fill up, then enter the {what} the pump shows.',
  litresLower: 'litres',
  fullTank: 'Full tank',
  delete: 'Delete',
  cancel: 'Cancel',
  addToSale: 'Add to sale · {amount}',
});
