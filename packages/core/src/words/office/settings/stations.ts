/** office.settings.stations — Settings › Devices and printers › Print stations (web StationsPage). Station and category names stay as typed; the station kind stays stored in English. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_STATIONS_WORDS = defineWords('office.settings.stations', {
  helpKitchenFood: 'Prints only what is cooked. No prices.',
  helpKitchenShop: 'Prints only items that need preparing. No prices.',
  helpDispatch: 'Prints everything that goes in the bag, including drinks. No prices.',
  helpReceipt: 'Prints the customer receipt and opens the cash drawer.',
  couldNotLoad: 'Could not load stations',
  couldNotCreate: 'Could not create that station',
  couldNotRoute: 'Could not save routing',
  couldNotRename: 'Could not rename',
  confirmDelete: 'Delete "{name}"?\n\nIts category routing goes with it. Any terminal with a printer bound to this station stops printing that ticket.',
  couldNotDelete: 'Could not delete',
  loading: 'Loading stations…',
  title: 'Print stations',
  introFood: 'A station is a job — the grill, the bar, the packing bench. Point menu categories at it here, then bind a printer to it on each POS under Manager → Printers. The printer is per terminal; the station is shared.',
  introShop: 'A station is a job — the counter, the packing bench. Point categories at it here, then bind a printer to it on each POS under Manager → Printers. The printer is per terminal; the station is shared.',
  newStation: 'New station',
  egFood: 'Barista',
  egShop: 'Packing',
  kitchen: 'Kitchen',
  dispatch: 'Dispatch',
  receipt: 'Receipt',
  none: 'No stations yet. Until one exists, points of sale fall back to the built-in Kitchen / Dispatch / POS stations and keep printing as they do today.',
  receiptNote: 'A receipt station prints the whole bill, so it is not routed by category.',
});
