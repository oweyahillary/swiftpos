// Manager desktop app: log in as manager and open a sidebar page (env NAV, e.g. Sales/Expenses/Close/Menu/Settings/Stock).
module.exports = async (p) => {
  await require('./s-login.cjs')(p);
  await p.waitForTimeout(700);
  const nav = process.env.NAV;
  if (nav) {
    await p.getByText(nav, { exact: true }).first().click();
    await p.waitForTimeout(1100);
  }
};
