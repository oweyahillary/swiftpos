// Branch server 5: close the branch from the server (Close › Close the branch): the day's totals, nothing holding the
// close, the totals ticked, Close branch; every POS closes its day with its confirmed counts.
const { seg } = require('../_server.cjs');
module.exports = {
  id: 'server-5-close-branch', series: 'Branch server', n: 5, title: 'Close the branch', next: null,
  segments: [seg({ counterConfirmed: true, barConfirmed: true }, [
    { say: 'At the end of the day, every POS closes together, from the server. Press “Close”.', at: (p) => p.getByRole('button', { name: 'Close', exact: true }).first(), wait: 800 },
    { say: 'The day’s totals for every POS, by payment method: sales, what was expected, what managers confirmed, and the difference.', at: (p) => p.getByTestId('branch-totals'), act: 'show', wait: 1200 },
    { say: 'Every shift is closed and confirmed, so nothing holds the close. An open drawer or a shift to confirm would be listed here.', at: (p) => p.getByTestId('close-branch'), act: 'show' },
    { say: 'Check the totals, then tick “I have checked the day’s totals”.', at: (p) => p.getByTestId('totals-confirm').locator('input') },
    { say: 'Press “Close branch”.', at: (p) => p.getByTestId('close-branch-btn') },
    { say: 'Every POS closes its day with its confirmed counts, and starts the next day at its next sale.', at: (p) => p.getByTestId('close-branch'), act: 'show', wait: 1500 },
    { say: 'Press “Show points of sale” to see each one.', at: (p) => p.getByTestId('show-tills') },
    { say: 'Each POS says “day closed”, with the cash it counted. The server’s date and time are the final ones.', at: (p) => p.getByTestId('till-dev-1'), act: 'show', wait: 800 },
  ])],
};
