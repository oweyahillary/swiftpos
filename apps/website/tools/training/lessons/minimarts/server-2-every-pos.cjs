// Branch server 2: the Overview on the server covers every POS (all tills): open shifts, By POS, the shift report of
// the day; Sales › Shift report for the running shifts of every POS.
const { seg, card } = require('../_server.cjs');
module.exports = {
  id: 'server-2-every-pos', series: 'Branch server', n: 2, title: 'See every POS from the server', next: 'Confirm a shift from another POS',
  segments: [seg({ shiftOpen: true }, [
    { say: 'On the branch server, the Overview adds up every POS in the branch, not just one.', at: (p) => p.getByText(/all tills/).first().locator('..'), act: 'show', wait: 1000 },
    { say: '“Open shifts”: who is selling right now, and on which POS.', at: (p) => card(p, 'Open shifts'), act: 'show' },
    { say: '“By POS”: each POS’s sales today, side by side.', at: (p) => card(p, 'By POS'), act: 'show' },
    { say: '“Shift report — today”: every shift on every POS, with its sales, expected cash, the count and its status.', at: (p) => card(p, 'Shift report — today'), act: 'show' },
    { say: 'For the full report, press “Sales”…', at: (p) => p.getByRole('button', { name: 'Sales', exact: true }).first(), wait: 600 },
    { say: '…then “Shift report”.', at: (p) => p.getByRole('button', { name: /Shift report/ }).first() },
    { say: 'The report opens on the shifts running now. Choose any POS’s shift from this list to read its report.', at: (p) => p.locator('select').first(), act: 'show', wait: 1000 },
  ])],
};
