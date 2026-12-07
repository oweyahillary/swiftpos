// Menu 2: a menu's hours (A578). Breakfast only from 06:00 to 11:00; outside those hours the POS hides it.
const { group, link } = require('../_catalogue.cjs');
const line = (p) => p.getByTestId('menus-list').locator('> div', { hasText: 'Breakfast' });
const ed = (p) => p.getByTestId('menu-hours-editor');
module.exports = {
  id: 'catalogue-2-menu-hours', series: 'Menu', n: 2, title: 'Set a menu’s hours', next: 'Add a menu section',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menus”.', at: (p) => link(p, 'Menus') },
    { say: 'Breakfast is “Always available” for now. We only serve breakfast in the morning.', at: (p) => line(p).getByTestId('menu-hours-summary'), act: 'show', wait: 900 },
    { say: 'Tap “Hours” on the Breakfast line.', at: (p) => line(p).getByTestId('menu-hours-button') },
    { say: 'Choose “Only at set times”.', at: (p) => ed(p).getByRole('radio', { name: 'Only at set times' }) },
    { say: 'Pick the days: here “Every day”. You can also pick Mon–Fri, weekends, or single days.', at: (p) => ed(p).getByRole('button', { name: 'Every day' }) },
    { say: 'Set the time it starts: 06:00.', at: (p) => ed(p).getByLabel('From, time 1'), act: 'show', then: (p) => ed(p).getByLabel('From, time 1').fill('06:00') },
    { say: 'And the time it ends: 11:00. “+ Add a time” adds a second window, for example an evening one.', at: (p) => ed(p).getByLabel('To, time 1'), act: 'show', then: (p) => ed(p).getByLabel('To, time 1').fill('11:00') },
    { say: 'ZapTill reads it back to you in words. Check it, then tap “Save hours”.', at: (p) => ed(p).getByTestId('menu-hours-preview'), act: 'show' },
    { say: 'Tap “Save hours”.', at: (p) => ed(p).getByRole('button', { name: 'Save hours' }) },
    { say: 'Breakfast now shows its hours. Outside them the POS hides the Breakfast tab and its items, and refuses one scanned anyway.', at: (p) => line(p).getByTestId('menu-hours-summary'), act: 'show', wait: 800 },
  ] }],
};
