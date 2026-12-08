module.exports = async (p) => {
  await require('./s-start.cjs')(p);
  await p.getByText('T4', { exact: true }).first().click();
  await p.waitForTimeout(700);
  await p.getByText('Chips Masala', { exact: true }).first().click();
  await p.waitForTimeout(700);
};
