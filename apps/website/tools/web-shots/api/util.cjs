// Helpers for the route modules.
const status = (code, json) => ({ __status: code, json });
const sum = (xs, f = (x) => x) => xs.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const byId = (xs, id) => xs.find((x) => String(x.id) === String(id));
module.exports = { status, sum, r2, byId };
