// Shared steps for the lessons. signIn: the PIN (1234 on the demo data) and Enter, done before recording starts, for a
// lesson that begins with the shift already open; mock.js signs in the scenario's role (cashier or manager).
async function signIn(p) {
  for (const k of ['1', '2', '3', '4']) await p.getByRole('button', { name: k, exact: true }).click();
  await p.getByRole('button', { name: 'Enter', exact: true }).click();
  await p.waitForTimeout(1500);
}
module.exports = { signIn };
