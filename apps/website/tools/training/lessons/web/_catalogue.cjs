// Helpers for the catalogue lessons (Menu / Catalogue in the sidebar; series Menu, Products, Offers and discounts).
const side = (p) => p.getByTestId('dashboard-sidebar');
// The sidebar group's button ("Menu" at a restaurant, "Catalogue" at a shop) and one of its links. A link's name starts
// with its label (some carry a short sub-label after it, e.g. "Menu Items What you sell").
const group = (p, name) => side(p).getByRole('button', { name, exact: true });
const link = (p, name) => side(p).getByRole('link', { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)') });
// A table row, a card and a modal by the text they hold.
const row = (p, text) => p.locator('tr', { hasText: text }).first();
const modal = (p) => p.locator('div.fixed.inset-0').last();
// The demo photos (apps/website/public/demo-products) for a lesson that uploads one.
const photoFile = (name) => require('path').join(__dirname, '..', '..', '..', '..', 'public', 'demo-products', name + '.webp');
// The web app sends a new photo to Cloudinary; in a lesson that upload is answered here with the photo itself.
const fakeUpload = async (p, name) => {
  const data = 'data:image/webp;base64,' + require('fs').readFileSync(photoFile(name)).toString('base64');
  await p.route(/api\.cloudinary\.com/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ secure_url: data }),
    headers: { 'access-control-allow-origin': '*' } }));
};
module.exports = { side, group, link, row, modal, photoFile, fakeUpload };
