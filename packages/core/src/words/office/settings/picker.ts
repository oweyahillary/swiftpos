/** office.settings.picker — the permission picker's own words (web PermissionPicker: Settings › Roles and permissions, a staff card's own rights). The catalogue's words are in permissions.ts. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_PICKER_WORDS = defineWords('office.settings.picker', {
  groupSummary: '{on} of {total} {label}',
  kindSee: 'See',
  kindSeeHint: 'lists, reports and figures',
  kindDo: 'Do',
  kindDoHint: 'add, change, sell and record',
  kindApprove: 'Approve',
  kindApproveHint: "with their PIN, or someone else's request",
  web: 'Web',
  includes: 'includes',
  personalHint: 'Shows or sets personal data: phone numbers, e-mails, PINs or pay',
  personal: 'Personal data',
  added: 'Added for this person',
  takenAway: 'Taken away for this person',
  searchDots: 'Search permissions…',
  search: 'Search permissions',
  everything: "Everything — the owner's role. It cannot be changed.",
  allOf: 'All of {group}',
  changedN: { one: '{count} changed for this person', other: '{count} changed for this person' },
  hide: 'Hide ▲',
  show: 'Show ▼',
  noMatch: 'No permission matches “{q}”.',
});
