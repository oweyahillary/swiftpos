module.exports = async (p) => {
  await require('./s-login.cjs')(p);
  const f = p.getByPlaceholder('0.00').first();
  if (await f.count()) await f.fill('2000');
  await p.getByRole('button', { name: 'Start selling' }).first().click();
  await p.waitForTimeout(1200);
};
