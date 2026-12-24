/** office.settings.customerScreen — Settings › Branding › Customer screen (web): the idle slideshow on a POS's second screen. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_CUSTOMER_SCREEN_WORDS = defineWords('office.settings.customerScreen', {
  title: 'Customer screen',
  explain: 'On a POS with a second screen facing the customer, every sale shows the items, the total and the change. While the POS is idle, your own images play there one after another. Turn the screen on at the POS (Manager › Settings).',
  premium: 'The slideshow and the M-Pesa details on the customer screen are part of the online licence — ask ZapTill to turn it on.',
  ownerOnly: 'Only the owner chooses these images.',
  noImages: 'No images yet — the customer screen shows your business name while idle.',
  imageN: 'Image {n}',
  earlier: 'Earlier',
  later: 'Later',
  addImages: 'Add images',
  eachShowsFor: 'Each image shows for',
  secondsPerImage: 'Seconds per image',
  seconds: 'seconds',
  save: 'Save customer screen',
  limits: 'Up to {max} images, JPEG, PNG or WebP, 2 MB each. Landscape pictures fill the screen best.',
  tooMany: 'Up to {max} images — remove some first.',
  fileError: '{name}: {error}',
  uploaded: 'Uploaded — save to send them to your points of sale.',
  uploadFailed: 'Upload failed: {error}',
  tryAgain: 'try again',
  savedNote: 'Saved. Points of sale show the new slideshow within half an hour.',
  notSaved: 'Not saved.',
});
