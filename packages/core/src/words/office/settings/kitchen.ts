/** office.settings.kitchen — Settings › Devices and printers: the kitchen display token (web KitchenDisplayTab) and what goes on the kitchen ticket (web KitchenTicketSettings). The examples typed in a box stay as the owner types them. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_KITCHEN_WORDS = defineWords('office.settings.kitchen', {
  // KitchenDisplayTab
  pickBranch: 'Pick a branch first.',
  couldNotGenerate: 'Could not generate a token (owners only).',
  kdsTitle: 'Kitchen display (KDS)',
  kdsIntro: "Generate a token for a kitchen screen, then open {path} on that screen and paste it once. The token is branch-scoped — it can only read and advance that branch's tickets. Owners only.",
  selectBranch: 'Select a branch…',
  generating: 'Generating…',
  generate: 'Generate token',
  pasteThis: "Paste this into the kitchen screen's setup:",
  copied: 'Copied ✓',
  copy: 'Copy token',
  validFor: 'Valid for 1 year. Generating again does not revoke an earlier token.',
  // KitchenTicketSettings
  couldNotLoad: 'Could not load',
  couldNotSave: 'Could not save',
  keepOffTitle: 'Keep off the kitchen ticket',
  keepOffNote: 'One name per line. Anything matching is left off kitchen tickets and still printed for the packer — drinks, sauces, packaged sides.',
  keepOffMatch: 'Matched on whole words, so “soda” catches “Soda 1.25L” and “1L soda” without catching “Sodalite”. Applies inside combos too.',
  keepOffExample: 'soda\nsoft drink\njuice\nsauce\ncole slaw',
  takesEffect: 'Takes effect on each POS at its next catalogue sync.',
  notesTitle: 'Quick notes for orders',
  notesNote: 'One per line. The cashier taps these when adding a note to an item — “No salt”, “Extra cheese”, “Spicy”. They can still type anything else.',
  notesPrice: 'A note never changes the price. Anything that costs extra belongs on the product as a modifier.',
  notesReach: 'Up to {max}. Reaches the web POS the next time it opens, and each desktop POS at its next catalogue sync.',
});
