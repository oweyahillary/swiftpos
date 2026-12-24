/** office.setup.customerScreen — the desktop's customer screen panel (Manager › Settings and the Tech page). English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_CUSTOMER_SCREEN_WORDS = defineWords('office.setup.customerScreen', {
  title: 'Customer screen',
  intro: 'On a POS with a second screen facing the customer: the items and prices as they are rung up, the total, the payment and the change. Saved on this PC.',
  screensConnected: { one: '{count} screen connected.', other: '{count} screens connected.' },
  off: 'Off',
  onDisplay: 'On (display {n}, {size})',
  onNotConnected: 'On (screen not connected)',
  turnedOff: 'Customer screen off.',
  turnedOn: 'Customer screen on.',
  notDone: 'Not done.',
  touchOn: 'The customer can type their details on the customer screen.',
  touchOff: 'The customer screen is not a touch screen.',
  isTouch: 'The customer screen is a touch screen',
  touchHelp: 'The customer types their phone, name and KRA PIN on it when the cashier asks.',
  touchLicence: 'Part of the online licence — ask ZapTill to turn it on.',
  showingOn: 'Showing on display {n}.',
  identifyDone: 'Each screen shows its number for a few seconds.',
  identify: 'Identify displays',
  testDone: 'A sample sale shows on the customer screen for a few seconds.',
  test: 'Show test screen',
});
