/** office.settings.branch — a branch's own receipt text, hours, category layout and M-Pesa line (web BranchReceiptOverrides,
 *  shown on the branch's page). The category-layout words say in English exactly what core/categoryLayout.ts
 *  CATEGORY_LAYOUT_WORDS says (the desktop's Manager › Settings uses those). The M-Pesa number itself (mpesaDescribe) and the
 *  receipt text typed by the owner stay as they are. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_BRANCH_WORDS = defineWords('office.settings.branch', {
  layoutTitle: 'Categories on the POS',
  layoutExplain: 'How this branch\'s POS shows the categories: a side panel opened with ☰, or a bar across the top of the items.',
  layoutPanel: 'Side panel',
  layoutPanelHint: 'Behind ☰ at the left of the search (the standard)',
  layoutTop: 'Top bar',
  layoutTopHint: 'Every category as a button across the top',
  payByMpesa: 'Pay by M-Pesa',
  mpesaNotSet: 'Not set for this branch',
  mpesaInherited: 'Not set for this branch — receipts print the business-wide {number}',
  mpesaWhere: "Set on the branch's POS by its manager: Manager › Settings › M-Pesa. You are notified whenever it changes.",
  receiptHeader: 'Receipt header',
  receiptFooter: 'Receipt footer',
  couldNotLoad: 'Could not load branch overrides',
  reverted: 'Reverted to business default',
  couldNotSave: 'Could not save',
  title: 'Receipt & hours for this branch',
  intro: 'Overrides the business-wide defaults for this branch only. Leave inheriting to follow the business setting.',
  overrideBranch: 'Override for this branch',
  usingDefaultEmpty: 'Using business default (empty)',
  allDay: '24-hour operation',
  overridden: 'Overridden for this branch',
  usingDefault: 'Using business default ({value})',
  on: 'On',
  off: 'Off',
  override: 'Override',
  dayEnds: 'Business day ends at',
});
