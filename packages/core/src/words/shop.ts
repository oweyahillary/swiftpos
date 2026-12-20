/**
 * shop — the web POS's scan-first shop screen (a minimart's): the scan bar, the catalogue, the order, weighing an item
 * by hand, and an unknown barcode (search by name or quick-add the product).
 *
 * English here; Arabic and Kiswahili in messages/screens.{ar,sw}.ts under 'pos.shop.<key>' (words/define.ts).
 * Generated with the catalogues from one list — edit all three together.
 */
import { defineWords } from './define';

export const SHOP_WORDS = defineWords('pos.shop', {
  lookingUp: 'Looking up…',
  noScaleCode: 'No item has the scale code {code}',
  barcodeNotFound: 'Barcode {barcode} not found',
  lookupFailed: 'Lookup failed — check connection',
  weighedAdded: '{name} {kg} kg added',
  added: '{name} added',
  scanPh: 'Scan barcode or enter PLU…',
  lookUp: 'Look up',
  focusScan: 'Focus scan',
  catalogue: 'Catalogue',
  charge: 'Charge',
  holdOrder: 'Hold order',
  hideCatalogue: 'Hide catalogue',
  showCatalogue: 'Show catalogue',
  filterPh: 'Filter by name, barcode or PLU…',
  noMatch: 'No products match',
  currentOrder: 'Current order',
  items: { one: '{count} item', other: '{count} items' },
  clearAll: 'Clear all',
  emptyCart: 'Scan a barcode or tap a product to begin',
  perKg: ' / kg',
  each: ' each',
  decrease: 'Decrease',
  increase: 'Increase',
  remove: 'Remove {name}',
  subtotal: 'Subtotal',
  vatRate: 'VAT ({rate}%)',
  total: 'Total',
  confirmWeight: 'Confirm weight',
  readScale: 'Read the scale and type the weight in kg (0.452 = 452 g)',
  weightKg: 'Weight (kg)',
  pricePerKg: 'Price per kg',
  lineTotal: 'Line total: {amount}',
  cancel: 'Cancel',
  addToOrder: 'Add to order',
  notFound: 'Product not found',
  notInSystem: 'Barcode {barcode} is not in the system.',
  searchByName: 'Search by name',
  typeNamePh: 'Type product name…',
  quickAddBtn: '+ Quick-add product',
  skip: 'Skip',
  quickAdd: 'Quick-add product',
  linkedAfterSave: 'Barcode {barcode} will be linked after save.',
  productName: 'Product name *',
  productNamePh: 'e.g. Azam Mango Juice 500ml',
  sellingPrice: 'Selling price ({currency}) *',
  back: 'Back',
  saving: 'Saving…',
});
