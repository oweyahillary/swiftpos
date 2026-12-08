module.exports = async (p) => {
  await require('./s-login.cjs')(p);
  await p.waitForTimeout(700);
  if (process.env.NAV) { await p.getByText(process.env.NAV, { exact: true }).first().click(); await p.waitForTimeout(900); }
  if (process.env.TAB) { await p.getByText(process.env.TAB, { exact: true }).first().click(); await p.waitForTimeout(900); }
  if (process.env.TAB2) { await p.getByText(process.env.TAB2, { exact: true }).first().click(); await p.waitForTimeout(900); }
};
