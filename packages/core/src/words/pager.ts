/**
 * pager — a list in pages on both apps (@zaptill/ui Pager): the web POS's stock, the desktop's menu and manager lists, the
 * dashboard's lists.
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'ui.pager.<key>' (words/define.ts).
 * Generated with the catalogues from one list — edit all three together.
 */
import { defineWords } from './define';

export const PAGER_WORDS = defineWords('ui.pager', {
  showing: 'Showing {from}–{to} of {total}',
  short: '{from}–{to} of {total}',
  nothing: 'Nothing to show',
  pages: 'Pages',
  perPage: 'Per page',
  nounPerPage: '{noun} a page',
  first: 'First',
  prev: 'Prev',
  next: 'Next',
  last: 'Last',
});
