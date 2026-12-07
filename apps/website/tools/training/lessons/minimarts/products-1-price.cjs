// Products 1 (minimart): change a price. The Products screen (MenuWorkbench, titled with the shop's word): every product
// in one list; the price is edited in the list itself and saved on Enter, with "<product> → KES <price>" to say so.
const { signIn } = require('../_common.cjs');
const row = (p, name) => p.locator('tr', { hasText: name });
module.exports = {
  id: 'products-1-price', series: 'Products', n: 1, title: 'Change a price', next: 'Edit a product’s details',
  segments: [{ scenario: { role: 'manager' }, setup: signIn, steps: [
    { say: 'Sign in with your manager PIN and press “Products” on the left.', at: (p) => p.getByRole('button', { name: 'Products', exact: true }).first(), wait: 900 },
    { say: 'Every product is in one list: its name, its category and its price.', at: (p) => p.locator('table').first(), act: 'show', part: [0, 0.5] },
    { say: 'To find a product quickly, type part of its name in the search box. Here, “milk”.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: 'milk', wait: 600 },
    { say: 'The price box is in the list itself. The Milk 1L goes up: type the new price, KES 125.', at: (p) => row(p, 'Milk 1L').locator('input'), act: 'type', value: '125' },
    { say: 'Press Enter to save it.', at: (p) => row(p, 'Milk 1L').locator('input'), act: 'show', then: (p) => p.keyboard.press('Enter'), wait: 500 },
    { say: 'ZapTill says what it saved: Milk 1L now costs KES 125.', at: (p) => p.getByText(/Milk 1L → KES/).first(), act: 'show' },
    { say: 'The POS sells it at the new price once it has synced. Change the shelf label too. Clear the search to see every product again.', at: (p) => p.getByPlaceholder('Search items…'), act: 'show', then: (p) => p.getByPlaceholder('Search items…').fill(''), wait: 600 },
  ] }],
};
