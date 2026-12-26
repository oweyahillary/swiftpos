/** office.catalogue.numbering — the barcode numbering in words (core/barcode.ts describeNumbering, numberingWarnings, numberingPreview): the Labels page and Generate barcodes (web) and the desktop's Labels tab. English here; Arabic and Kiswahili (drafts for the client's reviewers) in messages/office/catalogue.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const CATALOGUE_NUMBERING_WORDS = defineWords('office.catalogue.numbering', {
  digits: '{n} digits: {parts}',
  prefix: 'prefix {prefix} ({n})',
  noPrefix: '(none)',
  itemNumber: 'item number ({n})',
  checkDigit: 'check digit (1)',
  warnGs1: 'Prefix "{prefix}" is outside GS1\'s in-store range (20–29): a code could be the same as a manufacturer\'s barcode. Use a prefix starting with 20.',
  warnUpc: 'Prefix "{prefix}" is outside UPC\'s in-store number systems (2 or 4): a code could be the same as a manufacturer\'s barcode. Start the prefix with 4.',
  warnScale: 'This prefix collides with weighing-scale barcodes (EAN-13 21–29, UPC-A starting with 2): a scale label could be read as one of these items, or one of these codes as a weighed item. Keep 20 (EAN-13) or 4 (UPC-A).',
  warnPrintsAs: '{n} digits with a check digit print as {symbology}, not Code 128.',
  warnSmall: 'This range holds only {n} codes.',
});
