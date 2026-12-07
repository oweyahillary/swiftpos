// Menu 7: a photo for an item (the product form's Image box; uploaded when saved). The POS grid and the QR menu show it.
const { group, link, modal, row, photoFile, fakeUpload } = require('../_catalogue.cjs');
module.exports = {
  id: 'catalogue-7-photo', series: 'Menu', n: 7, title: 'Add a photo', next: 'Choices and extras',
  segments: [{ path: '/dashboard', scenario: { as: 'owner' }, setup: (p) => fakeUpload(p, 'chicken-wings'), steps: [
    { say: 'Open “Menu” on the left.', at: (p) => group(p, 'Menu'), wait: 900 },
    { say: 'Tap “Menu Items”.', at: (p) => link(p, 'Menu Items') },
    { say: 'The Family Wings Bucket has no photo yet: the list shows “IMG” in its place.', at: (p) => row(p, 'Family Wings Bucket'), act: 'show', wait: 900 },
    { say: 'Tap “Edit” on its line.', at: (p) => row(p, 'Family Wings Bucket').getByRole('button', { name: 'Edit', exact: true }) },
    { say: 'Tap the Image box and choose a photo from your computer or phone: a PNG or JPG up to 5 MB.', at: (p) => modal(p).getByText('Click to upload').locator('../..'), act: 'show',
      then: (p) => modal(p).locator('input[type=file]').setInputFiles(photoFile('chicken-wings')), wait: 300 },
    { say: 'The photo shows in the box. Choose another if it is not the right one.', at: (p) => modal(p).getByAltText('preview'), act: 'show', wait: 600 },
    { say: 'Tap “Save”. The photo is uploaded with the item.', at: (p) => modal(p).getByRole('button', { name: 'Save', exact: true }) },
    { say: 'The bucket now has its photo. The POS shows it on the item’s button, and so does your QR menu.', at: (p) => row(p, 'Family Wings Bucket'), act: 'show', wait: 1200 },
    { say: 'Many photos at once? “Bulk images” matches each photo to the item with the same name.', at: (p) => p.getByRole('button', { name: 'Bulk images' }), act: 'show' },
  ] }],
};
