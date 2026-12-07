// Branch server 1: a new POS asks to join the server; the manager checks the security code and allows it (JoinPrompt,
// over whatever screen is open). Then Close › Show points of sale lists it.
const { seg, signIn } = require('../_server.cjs');
module.exports = {
  id: 'server-1-join', series: 'Branch server', n: 1, title: 'Let a new POS join the server', next: 'See every POS from the server',
  segments: [seg({ join: true }, [
    { say: 'When a new POS is set up in the shop, it asks to join the branch server. This box pops up on the server.', at: (p) => p.getByTestId('join-prompt').locator('div').first(), act: 'show', wait: 4000 },
    { say: 'Check the security code: the new POS’s screen shows the same code. If it shows a different one, press “Deny”.', at: (p) => p.getByTestId('join-prompt-code'), act: 'show' },
    { say: 'It is the POS you are setting up, and the code matches. Press “Allow”.', at: (p) => p.getByTestId('join-allow'), then: signIn },
    { say: 'To check it, sign in with your manager PIN and press “Close” on the left.', at: (p) => p.getByRole('button', { name: 'Close', exact: true }).first(), wait: 800 },
    { say: 'Press “Show points of sale”. Every POS joined to this server is listed.', at: (p) => p.getByTestId('show-tills'), wait: 1200 },
    { say: '“Counter 3 (T3)” is on the list. It syncs through this server from now on.', at: (p) => p.getByTestId('till-dev-3'), act: 'show', wait: 800 },
  ], null)],
};
