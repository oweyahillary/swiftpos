/** office.setup.platformPrices — delivery platform prices (Payment methods page, and a branch). English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_PLATFORM_PRICES_WORDS = defineWords('office.setup.platformPrices', {
  normalPrices: 'normal prices',
  badRule: 'A percentage up to 500, or an amount per item.',
  title: 'Delivery platform prices',
  businessHelp: 'Every branch uses these unless it sets its own. Blank = normal prices.',
  setHere: 'Set for this branch',
  usingDefault: 'Using the business default — change any to set this branch\'s own',
  backToDefault: 'Back to the default',
  how: '{name}: how',
  by: '{name}: by',
  amountPerItem: '+ amount per item',
  save: 'Save platform prices',
  itemWins: 'An item\'s own platform price (Products › an item) wins over these. The receipt shows the platform price only.',
  savedSync: 'Saved — the points of sale follow on their next sync.',
  couldNotSave: 'Could not save',
  round: 'Round platform prices',
  roundHelp: '— each item\'s platform price, for every branch',
  round_exact: 'Exact (to the cent)',
  round_shilling: 'Nearest shilling',
  round_up5: 'Up to the nearest 5',
  round_up10: 'Up to the nearest 10',
});
