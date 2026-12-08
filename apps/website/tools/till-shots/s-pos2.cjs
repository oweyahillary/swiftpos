// POS with a populated order — v1.0.20 flow: login -> clear the "Open your drawer" float modal -> table -> items.
module.exports = async (p) => {
  await require('./s-login.cjs')(p);
  // "Open your drawer" (opening float) modal now gates selling — fill the float and Start selling.
  const start = p.getByRole('button', { name: 'Start selling' });
  if (await start.count()) {
    const f = p.getByPlaceholder('0.00').first();
    if (await f.count()) await f.fill('2000');
    await start.first().click();
    await p.waitForTimeout(900);
  }
  await p.getByText('T4', { exact: true }).first().click();
  await p.waitForTimeout(800);
  const add = async (name, n = 1) => { for (let i = 0; i < n; i++) { await p.getByText(name, { exact: true }).first().click(); await p.waitForTimeout(250); } };
  const pick = async (name, opt) => {
    await add(name); await p.waitForTimeout(300);
    await p.getByRole('button', { name: new RegExp('^' + opt) }).click(); await p.waitForTimeout(150);
    await p.locator('.fixed button').last().click(); await p.waitForTimeout(400);
  };
  await add('Nyama Choma 1kg');
  await pick('Chips Masala', 'Spicy');
  await pick('Chicken Burger', 'Spicy');
  await add('Kachumbari');
  await add('Passion Juice', 2);
};
