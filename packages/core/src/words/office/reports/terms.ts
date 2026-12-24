/** office.reports.terms — Analytics in each business type's own words (analyticsTerms.ts's AnalyticsWords, shown): f_ a restaurant or café, s_ a shop. English here; Arabic and Kiswahili in messages/office/reports.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const REPORTS_TERMS_WORDS = defineWords('office.reports.terms', {
  f_itemsArea: 'Menu engineering',
  s_itemsArea: 'Product performance',
  f_itemsTells: 'Which items earn you money and which only keep the kitchen busy: keep the Stars, check the recipe or portion of the Plowhorses, push the Puzzles, rework the Dogs.',
  s_itemsTells: 'Which products earn you money and which only take up shelf space: keep the Stars in stock and in sight, check what you pay for the Plowhorses, put the Puzzles where customers see them, rethink the Dogs.',
  f_matrix: 'Menu engineering matrix',
  s_matrix: 'Product performance matrix',
  f_onYourList: 'on your menu',
  s_onYourList: 'you sell',
  f_costOfSales: 'Food cost',
  s_costOfSales: 'Cost of sales',
  f_costBill: 'the food bill',
  s_costBill: 'what your stock costs',
  f_costOf: 'the cost of the food',
  s_costOf: 'the cost of the goods',
  f_unitCost: 'the cost of one serving (the cost price, else the recipe)',
  s_unitCost: 'the cost of one item (its cost price)',
  f_thinCheck: 'Check the portion or what goes into the top ones',
  s_thinCheck: 'Check what you pay for the top ones',
  f_removedItems: 'kitchen items',
  s_removedItems: 'items removed',
  f_voidsNote: 'Voids are voided orders plus kitchen items removed after they were sent.',
  s_voidsNote: 'Voids are voided orders plus items removed from a bill after it was sent.',
});
