// Products 4: change one price in the list itself (ProductsPage inline price: saved on Enter, "<item> → KES <price>").
const { group, link, row } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-4-price', series: 'Products', n: 4, title: 'Change a price', next: 'Change many prices at once',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'Search for the product. Here, “sugar”.', at: (p) => p.getByPlaceholder('Search products…'), act: 'type', value: 'sugar', wait: 900 },
    { say: 'Sugar 1kg sells at KES 160. Tap the price to change it.', at: (p) => row(p, 'Sugar 1kg').getByTitle('Click to edit price') },
    { say: 'Type the new price: KES 165.', at: (p) => row(p, 'Sugar 1kg').locator('input[type=number]'), act: 'type', value: '165' },
    { say: 'Press Enter to save it.', at: (p) => row(p, 'Sugar 1kg').locator('input[type=number]'), act: 'show', then: (p) => p.keyboard.press('Enter'), wait: 300 },
    { say: 'ZapTill says what it saved: Sugar 1kg now costs KES 165.', at: (p) => p.getByText(/^Sugar 1kg → KES/), act: 'show' },
    { say: 'The new price is in the list, for both branches. Each POS sells at it after its next refresh. Remember to reprint its shelf labels.', at: (p) => row(p, 'Sugar 1kg'), act: 'show' },
  ] }],
};
