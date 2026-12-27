/**
 * categories — the category panel, the category bar and the menu bar on both POS (@zaptill/ui CategoryPanel).
 * The business type's own words ("Menus", "Departments") come from the screen (businessTerms).
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'pos.categories.<key>' (words/define.ts).
 * Generated with the catalogues from one list — edit all three together.
 */
import { defineWords } from './define';

export const CATEGORY_WORDS = defineWords('pos.categories', {
  openPanel: 'Open the categories',
  closePanel: 'Close the categories',
  showEvery: 'Show every category (now {label})',
  moreLeft: 'More {what} to the left',
  moreRight: 'More {what} to the right',
  hideClosed: 'Hide the closed {what}',
  seeLater: 'See the {what} that open later (view only)',
  later: 'Later',
  laterOn: 'Later ✕',
  all: 'All',
  other: 'Other',
  allOf: 'All {menu}',
  categories: 'Categories',
  pinned: 'Pinned — stays open',
  pin: 'Pin — keep it open',
  // A578/A580: a menu's hours on its tab, and an item refused outside them (core/menuHours.ts)
  hoursUntil: 'until {time}',
  hoursFrom: 'from {time}',
  hoursFromOn: 'from {time} ({days})',
  hoursNotToday: 'not today',
  hoursNotSold: '{item} is not sold at this time — {menu} is {hours}.',
  hoursThisItem: 'This item',
});
