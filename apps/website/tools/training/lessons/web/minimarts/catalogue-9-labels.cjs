// Products 9: Print labels (Catalogue › Print labels: LabelsPage) — after a delivery, a label for each item restocked.
const { group, link } = require('../_catalogue.cjs');
const page = (p) => p.getByTestId('labels-page');
const sec = (p, h) => page(p).locator('section', { has: p.getByRole('heading', { name: h }) });
const twoDaysAgo = () => { const d = new Date(); d.setDate(d.getDate() - 2); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
module.exports = {
  id: 'catalogue-9-labels', series: 'Products', n: 9, title: 'Print labels', next: 'Choose the branches that sell a product',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Print labels”.', at: (p) => link(p, 'Print labels') },
    { say: 'Price and barcode labels, on a label printer, an office printer or A4 sticker sheets. A label shows today’s price: reprint it when the price changes.', at: (p) => page(p).getByText(/^A label shows the item/), act: 'show', wait: 900 },
    { say: 'A delivery came in two days ago. Pick that day here…', at: (p) => sec(p, '1. What to print').locator('input[type=date]'), act: 'show',
      then: (p) => sec(p, '1. What to print').locator('input[type=date]').fill(twoDaysAgo()) },
    { say: '…and tap “Add the items restocked”: one label for each piece that came in.', at: (p) => p.getByRole('button', { name: 'Add the items restocked' }), wait: 500 },
    { say: 'Five products, 100 labels. Change any number here; a 0 prints none.', at: (p) => sec(p, '1. What to print').getByText(/^\d+ items?, \d+ labels?/), act: 'show' },
    { say: 'Fewer milk labels: type 12 for Milk 1L.', at: (p) => p.getByLabel('Labels of Milk 1L'), act: 'show', then: (p) => p.getByLabel('Labels of Milk 1L').fill('12'), wait: 400 },
    { say: 'The label: its size, what it shows, and a preview. “Save as the business’s label” keeps it for the web and every POS.', at: (p) => sec(p, '2. The label'), act: 'show', wait: 600 },
    { say: 'On a label printer, tap “Print 88 labels” and pick the printer in the print window.', at: (p) => p.getByTestId('print-roll'), act: 'show' },
    { say: 'On A4 sticker sheets, choose the sheet layout and tap “Print on sheets”. Print at actual size, with no margins.', at: (p) => p.getByTestId('print-sheet'), act: 'show' },
  ] }],
};
