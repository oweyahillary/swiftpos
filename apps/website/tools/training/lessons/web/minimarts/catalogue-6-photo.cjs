// Products 6: a photo for a product (the product form's Image box; uploaded when saved). The POS grid shows it.
const { group, link, modal, row, photoFile, fakeUpload } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-6-photo', series: 'Products', n: 6, title: 'Add a photo', next: 'Sell by weight',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, setup: (p) => fakeUpload(p, 'chapati'), steps: [
    { say: 'Open “Catalogue” on the left.', at: (p) => group(p, 'Catalogue'), wait: 900 },
    { say: 'Tap “Products”.', at: (p) => link(p, 'Products') },
    { say: 'The Chapati (each) has no photo yet: the list shows “IMG” in its place.', at: (p) => row(p, 'Chapati (each)'), act: 'show', wait: 900 },
    { say: 'Tap “Edit” on its line.', at: (p) => row(p, 'Chapati (each)').getByRole('button', { name: 'Edit', exact: true }) },
    { say: 'Tap the Image box and choose a photo from your computer or phone: a PNG or JPG up to 5 MB.', at: (p) => modal(p).getByText('Click to upload').locator('../..'), act: 'show',
      then: (p) => modal(p).locator('input[type=file]').setInputFiles(photoFile('chapati')), wait: 300 },
    { say: 'The photo shows in the box. Choose another if it is not the right one.', at: (p) => modal(p).getByAltText('preview'), act: 'show', wait: 600 },
    { say: 'Tap “Save”. The photo is uploaded with the product.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'The chapati now has its photo. The POS shows it on the product’s button.', at: (p) => row(p, 'Chapati (each)'), act: 'show', wait: 1200 },
    { say: 'Many photos at once? “Bulk images” matches each photo to the product with the same name.', at: (p) => p.getByRole('button', { name: 'Bulk images' }), act: 'show' },
  ] }],
};
