/** office.setup.desktopSettings — the desktop manager's Settings tab (24-hour operation). English here; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_DESKTOP_SETTINGS_WORDS = defineWords('office.setup.desktopSettings', {
  title: 'Settings',
  intro: 'Business-wide options for every POS.',
  continuous: '24-hour operation',
  continuousHelp: 'For a business that never closes overnight. When on, an unclosed trading day doesn\'t stop the POS the moment the date changes — it keeps running for a 2-hour grace window behind a reminder, so a manager can count the cash and close the day without halting service. After the grace window the POS still locks until the day is closed. Off: the POS locks immediately at rollover, as before.',
  couldNotSave: 'Could not save — this change needs a connection.',
});
