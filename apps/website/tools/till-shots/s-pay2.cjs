// Payment modal (v1.0.20 flow). Builds the order, then opens Charge.
module.exports = async (p) => {
  await require('./s-pos2.cjs')(p);
  await p.getByRole('button', { name: /Charge/ }).click();
  await p.waitForTimeout(1000);
};
