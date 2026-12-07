// Menu 1: change a price. The Menu screen (MenuWorkbench): every item in one list; the price is edited in the list itself
// and saved on Enter, with "<item> → KES <price>" to say so.
const { signIn } = require('../_common.cjs');
const row = (p, name) => p.locator('tr', { hasText: name });
module.exports = {
  id: 'menu-1-price', series: 'Menu', n: 1, title: 'Change a price', next: 'Edit an item’s details',
  segments: [{ scenario: { role: 'manager' }, setup: signIn, steps: [
    { say: 'Sign in with your manager PIN and press “Menu” on the left.', at: (p) => p.getByRole('button', { name: 'Menu', exact: true }).first(), wait: 900 },
    { say: 'Every item is in one list: its name, its category and its price.', at: (p) => p.locator('table').first(), act: 'show', part: [0, 0.5] },
    { say: 'To find an item quickly, type part of its name in the search box. Here, “wings”.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: 'wings', wait: 600 },
    { say: 'The price box is in the list itself. Type the new price: KES 700.', at: (p) => row(p, 'Chicken Wings').locator('input'), act: 'type', value: '700' },
    { say: 'Press Enter to save it.', at: (p) => row(p, 'Chicken Wings').locator('input'), act: 'show', then: (p) => p.keyboard.press('Enter'), wait: 500 },
    { say: 'ZapTill says what it saved: Chicken Wings now costs KES 700.', at: (p) => p.getByText(/Chicken Wings → KES/).first(), act: 'show' },
    { say: 'The POS sells it at the new price once it has synced. Clear the search to see the whole menu again.', at: (p) => p.getByPlaceholder('Search items…'), act: 'show', then: (p) => p.getByPlaceholder('Search items…').fill(''), wait: 600 },
  ] }],
};
