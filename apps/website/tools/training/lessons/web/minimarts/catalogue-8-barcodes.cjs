// Products 8: Generate barcodes (A571): in-store codes for chosen products with none (from the local baker).
const { group, link, row } = require('../_catalogue.cjs');
const gen = (p) => p.getByTestId('generate-barcodes');
const tick = (p, name) => row(p, name).locator('input[type=checkbox]');
module.exports = {
  id: 'catalogue-8-barcodes', series: 'Products', n: 8, title: 'Generate barcodes', next: 'Print labels',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'The samosas and chapatis come from a local baker, with no barcode on them. Search for “each”.', at: (p) => p.getByPlaceholder('Search products…'), act: 'type', value: 'each', wait: 900 },
    { say: 'Tick the Chapati (each)…', at: (p) => tick(p, 'Chapati (each)') },
    { say: '…and the Samosa (each).', at: (p) => tick(p, 'Samosa (each)') },
    { say: 'Tap “Generate barcodes”.', at: (p) => p.getByRole('button', { name: 'Generate barcodes' }) },
    { say: 'ZapTill counts first: 2 products will get a barcode. It shows the first codes, from your shop’s own numbering.', at: (p) => gen(p), act: 'show', wait: 900 },
    { say: 'Tap “Generate 2”.', at: (p) => gen(p).getByRole('button', { name: 'Generate 2' }) },
    { say: 'Done: 2 barcodes generated.', at: (p) => p.getByText('2 barcodes generated'), act: 'show', wait: 500 },
    { say: 'Every POS scans them after its next refresh. Next, print them as labels to stick on the packs.', at: (p) => p.getByRole('button', { name: 'Print labels' }), act: 'show' },
  ] }],
};
