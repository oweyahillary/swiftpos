// Shared by the petrol lessons: the PIN (1234 on the demo data), a barcode scanner (the digits fast, then Enter, with nothing
// focused), and the payment box.
async function signIn(p) {
  for (const k of ['1', '2', '3', '4']) await p.getByRole('button', { name: k, exact: true }).click();
  await p.getByRole('button', { name: 'Enter', exact: true }).click();
  await p.waitForTimeout(1500);
}
const scan = (code) => async (p) => { await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.type(code, { delay: 5 }); await p.keyboard.press('Enter'); };
const pay = (p) => p.locator('.fixed');
module.exports = { signIn, scan, pay };
