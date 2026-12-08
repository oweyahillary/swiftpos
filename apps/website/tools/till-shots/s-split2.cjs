// Split payment across M-Pesa, cash and card (v1.0.20 flow).
module.exports = async (p) => {
  await require('./s-pay2.cjs')(p);
  await p.getByText('+ Split payment').click();
  await p.waitForTimeout(500);
  const inputs = p.locator('.fixed input');
  const n = await inputs.count();
  if (n >= 1) await inputs.nth(0).fill('1050');
  if (n >= 2) await inputs.nth(1).fill('1050');
  if (n >= 3) await inputs.nth(2).fill('2000');
  await p.waitForTimeout(500);
};
