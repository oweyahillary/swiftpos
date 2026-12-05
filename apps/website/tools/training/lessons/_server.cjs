// Shared by the Branch server lessons: the demo restaurant's office PC as its branch server (../till-shots/server.js),
// a manager signed in on it. A card on the screen, found by its heading: the nearest rounded box around that text.
const { signIn } = require('./_common.cjs');
const card = (p, text) => p.getByText(text, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]');
// The business type's own demo (biz.cjs), with the server on top of it.
const { B } = require('../biz.cjs');
const seg = (scenario, steps, setup = signIn) => ({ scenario: { role: 'manager', server: true, ...scenario }, extra: [B.extra, 'server.js'].filter(Boolean).join(','), setup, steps });
module.exports = { card, seg, signIn };
