module.exports = async (p) => { await require('./s-start.cjs')(p); await p.getByText('History', { exact: true }).first().click(); await p.waitForTimeout(1000); };
