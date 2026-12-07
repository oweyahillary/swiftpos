// Cashier 1: sign in and open your shift. Words follow the till's Help guide "Open your shift (start of the day)".
const digits = (p, ks) => async () => { for (const k of ks) await p.getByRole('button', { name: k, exact: true }).click(); };
module.exports = {
  id: 'cashier-1-open-shift', series: 'Cashier', n: 1, title: 'Sign in and open your shift', next: 'Make a sale and take cash',
  segments: [{
    scenario: {},
    steps: [
      { say: 'This is the PIN screen. Every cashier has their own PIN. Never use someone else’s.' },
      { say: 'Type your PIN on the keypad.', at: (p) => p.getByRole('button', { name: '1', exact: true }), then: (p) => digits(p, ['2', '3', '4'])() },
      { say: 'Then press Enter.', at: (p) => p.getByRole('button', { name: 'Enter', exact: true }), wait: 700 },
      { say: 'The “Open your drawer” box opens with your name. Check it is your name.', at: (p) => p.getByText(/count the cash in the drawer/i), act: 'show', wait: 1200 },
      { say: 'Count the cash in the drawer and type it in “Opening float”. Type 0 if the drawer is empty.', at: (p) => p.getByPlaceholder('0.00'), act: 'type', value: '2000' },
      { say: 'If the box shows someone else’s name, press “Not you? Sign out”. Never open a shift under another person’s name.', at: (p) => p.getByText(/Not you\? Sign out/i), act: 'show' },
      { say: 'Press “Start selling”.', at: (p) => p.getByRole('button', { name: /Start selling/i }) },
      { say: 'The top bar now shows a green “Shift open”. You are ready to sell.', at: (p) => p.getByText('Shift open', { exact: true }), act: 'show', wait: 1200 },
    ],
  }],
};
