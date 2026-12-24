/** office.settings.page — the old Staff Management page (web SettingsPage): its tabs and the daily report e-mail schedule. English here; Arabic and Kiswahili in messages/office/settings.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const SETTINGS_PAGE_WORDS = defineWords('office.settings.page', {
  title: 'Staff Management',
  subtitle: 'Manage your team and permissions',
  tabStaff: 'Staff Members',
  tabRoles: 'Roles & Permissions',
  tabDevices: 'Devices',
  tabScheduler: 'Report Scheduler',
  tabWebhooks: 'Webhooks',
  failedToSave: 'Failed to save',
  dailyEmail: 'Daily Report Email',
  dailyEmailNote: 'Automatically email a full DSR to your inbox every night.',
  enableDaily: 'Enable daily reports',
  enableDailyNote: 'Sends every night at the scheduled time',
  sendTime: 'Send time (EAT)',
  recipients: 'Recipients',
  noRecipients: 'No recipients yet — add at least one email.',
  includeInReport: 'Include in report',
  topProducts: 'Top products by revenue',
  lowStock: 'Low stock alerts',
  savedTick: '✓ Saved',
  saveSchedule: 'Save schedule',
});
