/** office.settings.printing — the desktop's Manager › Printing (PrintersScreen's tabs): printer setup on this POS.
 *  Printer names (Windows's own) stay as Windows gives them. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_PRINTING_WORDS = defineWords('office.settings.printing', {
  tabStations: 'Stations',
  tabPrinters: 'Printers',
  tabExclusions: 'Exclusions',
  tabReceipt: 'Receipt',
  exclusions: 'Kitchen exclusions',
});

/** office.settings.techBranding — the desktop's Tech › Client branding (BrandingEditor): the accent colour, the logo and the
 *  receipt logo on this POS, saved to the cloud too. Messages from the cloud are shown as they came. */
export const SETTINGS_TECH_BRANDING_WORDS = defineWords('office.settings.techBranding', {
  noBusiness: 'No business on this POS yet — enrol it first.',
  refused: "Saved on this POS, but the cloud refused it: {reason}. The next sync will bring the cloud's logo back — upload it on the web dashboard instead.",
  unknownReason: 'unknown reason',
  pending: 'Saved on this POS. {detail} Until then, syncing keeps this logo.',
  pendingDefault: 'It will be saved to the cloud at the next sync.',
  savedBoth: 'Saved on this POS and to the cloud — every POS and receipt picks it up at its next sync.',
  clearedBoth: 'Cleared on this POS and the cloud — back to the ZapTill default.',
  clearedHere: 'Cleared on this POS. {detail}',
  clearedDefault: 'The cloud will be updated at the next sync.',
  title: 'Client branding',
  noBusinessYet: 'This POS has no business yet — enrol it before setting branding.',
  accent: 'Accent colour',
  emptyDefault: 'Empty = ZapTill default (teal).',
  notLegible: 'Not legible on the lock screen — this will fall back to the default.',
  legible: 'Legible on the lock screen.',
  logo: 'Logo (PNG or JPEG)',
  logoAlt: 'logo preview',
  noLogo: 'no logo',
  shrunk: "Shrunk to fit automatically; max 250 KB stored. SVG isn't supported yet.",
  printLogo: 'Print logo on customer receipts',
  rasterOnSave: 'Receipt raster will be generated on save.',
  noRaster: 'No receipt raster yet — pick a logo and save.',
  thermalNote: 'Thermal printers are black-and-white: this is what the paper will show. Gradients wash out; if it looks wrong, upload a cleaner mark.',
  save: 'Save branding',
  reset: 'Reset to default',
});
