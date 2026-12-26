/** office.catalogue.hours — a menu's hours in words (core/menuHours.ts availabilityLabel, daysLabel): the Menus page and the hours editor. The POS's own hints read the English default. English here; Arabic and Kiswahili (drafts for the client's reviewers) in messages/office/catalogue.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const CATALOGUE_HOURS_WORDS = defineWords('office.catalogue.hours', {
  always: 'Always',
  everyDay: 'Every day',
  allDay: 'all day',
  d0: 'Sun',
  d1: 'Mon',
  d2: 'Tue',
  d3: 'Wed',
  d4: 'Thu',
  d5: 'Fri',
  d6: 'Sat',
  schedule: '{days}, {times}',
  and: '{rest} and {last}',
});
