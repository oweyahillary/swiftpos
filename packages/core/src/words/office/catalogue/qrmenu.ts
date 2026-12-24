/** office.catalogue.qrmenu — The guest QR menu (/menu/:slug): browse, cart and place an order from the table. English here; Arabic and Kiswahili (drafts for the client's reviewers) in messages/office/catalogue.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const CATALOGUE_QRMENU_WORDS = defineWords('office.catalogue.qrmenu', {
  couldNotLoad: 'Could not load menu. Please try again.',
  orderFailed: 'Failed to place order. Please ask staff for help.',
  loading: 'Loading menu…',
  unavailable: 'Menu unavailable',
  placed: 'Order placed!',
  yourOrderA: 'Your order',
  yourOrderB: 'has been sent to the kitchen.',
  shortly: 'A team member will be with you shortly.',
  orderMore: 'Order more',
  tableX: 'Table {name}',
  noItems: 'No items in this category.',
  add: 'Add',
  viewOrder: 'View order',
  yourOrder: 'Your order',
  each: '{price} each',
  total: 'Total',
  nameOptional: 'Your name (optional)',
  namePlaceholder: 'e.g. Kizzy',
  sending: 'Sending to kitchen…',
  placeOrder: 'Place order · {amount}',
});
