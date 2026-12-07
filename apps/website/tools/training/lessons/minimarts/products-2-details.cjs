// Products 2 (minimart): edit a product's details. Tap the product: its name, category and description open on the right
// (ItemDetail); "Save details" saves them and says "Saved".
const { signIn } = require('../_common.cjs');
const detail = (p) => p.getByRole('button', { name: 'Save details' }).locator('..');
const open = async (p) => { await signIn(p); await p.getByRole('button', { name: 'Products', exact: true }).first().click(); await p.waitForTimeout(900); };
module.exports = {
  id: 'products-2-details', series: 'Products', n: 2, title: 'Edit a product’s details', next: 'Add products from a spreadsheet',
  segments: [{ scenario: { role: 'manager' }, setup: open, steps: [
    { say: 'On the Products screen, tap a product’s name. Here, the Crisps 100g.', at: (p) => p.getByText('Crisps 100g', { exact: true }).first(), wait: 700 },
    { say: 'Its details open on the right: name, category and description.', at: (p) => detail(p), act: 'show' },
    { say: 'The name is what the POS and the receipt show. Make it clear: “Crisps Salted 100g”.', at: (p) => detail(p).locator('input').first(), act: 'type', value: 'Crisps Salted 100g' },
    { say: 'The category decides where the product sits on the POS: in its department, beside similar products.', at: (p) => detail(p).locator('select').first(), act: 'show' },
    { say: 'Press “Save details”.', at: (p) => p.getByRole('button', { name: 'Save details' }), wait: 600 },
    { say: '“Saved”. The receipt and the POS show the new name once the POS has synced.', at: (p) => p.getByText('Saved', { exact: true }).first(), act: 'show' },
  ] }],
};
