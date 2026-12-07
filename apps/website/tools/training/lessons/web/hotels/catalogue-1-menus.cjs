// Menu 1: the menus (Menu › Menus). A restaurant's menus (Main menu, Breakfast …) each hold some menu sections; the POS
// shows them as tabs. Adds a Drinks menu.
const { group, link } = require('../_catalogue.cjs');
const list = (p) => p.getByTestId('menus-list');
module.exports = {
  id: 'catalogue-1-menus', series: 'Menu', n: 1, title: 'Add a menu', next: 'Set a menu’s hours',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Everything you sell is under “Menu” on the left. Tap it to open it.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menus”.', at: (p) => link(p, 'Menus'), wait: 400 },
    { say: 'A menu groups your menu sections: here the Main menu and Breakfast. The POS shows each menu as a tab across the top.', at: (p) => list(p), act: 'show', wait: 900 },
    { say: 'Each line shows how many sections the menu holds, and when it is available.', at: (p) => list(p).locator('> div').first(), act: 'show' },
    { say: 'To add a menu, type its name. Here, “Drinks”.', at: (p) => p.getByPlaceholder(/^New menu/), act: 'type', value: 'Drinks' },
    { say: 'You can give it an icon too, to make the tab easy to spot.', at: (p) => p.getByLabel('Icon'), act: 'type', value: '🥤' },
    { say: 'Tap “+ Add menu”.', at: (p) => p.getByRole('button', { name: '+ Add menu' }) },
    { say: 'Drinks is now on the list, with no sections yet.', at: (p) => list(p).locator('> div', { hasText: 'Drinks' }), act: 'show', wait: 700 },
    { say: 'The arrows move a menu up or down: the POS shows the tabs in this order.', at: (p) => p.getByRole('button', { name: 'Move Drinks up' }), act: 'show' },
    { say: 'To fill the new menu, put sections under it on the “Menu Sections” page. “Switch off” hides a menu from the POS without deleting it.', at: (p) => list(p).locator('> div', { hasText: 'Drinks' }).getByRole('button', { name: 'Switch off' }), act: 'show' },
  ] }],
};
