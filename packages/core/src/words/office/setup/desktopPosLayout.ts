/** office.setup.desktopPosLayout — the desktop manager's Settings › Categories on the POS (CategoryLayoutPanel, whose title,
 *  explanation and choices are office.settings.branch's, the web's same words) and On-screen keyboard (OnscreenKeyboardPanel).
 *  English word for word core/categoryLayout.ts and core/onscreenKeyboard.ts; Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts. */
import { defineWords } from '../../define';
export const SETUP_DESKTOP_POS_LAYOUT_WORDS = defineWords('office.setup.desktopPosLayout', {
  savedBranch: 'Saved for this branch',
  couldNotSave: 'Could not save — this change needs a connection.',
  keyboardTitle: 'On-screen keyboard',
  keyboardExplain: 'ZapTill\'s own keyboard that opens when a cashier taps a text box on a touch POS. Turn it off on POS that have a physical keyboard.',
  keyboardOnHint: 'Opens when a field is tapped with a finger (the standard)',
  keyboardOffHint: 'Never opens — for a POS with a physical keyboard',
});
